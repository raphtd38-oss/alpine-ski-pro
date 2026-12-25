"""build.py <out folder> : the objects of the start house and the start gate in one file for the game (hut.glb).
Work folder: the current one. PEOPLE_WORK: work folder of scripts/people (bodies that the jackets are cut on). RACER_WORK: that of scripts/racer (gear_low.npz, lens.npz)."""
import os,sys,time,pickle,json,struct,io,hashlib; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
import numpy as np; from PIL import Image; from scipy import ndimage as nd; from concurrent.futures import ProcessPoolExecutor as Pool
import hut; from cloths import *; from solid import put,tube; from sheet import bake,grow; from bake import lighter; from coat import wood
from pose import Body; from gear import boot; from finish import SOFT,rough_
HERE=os.path.dirname(os.path.abspath(__file__)); OUT=sys.argv[1] if len(sys.argv)>1 and __name__=='__main__' else 'out'
O=(0,0,0); NAVY=(.012,.030,.115); RED=(.47,.018,.022); WHITE=(.80,.82,.84)
# colours: the cloth, (unused), the second colour; lining; what holds it, where along the rail, turned by, how far its zip is open
JACKETS=[dict(look='quilt',tints=((.62,.155,.018),O,(.05,.05,.06)),lining=(.050,.052,.058),z=.30,turn=9.,sim=dict(on='hook',kb=.9,press=1.4,down=1.22,seed=1)),
 dict(look='team',tints=(RED,O,NAVY),lining=(.022,.032,.080),z=.93,turn=-7.,sim=dict(on='hanger',kb=.7,press=.8,down=.98,seed=2)),
 dict(look='team',tints=(NAVY,O,WHITE),lining=(.05,.05,.055),z=1.52,turn=-12.,sim=dict(on='hook',kb=.8,press=1.1,seed=3)),
 dict(look='quilt',tints=((.030,.033,.040),O,(.05,.05,.06)),lining=(.36,.020,.024),z=2.11,turn=6.,sim=dict(on='hanger',kb=.9,press=1.4,down=.60,seed=4))]
BAGS=[dict(tints=(RED,O,NAVY),number=41,at=(3.705,hut.BENCH_TOP,.36),turn=5.,sim=dict(seed=1,w=.34,h=.54,d=.25)),
 dict(tints=((.012,.235,.300),O,WHITE),number=12,at=(3.70,hut.BENCH_TOP,.86),turn=-9.,sim=dict(seed=2,w=.33,h=.50,d=.24,full=.90)),
 dict(tints=((.60,.40,.020),O,(.05,.05,.06)),number=33,at=(3.705,hut.BENCH_TOP,2.05),turn=7.,sim=dict(seed=3,w=.34,h=.53,d=.25)),
 dict(tints=(NAVY,O,RED),number=5,at=(3.27,0,2.18),turn=16.,sim=dict(seed=4,w=.37,h=.64,d=.28,full=.90))]
RAIL_H=2.10; hut.RAIL_H=RAIL_H
def turnm(yaw): c,s=np.cos(np.radians(yaw)),np.sin(np.radians(yaw)); return np.array([[c,0,s],[0,1,0],[-s,0,c]])
def sew(a):
    """one cloth, simulated once: it is made again only if its cut or the code of the simulation changes"""
    kind,kw=a; code=''.join(open(f).read() for f in (os.path.join(HERE,'cloths.py'),os.path.join(HERE,'../people/cloth.py'),os.path.join(HERE,'../people/wear.py'))); f=f'cloth-{kind}-'+hashlib.md5((repr(sorted(kw.items()))+code).encode()).hexdigest()[:10]+'.pkl'
    if os.path.exists(f): return pickle.load(open(f,'rb'))
    if kind=='jacket': r=hung(Body('Male_Adult_01'),**kw); r.pop('b')
    elif kind=='bag': b=Bag(**kw); r=dict(P=b.P,F=b.F,R=b.R,w=b.w,h=b.h,d=b.d,pz=b.pz)
    else: r=cover(**kw)
    pickle.dump(r,open(f,'wb')); return r
def moved(q,M,t,keys=('P','S','X0')):
    q=dict(q); [q.__setitem__(k,q[k]@M.T+t) for k in keys if k in q]; q['N0']=q['N0']@M.T; return q
def cloths():
    jobs=[('jacket',j['sim']) for j in JACKETS]+[('bag',b['sim']) for b in BAGS]+[('cover',{})]
    with Pool(4) as p: done=list(p.map(sew,jobs))
    L={}; hooks=[]; body=Body('Male_Adult_01')
    for k,(j,r) in enumerate(zip(JACKETS,done)):
        on=j['sim']['on']; at=np.array([hut.RAIL_X-(.030 if on=='hook' else 0),RAIL_H-(.062 if on=='hook' else .048),j['z']]); M=turnm(-90+j['turn']); t=at-M@r['at']; r['b']=body; q=moved(garment(r,j['look'],j['tints'],text='TEAM'),M,t); L[f'jacket {k}']=dict(q,kind='woven',dens=1.,budget=2300 if j['look']=='quilt' else 1900,reach=.016); hooks.append((at,on)); low=np.quantile(q['P'][:,1],.002); print('jacket',k,'from',round(float(low),2),'to',round(float(q['P'][:,1].max()),2),'against the wall',round(hut.WALL-float(q['P'][:,0].max()),3),flush=True)
        L[f'lining {k}']=lining(f'set/jacket {k}',j['lining'],j['sim'].get('down') is not None,k)
        if on=='hanger':
            a,m,e=hanger(np.array([0,0,0.])+np.array(r['at'])-np.array([0,.075,0])+np.array([0,.030,.012]),1.); L[f'hanger {k}']=hut.hard(dict(tube(np.array([e[0],m[0],a,m[1],e[1]])@M.T+t,[.0125,.0105,.0095,.0105,.0125],9,.0,'round')),lambda a,k=k:wood(a,(.36,.20,.09),120+k,.4,1),.8)
    for k,(b,r) in enumerate(zip(BAGS,done[4:8])):
        B=Bag.__new__(Bag); B.w,B.h,B.d,B.pz=r['w'],r['h'],r['d'],r['pz']; B.top=lambda y,h=r['h']: np.clip(y/h,0,1)**2; T=np.array(b['tints'],float); light_=T[0].mean()>.5
        def dye(R,B=B,T=T,n=b['number']): c=B.coat(R,number=n); return c[0]*(1-c[1].sum(1,keepdims=True)+c[1]@T),c[1]*0,c[2],c[3]
        M=turnm(-90+b['turn']); q=moved(fabric(r['P'],r['F'],r['R'],dye),M,np.array(b['at'],float)); L[f'bag {k}']=dict(q,kind='woven',dens=1.35,budget=1500,reach=.014)
    r=done[8]; q=moved(fabric(r['P'],r['F'],r['R'],lambda R:table(R,r['size']),1),np.eye(3),hut.DESK); L['cover']=dict(q,kind='woven',dens=.56,budget=2100,reach=.02)
    for s,x,z,turn in (('L',3.60,1.55,-97.),('R',3.585,1.42,-86.)):
        P,F,l=boot(body,s); o=P.mean(0)*[1,0,1]; P=(P-o-[0,P[:,1].min(),0])@turnm(turn).T+[x,.002,z]; L['boot '+s]=dict(kind='carved',P=P,F=F,R=P.copy(),C=np.array(SOFT['boot'])[l],Ro=np.array(rough_('boot',slice(None)))[l] if False else np.array([.72,.85,.8,.75,.7])[l],dens=1.1,budget=760,reach=.008)
    return L,hooks
def table(R,size):
    """the cloth of the timing desk: navy, a hem, the name of the game on its long sides, its creases from the box"""
    w,d,h,a,b=size; n=len(R); C=np.tile(np.array([.014,.034,.125]),(n,1)); z=np.zeros(n); r=np.full(n,.74); st=(C,np.zeros((n,3)),z,r); x,v=R[:,0],R[:,2]; edge=np.minimum(a-np.abs(x),b-np.abs(v)); paint.lay(st,paint.line(edge-.028,.0010),(.006,.014,.055),h=-.0010); paint.lay(st,paint.step(.028-edge),h=.0008); paint.lay(st,paint.line(edge-.058,.011)*1.,(.40,.58,.05))
    im=paint.words('ALPINE SKI PRO','700-normal'); f=.112/120.
    for s in (1,-1): u,down=x*s,v*s-d/2; paint.lay(st,paint.nd_.map_coordinates(im,[(down-.30)/f+im.shape[0]/2,u/f+im.shape[1]/2],order=1,mode='constant')*(down>0),(.80,.82,.84),h=.0002)
    im=paint.words('TIMING','700-normal'); f=.100/120.
    for s in (1,-1): u,down=-v*s,x*s-w/2; paint.lay(st,paint.nd_.map_coordinates(im,[(down-.30)/f+im.shape[0]/2,u/f+im.shape[1]/2],order=1,mode='constant')*(down>0),(.80,.82,.84),h=.0002)
    for q in (0,): paint.lay(st,paint.line(x,.0014)+paint.line(v,.0014),h=.0006)
    return st
def gear():
    """pieces of the racer's equipment made light; they keep their place on the racer's sheet"""
    W=os.environ['RACER_WORK']; g=np.load(W+'/gear_low.npz'); L={}
    def take(n): return [g[n+q] for q in ('_V','_F','_uv','_N','_T')]
    def fewer(parts,count,keep=None):
        n=0; A=[[],[],[],[],[]]
        for V,F,uv,N,T in parts: A[0].append(V/100.); A[1].append(F+n); A[2].append(uv); A[3].append(N); A[4].append(T); n+=len(V)
        V,F,uv,N,T=[np.vstack(a) for a in A]; u,G=lighter(V,F,np.c_[N,uv*4],[.45]*3+[1.]*2,count); return dict(P=V[u],F=G,uv=uv[u],N=N[u]/np.linalg.norm(N[u],axis=1,keepdims=True),T=T[u])
    L['binding']=fewer([take('binding')],620); h=fewer([take('helmet')],2300); o=np.array([0,h['P'][:,1].min(),.035]); h['P']=h['P']-o; L['helmet']=h
    l=np.load(W+'/lens.npz'); V,F=l['V'].astype(float)/100.-o,l['F']; N=paint.vn(V,F); N*=np.sign(N[:,2].mean()); F=F if np.cross(V[F[:,1]]-V[F[:,0]],V[F[:,2]]-V[F[:,0]])[:,2].sum()>0 else F[:,::-1]; u,G=lighter(V,F,N,[.5]*3,150); L['visor']=dict(P=V[u],F=G,uv=np.zeros((len(u),2)),N=N[u],T=None)
    return L
def shade(L,size=(512,288),lo=(-4.,-1.1),hi=(4.,3.3),reach=1.7,rays=220):
    """darkness that all these objects leave on the snow of the floor: its opacity, z down, x across"""
    import open3d as o3d; sc=o3d.t.geometry.RaycastingScene(); [sc.add_triangles(o3d.core.Tensor(np.asarray(q['P'],np.float32)),o3d.core.Tensor(np.asarray(q['F'],np.uint32))) for q in L if q['kind']!='back']
    for z in [hut.SLOTS[k] for k in (0,1,2,4,5)]:
        # the skis that the game stands in the rack
        P,F=solid_box((hut.SKI_X-hut.LEAN*1.05,1.08,z),(.09,2.05,.075),hut.LEAN); sc.add_triangles(o3d.core.Tensor(P.astype(np.float32)),o3d.core.Tensor(F.astype(np.uint32)))
    w,h=size; x=lo[0]+(np.arange(w)+.5)/w*(hi[0]-lo[0]); z=lo[1]+(np.arange(h)+.5)/h*(hi[1]-lo[1]); X,Z=np.meshgrid(x,z); o=np.stack([X.ravel(),np.full(X.size,.006),Z.ravel()],1); rng=np.random.default_rng(5); dark=np.zeros(len(o))
    for k in range(rays):
        r=np.sqrt((k+.5)/rays); a=k*2.399963; d=np.array([r*np.cos(a),np.sqrt(1-r*r),r*np.sin(a)]); t=sc.cast_rays(o3d.core.Tensor(np.c_[o+rng.normal(size=o.shape)*[.004,0,.004],np.broadcast_to(d,o.shape)].astype(np.float32)))['t_hit'].numpy(); dark+=np.where(np.isfinite(t),1-np.clip(t/reach,0,1)**.8,0)
    a=nd.gaussian_filter((dark/rays).reshape(h,w),.8)**.8; fade=np.minimum.reduce([X-lo[0],hi[0]-X,Z-lo[1],hi[1]-Z]); return np.clip(a*np.clip(fade/.10,0,1),0,1)
def solid_box(c,size,lean):
    x,y,z=[v/2 for v in size]; P=np.array([(a*x,b*y,e*z) for a in (-1,1) for b in (-1,1) for e in (-1,1)]); P[:,0]-=lean*P[:,1]; return P+np.array(c),np.array([(0,1,3),(0,3,2),(4,6,7),(4,7,5),(0,4,5),(0,5,1),(2,3,7),(2,7,6),(0,2,6),(0,6,4),(1,5,7),(1,7,3)])
class File:
    def __init__(s): s.bufs=[]; s.views=[]; s.acc=[]; s.images=[]; s.meshes=[]; s.nodes=[]; s.n=0
    def view(s,b,stride=None,target=None):
        pad=(-s.n)%4; pad and s.bufs.append(b'\0'*pad); s.n+=pad; v=dict(buffer=0,byteOffset=s.n,byteLength=len(b)); stride and v.update(byteStride=stride); target and v.update(target=target); s.bufs.append(b); s.n+=len(b); s.views.append(v); return len(s.views)-1
    def put(s,a,ct,typ,norm=False,stride=None,target=34962,**k): q=dict(bufferView=s.view(a.tobytes(),stride,target),componentType=ct,type=typ,count=len(a) if typ!='SCALAR' else a.size,**k); norm and q.update(normalized=True); s.acc.append(q); return len(s.acc)-1
    def pic(s,a,q): f=io.BytesIO(); Image.fromarray(a).save(f,'WEBP',quality=q,method=6,exact=True); s.images.append(dict(bufferView=s.view(f.getvalue()),mimeType='image/webp')); return len(s.images)-1
    def mesh(s,name,P,F,N,uv,material,T=None,small=True):
        import meshoptimizer as mo; i=F.astype(np.uint32).ravel(); t=np.zeros_like(i); mo.optimize_vertex_cache(t,i,index_count=len(i),vertex_count=len(P)); _,k=np.unique(t,return_index=True); o=t[np.sort(k)]; re=np.zeros(len(P),np.uint32); re[o]=np.arange(len(o)); i=re[t]; P,N,uv=P[o],N[o],uv[o]; T=None if T is None else T[o]; a={}; node=dict(name=name,mesh=len(s.meshes)); pad=lambda v,dt,n: np.c_[v,np.zeros((len(v),n))].astype(dt)
        if small: lo=P.min(0); span=float((P.max(0)-lo).max()); q=np.round((P-lo)/span*65535); a['POSITION']=s.put(pad(q,np.uint16,1),5123,'VEC3',True,8,min=[int(v) for v in q.min(0)],max=[int(v) for v in q.max(0)]); a['NORMAL']=s.put(pad(np.round(N*127),np.int8,1),5120,'VEC3',True,4); a['TEXCOORD_0']=s.put(np.round(uv*65535).astype(np.uint16),5123,'VEC2',True,4); node.update(scale=[span]*3,translation=[float(v) for v in lo])
        else:
            P=P.astype(np.float32); a['POSITION']=s.put(P,5126,'VEC3',min=[float(v) for v in P.min(0)],max=[float(v) for v in P.max(0)]); a['NORMAL']=s.put(N.astype(np.float32),5126,'VEC3'); a['TEXCOORD_0']=s.put(uv.astype(np.float32),5126,'VEC2')
            if T is not None: a['TANGENT']=s.put(T.astype(np.float32),5126,'VEC4')
        s.meshes.append(dict(name=name,primitives=[dict(attributes=a,indices=s.put(i.astype(np.uint16 if len(P)<65536 else np.uint32),5123 if len(P)<65536 else 5125,'SCALAR',target=34963),material=material)])); s.nodes.append(node)
    def save(s,path,materials,textures):
        g=dict(asset=dict(version='2.0',generator='scripts/start/build.py',copyright='Made for this game. The jackets are cut on a body of Microsoft Rocketbox, (c) 2020 Microsoft, MIT.'),extensionsUsed=['KHR_mesh_quantization','EXT_texture_webp'],extensionsRequired=['KHR_mesh_quantization','EXT_texture_webp'],scene=0,scenes=[dict(nodes=list(range(len(s.nodes))))],nodes=s.nodes,meshes=s.meshes,materials=materials,textures=textures,samplers=[dict(magFilter=9729,minFilter=9987,wrapS=33071,wrapT=33071)],images=s.images,accessors=s.acc,bufferViews=s.views); b=b''.join(s.bufs); b+=b'\0'*((-len(b))%4); g['buffers']=[dict(byteLength=len(b))]; j=json.dumps(g,separators=(',',':')).encode(); j+=b' '*((-len(j))%4); open(path,'wb').write(struct.pack('<III',0x46546C67,2,28+len(j)+len(b))+struct.pack('<II',len(j),0x4E4F534A)+j+struct.pack('<II',len(b),0x004E4942)+b)
def groups():
    """what is drawn together: name → objects, and where their own axes stand while everything is baked on one sheet"""
    L,hooks=cloths(); return dict(set={**hut.desk(),**hut.rack(),**hut.bench(),**hut.clothes_rail(hooks),**hut.extinguisher(),**L},roofcam=hut.roofcam(),gate=hut.gate(),wand=hut.wand(),**{'poles':hut.poles(True),'slalom poles':hut.poles(False)})
FAR={'set':(0,0,0),'roofcam':(40,0,0),'gate':(60,0,0),'wand':(60,hut.HINGE,0),'poles':(83.5,0,0),'slalom poles':(103.5,0,0)}
def main():
    t0=time.time(); G=groups(); items={}; owner={}
    for g,L in G.items():
        for n,m in L.items(): m=dict(m); [m.__setitem__(k,m[k]+np.array(FAR[g],float)) for k in ('P','S','X0') if k in m]; items[g+'/'+n]=m; owner[g+'/'+n]=g
    P,F=hut.around(); fl=[(P,F)]+[(np.array([[x-3,0,-3],[x-3,0,3],[x+3,0,3],[x+3,0,-3]],float),np.array([(0,1,2),(0,2,3)])) for x in (40,60,80,100)]; A=(np.vstack([p for p,_ in fl]),np.vstack([f+k for (_,f),k in zip(fl,np.cumsum([0]+[len(p) for p,_ in fl[:-1]]))])); print(len(items),'objects',round(time.time()-t0),'s',flush=True)
    m=bake(items,2048,pad=3,rays=int(os.environ.get('RAYS',160)),around=A); dark=shade(list(G['set'].values())); pickle.dump(dict(m=m,owner=owner,dark=dark),open('baked.pkl','wb')); print('baked',round(time.time()-t0),'s',len(m['F']),'triangles',flush=True); write(m,owner,dark)
def write(m,owner,dark):
    f=File(); g=[owner[m['names'][i]] for i in m['ids']]; g=np.array(g); sizes={}
    for name in FAR: G=m['F'][g==name]; u,i=np.unique(G,return_inverse=True); f.mesh(name,m['P'][u]-np.array(FAR[name],float),i.reshape(-1,3),m['N'][u],m['uv'][u],0); sizes[name]=len(G)
    for n,q in gear().items(): f.mesh(n,q['P'],q['F'],q['N'],q['uv'],2 if n=='visor' else 1,q['T'],False); sizes[n]=len(q['F'])
    (x0,z0),(x1,z1)=(-4.,-1.1),(4.,3.3); f.mesh('shade',np.array([(x0,0,z0),(x0,0,z1),(x1,0,z1),(x1,0,z0)]),np.array([(0,1,2),(0,2,3)]),np.tile([0,1.,0],(4,1)),np.array([(0,0),(0,1),(1,1),(1,0)],float),3,None,False)
    t=m['tex']; srgb=lambda a:(np.clip(a,0,1)**(1/2.2)*255+.5).astype(np.uint8); a=t['orm'][...,:1]; c=f.pic(srgb(t['color']*(.58+.42*a)),87); n=f.pic(((t['normal']*.5+.5)*255+.5).clip(0,255).astype(np.uint8),88); half=lambda v: v.reshape(1024,2,1024,2,3).mean((1,3)); o=f.pic((half(t['orm'])*255+.5).clip(0,255).astype(np.uint8),86); v=f.pic(np.repeat((dark[...,None]*255+.5).astype(np.uint8),3,2),82); tx=lambda i: dict(extensions=dict(EXT_texture_webp=dict(source=i)),sampler=0)
    f.save(f'{OUT}/hut.glb',[dict(name='hut',doubleSided=True,pbrMetallicRoughness=dict(baseColorTexture=dict(index=0),metallicRoughnessTexture=dict(index=2),metallicFactor=1.,roughnessFactor=1.),normalTexture=dict(index=1),occlusionTexture=dict(index=2)),dict(name='gear'),dict(name='visor',pbrMetallicRoughness=dict(baseColorFactor=[.95,.42,.08,1.],roughnessFactor=.05,metallicFactor=1.)),dict(name='shade',occlusionTexture=dict(index=3),pbrMetallicRoughness=dict(metallicFactor=0.))],[tx(c),tx(n),tx(o),tx(v)]); print('hut.glb MB',round(os.path.getsize(f'{OUT}/hut.glb')/1e6,2),'sheets kB',[f.views[i['bufferView']]['byteLength']//1000 for i in f.images],sizes); Image.fromarray(srgb(t['color'])).save('sheet_color.jpg',quality=88)
if __name__=='__main__': os.makedirs(OUT,exist_ok=True); main()
