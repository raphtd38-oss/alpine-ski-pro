"""build.py <out folder> : all that stands round the finish, in one file for the game (arena.glb): each part once, with the places of its copies.
Work folder: the current one (simulated cloths are kept there). Colours are written with the shade that the parts cast on each other."""
import os,sys,time,pickle; HERE=os.path.dirname(os.path.abspath(__file__)); sys.path[:0]=[HERE]
import numpy as np; from PIL import Image; from shapes import *; import stands,tents,cabins; from sheet import bake; from glb import File
OUT=sys.argv[1] if len(sys.argv)>1 and __name__=='__main__' else 'out'; SIZE=2048
def groups():
    """name → its parts, how high the ground is under it (None: nothing there), and how finely it is painted"""
    s,l,a,w=stands.scaffold(),stands.lattice(),stands.arch(),stands.wall_of_light(); one=lambda d,*k: {n:d[n] for n in k}; t=cabins.tower()
    return dict(terrace=(stands.terrace(),None,.95),**{n:(one(s,n),0. if n in ('jack','board') else None,1.) for n in s},**{n:(one(l,n),None,1.) for n in l},
        **{'arch web':(one(a,'arch web'),None,.90),'tower pad':(one(a,'tower pad'),0.,1.),'clock':(one(a,'clock case'),None,1.),'wall of light':(one(w,'bezel','cabinets','picture'),None,.8),'speaker':(one(w,'speaker'),None,1.),'ballast':(one(w,'ballast'),0.,.9),'screen web':(one(w,'screen web'),None,1.)},
        tent=(tents.tent(),-.09,.90),heater=(tents.heater(),0.,1.),tv=(tents.tv(),0.,1.),case=(tents.case(),0.,1.),rack=(tents.rack(),0.,1.),bench=(tents.bench(),0.,1.),table=(tents.table(),0.,1.),**{'high table':(tents.high_table(),0.,1.)},
        cabin=(cabins.cabin(),-.42,1.),tower=(one(t,'plank 0','plank 1','tower web'),None,1.),**{'ladder':(one(t,'ladder'),None,1.),'roof camera':(cabins.roof_camera(),None,1.),'film legs':(cabins.film_legs(),-cabins.HIGH,1.),'film head':(cabins.film_head(),None,1.),'film camera':(cabins.film_camera(),None,1.)},stage=(cabins.stage(),-.30,.95),armchair=(cabins.armchair(),0.,1.),**{'leader skis':(cabins.ski_stand(),0.,1.)},post=(cabins.post(),0.,1.),cells=(cabins.cells(),-.30,1.))
def moved(m,by):
    m=dict(m,**{k:m[k]+by for k in ('P','S','X0') if k in m}); return dict(m,low=dict(m['low'],P=m['low']['P']+by)) if 'low' in m else m
def way(c):
    """a copy as the game reads it: turned about the vertical (radians), then moved; how far its print has moved along the sheet"""
    R,t=c if isinstance(c,tuple) else c['way']; return [round(float(np.arctan2(R[0,2],R[0,0])),6),*[round(float(v),5) for v in t],round(float(c.get('print',0)),5) if isinstance(c,dict) else 0.]
def main():
    t0=time.time(); G=groups(); items={}; A=[],[]; base={}; n=0
    for k,(g,(L,ground,dens)) in enumerate(G.items()):
        base[g]=np.array([30.*(k%6),0.,30.*(k//6)])
        for name,m in L.items(): items[g+'/'+name]=dict(moved(m,base[g]),dens=m['dens']*dens)
        if ground is not None: A[0].append(base[g]+np.array([[-9,ground,-9],[-9,ground,9],[9,ground,9],[9,ground,-9]],float)); A[1].append(np.array([(0,1,2),(0,2,3)])+n); n+=4
    print(len(G),'groups',len(items),'parts',round(time.time()-t0),'s',flush=True); m=bake(items,int(os.environ.get('SIZE',SIZE)),pad=3,around=(np.vstack(A[0]),np.vstack(A[1])),tight=[float(v) for v in os.environ.get('TIGHT','').split(',') if v],blender=dict(spp=int(os.environ.get('SPP',256)),radius=.005))
    print('baked',round(time.time()-t0),'s',len(m['F']),'triangles',flush=True); keep={n:{k:v for k,v in q.items() if k in ('mat','print')}|dict(copies=q.get('copies',[])) for n,q in items.items()}
    pickle.dump(dict(m=m,items=keep,base=base),open('baked.pkl','wb')); write(m,keep,base)
def nodes(m,items,base):
    """parts of a group that share a material and their copies are one mesh"""
    out={}
    for name in m['names']:
        q=items[name]; g=name.split('/')[0]; a,b,f0,f1=m['span'][name]; P,N,uv,F=m['P'][a:b]-base[g],m['N'][a:b],m['uv'][a:b],m['F'][f0:f1]-a; uv1=None; mat=q.get('mat','kit')
        if 'print' in q: x0,y0,x1,y1=q['print']; r=m['R'][a:b]; uv1=np.stack([(r[:,0]-x0)/(x1-x0),1-(r[:,1]-y0)/(y1-y0)],1)
        copies=[way(c) for c in q['copies'] if isinstance(c,tuple) or 'way' in c]; copies=[c[:4]+[round(c[4]/(q['print'][2]-q['print'][0]),6) if 'print' in q else 0.] for c in copies]
        shapes=[(P,N,F)]+[(c['shape']['P'][m['back'][a:b]],c['shape']['N'][m['back'][a:b]],F) for c in q['copies'] if isinstance(c,dict) and 'shape' in c]
        for P_,N_,F_ in shapes: key=(g,mat,name if 'print' in q else '',str(copies)); o=out.setdefault(key,dict(group=g,mat=mat,part=name.split('/')[1],copies=copies,P=[],N=[],uv=[],uv1=[],F=[],n=0)); o['F'].append(F_+o['n']); o['n']+=len(P_); [o[k].append(v) for k,v in (('P',P_),('N',N_),('uv',uv),('uv1',uv1))]
    return list(out.values())
def write(m,items,base):
    f=File('scripts/finish/build.py','Made for this game.'); MATS=['kit','print','skin','clear','led','snow']; total={}; drawn={}
    for o in nodes(m,items,base):
        P,N,uv,F=[np.vstack(o[k]) for k in ('P','N','uv','F')]; uv1=np.clip(np.vstack(o['uv1']),0,1) if o['uv1'][0] is not None else None; f.mesh(o['group']+': '+o['part'],P,F,N,uv,MATS.index(o['mat']),uv1=uv1); f.nodes[-1]['extras']=dict(group=o['group'],mat=o['mat'],copies=o['copies'])
        total[o['group']]=total.get(o['group'],0)+len(F)*(1+len(o['copies']))
    t=m['tex']; s=len(t['color']); srgb=lambda a:(np.clip(a,0,1)**(1/2.2)*255+.5).astype(np.uint8); a=t['orm'][...,:1]; half=lambda v: v.reshape(s//2,2,s//2,2,3).mean((1,3)); c=f.pic(srgb(t['color']*(.55+.45*a)),86); n=f.pic(((t['normal']*.5+.5)*255+.5).clip(0,255).astype(np.uint8),86); o=f.pic((half(t['orm'])*255+.5).clip(0,255).astype(np.uint8),84)
    tx=lambda i: dict(extensions=dict(EXT_texture_webp=dict(source=i)),sampler=0); pbr=dict(baseColorTexture=dict(index=0),metallicRoughnessTexture=dict(index=2),metallicFactor=1.,roughnessFactor=1.)
    f.save(f'{OUT}/arena.glb',[dict(name=k,doubleSided=k!='snow',**(dict(pbrMetallicRoughness=pbr,normalTexture=dict(index=1),occlusionTexture=dict(index=2)) if k in ('kit','print','skin') else {})) for k in MATS],[tx(c),tx(n),tx(o)])
    print('arena.glb MB',round(os.path.getsize(f'{OUT}/arena.glb')/1e6,2),'sheets kB',[f.views[i['bufferView']]['byteLength']//1000 for i in f.images],'nodes',len(f.nodes),'\ntriangles as placed',total,flush=True); Image.fromarray(srgb(t['color'])).save('sheet_color.jpg',quality=88)
if __name__=='__main__': os.makedirs(OUT,exist_ok=True); main() if '--write' not in sys.argv else write(*[pickle.load(open('baked.pkl','rb'))[k] for k in ('m','items','base')])
