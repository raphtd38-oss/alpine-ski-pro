"""Rebuild the unanimated race athlete from the pinned CC0 authoring archive."""
from collections import defaultdict
from io import BytesIO
from pathlib import Path
from zipfile import ZipFile
from math import atan2, pi
import json
import re
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from glb_writer import Glb, Surface, Hardware
from race_hardware import headgear, boot_and_binding, poles, shin_guards, pole_guards

ROOT = Path(__file__).resolve().parents[2]
SOURCE = ROOT/"artwork/athlete/HM08-race-sources.zip"
DEST = ROOT/"public/assets/racer/competitor.glb"


def fabric():
    n=1024
    y,x=np.mgrid[:n,:n]
    wave=(np.sin(x*2.7+y*.8)*np.cos(y*2.1)*2.5+np.sin((x+y)*.105)*.8)
    base=np.array([156,34,41])+wave[:,:,None]
    img=Image.fromarray(base.clip(0,255).astype("uint8"))
    d=ImageDraw.Draw(img)
    try:
        font=ImageFont.truetype("DejaVuSans-Bold.ttf",104)
        small=ImageFont.truetype("DejaVuSans-Bold.ttf",22)
    except OSError:
        font=small=ImageFont.load_default()
    for c in (0,512,1024):
        # Original bib and tapered flank panels wrap both sides of the torso.
        d.polygon([(c-133,148),(c+132,148),(c+117,360),(c+90,389),(c-100,389),(c-120,354)],fill=(222,218,204))
        d.line([(c-115,371),(c+110,371)],fill=(133,139,145),width=2)
        d.text((c,200),"ALPINE",font=small,anchor="mm",fill=(56,65,75))
        d.text((c,278),"27",font=font,anchor="mm",fill=(27,43,59),stroke_width=1)
        for side in (-1,1):
            panel=[(c+side*155,90),(c+side*220,103),(c+side*193,450),(c+side*110,600),
                   (c+side*139,840),(c+side*61,991),(c+side*65,667),(c+side*81,520),(c+side*142,412)]
            d.polygon(panel,fill=(23,49,71))
            d.line(panel[2:7],fill=(209,178,132),width=4)
            for yi in range(108,987,12):
                xx=c+side*(202-47*np.sin(yi*.003))
                d.line([(xx,yi),(xx+side*1.5,yi+4)], fill=(197,103,91),width=1)
    weave=(np.asarray(img).astype(float)+wave[:,:,None]).clip(0,255).astype("uint8")
    # Continuous compression folds below the bib and over the knee panels.
    fold=np.exp(-((y-810)/65)**2)*np.sin(.12*y+5*np.sin(.018*x))
    fold+=.5*np.exp(-((y-442)/56)**2)*np.sin(.16*y-3*np.cos(.017*x))
    weave=(weave.astype(float)+fold[:,:,None]*5).clip(0,255).astype("uint8")
    normal=np.stack((127+20*np.cos(x*2+y*.65),127+16*np.sin(y*2.2-x*.45)+24*fold,np.full(x.shape,250)),axis=-1)
    return Image.fromarray(weave),Image.fromarray(normal.astype("uint8"))


def source_data(archive):
    v,uv,faces=[],[],defaultdict(list)
    for line in archive.read("base.obj").decode().splitlines():
        p=line.split()
        if not p: continue
        if p[0]=="v": v.append(list(map(float,p[1:4])))
        elif p[0]=="vt": uv.append([float(p[1]),1-float(p[2])])
        elif p[0]=="g": group=p[1]
        elif p[0]=="f":
            face=[tuple(int(t)-1 for t in corner.split("/")[:2]) for corner in p[1:]]
            faces[group].append(face)
    v=np.asarray(v)
    for name,factor in [("male.target",1),("muscle.target",.65)]:
        data=np.loadtxt(BytesIO(archive.read(name)))
        v[data[:,0].astype(int)]+=factor*data[:,1:]
    body_ids=list({p[0] for face in faces["body"] for p in face})
    v[:,1]-=v[body_ids,1].min()
    v*=1.82/np.ptp(v[body_ids,1])
    return v,np.asarray(uv),faces


def build():
    g=Glb()
    with ZipFile(SOURCE) as src:
        v,uv,faces=source_data(src)
        spec=json.loads(src.read("mhskel.json"))
        weights=json.loads(src.read("weights.json"))["weights"]
        skin_image=Image.open(BytesIO(src.read("skin.jpg"))).copy()
    bones=spec["bones"]
    positions={n:v[spec["joints"][b["head"]]].mean(axis=0) for n,b in bones.items()}
    enabled=re.compile(r"^(root$|spine|neck|head$|jaw$|eye\.|oculi|clavicle|shoulder01|upperarm|lowerarm|wrist|finger|metacarpal|pelvis\.|upperleg|lowerleg|foot\.)")
    selected={n for n in bones if enabled.match(n)}
    def nearest(bone):
        while bone and bone not in selected: bone=bones[bone]["parent"]
        return bone
    top=g.node("Competition athlete")
    nodes={}
    def add(n):
        if n not in nodes:
            parent=nearest(bones[n]["parent"])
            p=add(parent) if parent else top
            offset=positions[n]-(positions[parent] if parent else 0)
            nodes[n]=g.node(n,p,translation=offset.tolist())
        return nodes[n]
    for n in sorted(selected): add(n)
    for side in ("L","R"):
        name="patella."+side
        parent="lowerleg01."+side
        positions[name]=positions[parent]+[0,.001,.036]
        nodes[name]=g.node(name,nodes[parent],translation=[0,.001,.036])
    names=list(nodes)
    by_vertex=defaultdict(lambda:defaultdict(float))
    for n,pairs in weights.items():
        dest=nearest(n)
        if dest:
            index=names.index(dest)
            for vid,w in pairs: by_vertex[vid][index]+=w
    cloth,normal=fabric()
    mats={
        "suit":g.material("Race fabric and numbered bib",(1,1,1),.84,texture=g.texture(cloth,"Competition weave"),
                          normal=g.texture(normal,"Woven micro-normal","PNG")),
        "skin":g.material("HM08 skin",(1,1,1),.62,texture=g.texture(skin_image,"CC0 HM08 skin")),
        "glove":g.material("Padded glove",(.13,.16,.19),.69),
        "shell":g.material("Lacquered composite",(1,1,1),.31,.10),
        "metal":g.material("Brushed aluminium and steel",(.70,.73,.77),.28,.83),
        "rubber":g.material("Elastomer and padding",(.19,.21,.23),.82),
        "lens":g.material("Race visor mirror",(1,1,1),.15,.62),
        "eyes":g.material("Eyes",(1,1,1),.23),
    }
    surfaces={k:Surface() for k in ("suit","skin","glove","eyes")}
    remap={k:{} for k in surfaces}
    for group in ("helper-tights","body","helper-l-eye","helper-r-eye"):
        for face in faces[group]:
            verts=[i for i,t in face]
            center=v[verts].mean(axis=0)
            px,py,pz=center
            if group=="helper-tights":
                if py < .14: continue
                key="suit"
            elif group=="body":
                # The knitted neckline dips under the chin and rises at the nape.
                # Trim the skin beneath it along the same curve as the collar.
                neck_front=(pz-.033)/max(.001,np.hypot(px,pz-.033))
                if py>1.584-.019*neck_front and (py>1.607 or abs(px)<.069): key="skin"
                elif any(sum(w for joint,w in by_vertex[i].items() if names[joint].startswith(("finger","metacarpal","wrist"))) > .22 for i in verts):
                    key="glove"
                else: continue
            else: key="eyes"
            surface=surfaces[key]
            coords=[]
            for vid,ut in face:
                x,y,z=v[vid]
                if key=="suit":
                    # Cylindrical mapping keeps the weave continuous under skinning.
                    center_x=0 if y> .965 else np.sign(x)*(.115+(.965-y)*.12)
                    arm=np.clip((abs(x)-.19)/.11,0,1)*np.clip((y-.98)/.09,0,1)
                    u=.5+atan2(x-center_x,z-.015)/(2*pi)
                    vv=(1-arm)*(1.61-y)/1.20 + arm*(.47+(1.51-y)*1.15)
                    coords.append([u,vv])
                else: coords.append(uv[ut].tolist())
            if key=="suit" and max(c[0] for c in coords)-min(c[0] for c in coords)>.5:
                for c in coords:
                    if c[0]<.5:c[0]+=1
            indices=[]
            for (vid,ut),tex in zip(face,coords):
                idx=(vid,*tex)
                if idx not in remap[key]:
                    point=v[vid]
                    rgb=(1,1,1)
                    if key=="eyes":
                        eye=positions["eye.L" if px>0 else "eye.R"]
                        distance=np.linalg.norm((point-eye)[:2])
                        rgb=(.022,.028,.034) if distance<.003 else (.17,.29,.26) if distance<.007 else (.85,.83,.80)
                    elif key=="glove":
                        rgb=(.81,.78,.70) if abs(point[0])>.53 and point[2]>.27 else (.60,.68,.72)
                    index=surface.vertex(point,tex,rgb)
                    mapping=by_vertex[vid].copy()
                    if key=="suit":
                        side="L" if px>0 else "R"
                        delta=(point-positions["patella."+side])/[.065,.063,.050]
                        amount=.52*np.exp(-np.dot(delta,delta))
                        if amount>.02:
                            mapping={k:w*(1-amount) for k,w in mapping.items()}
                            mapping[names.index("patella."+side)]=amount
                    top4=sorted(mapping.items(),key=lambda item:-item[1])[:4]
                    if not top4: raise ValueError(f"Unweighted point {vid}")
                    total=sum(w for _,w in top4)
                    surface.joints.append([k for k,_ in top4]+[0]*(4-len(top4)))
                    surface.weights.append([w/total for _,w in top4]+[0]*(4-len(top4)))
                    remap[key][idx]=index
                indices.append(remap[key][idx])
            surface.tris.extend((indices[0],indices[j],indices[j+1]) for j in range(1,len(indices)-1))
    ibm=np.tile(np.eye(4),(len(names),1,1))
    for i,n in enumerate(names):ibm[i,3,:3]=-positions[n]
    g.doc["skins"].append({"name":"HM08 competition skin","joints":[nodes[n] for n in names],
                            "inverseBindMatrices":g.array(ibm.reshape(-1,16),"MAT4"),"skeleton":nodes["root"]})
    for key,s in surfaces.items():
        g.attach(g.node(key,top,skin=0),[s.primitive(g,mats[key])],key)
    collar=Hardware(g,g.node("Seamed race collar",nodes["neck01"]))
    collar_mesh=collar.surfaces[mats["rubber"]]
    neck=positions["neck01"]
    rows=[]
    for level,rx,rz in [(1.560,.077,.072),(1.572,.074,.069),(1.595,.067,.067),
                        (1.598,.066,.066),(1.598,.060,.060)]:
        rows.append([collar_mesh.vertex((rx*np.sin(a),level-neck[1]-.019*np.cos(a),
                     .033-neck[2]+rz*np.cos(a)),color=(.43,.30,.30))
                     for a in np.linspace(-pi,pi,57)])
    collar_mesh.grid(rows)
    collar.finish()
    head_ids=sorted({vid for vid,_ in (c for f in faces["body"] for c in f)})
    head_skin=v[head_ids]; head_skin=head_skin[head_skin[:,1]>1.50]-positions["head"]
    headgear(g,nodes["head"],positions["head"],positions["eye.L"],mats,head_skin)
    tight_ids=sorted({vid for f in faces["helper-tights"] for vid,_ in f})
    shin_guards(g,nodes,positions,v[tight_ids],mats)
    for side in (-1,1):
        suffix="minus" if side<0 else "plus"
        mount=g.node("Ski mount "+suffix,top)
        boot_and_binding(g,mount,side,mats)
        poles(g,top,side,mats)
    DEST.parent.mkdir(parents=True,exist_ok=True)
    g.write(DEST)
    lengths=[np.linalg.norm(positions[a+".L"]-positions[b+".L"]) for a,b in
             [("upperleg01","lowerleg01"),("lowerleg01","foot"),("upperarm01","lowerarm01"),("lowerarm01","wrist")]]
    print(DEST.name,DEST.stat().st_size,"bytes;",len(names),"palette nodes; femur/tibia/arm/forearm",lengths)

if __name__=="__main__":
    build()

