"""pack.py <out folder> : the performers in one file for the game (people.glb: meshes at four distances, sheets) and their motions (people-motion.bin)."""
import sys,json,struct,io,pickle,os,numpy as np; from PIL import Image; import cast
out=sys.argv[1]; os.makedirs(out,exist_ok=True); srgb=lambda a:(np.clip(a,0,1)**(1/2.2)*255+.5).astype(np.uint8); FPS=15; SPAN,LOW=2.8,np.array([-1.4,-.1,-1.4])
names=[n for n in list(cast.CROWD)+list(cast.STAFF) if os.path.exists(f'out/{n}.pkl')]; R={n:pickle.load(open(f'out/{n}.pkl','rb')) for n in names}; crowd=[n for n in names if n in cast.CROWD]; staff=[n for n in names if n in cast.STAFF]
N=2048; atlas={k:dict(color=np.zeros((N,N,3),np.float32),tint=np.zeros((N,N,3),np.float32),normal=np.tile(np.float32([0,0,1]),(N,N,1))) for k in ('crowd','staff')}; slot={}
def put(k,x,y,t):
    s=t['color'].shape[0]; w=(slice(y,y+s),slice(x,x+s)); atlas[k]['color'][w]=t['color']*(.26+.74*t['ao'])*1.; atlas[k]['tint'][w]=t['tint']; atlas[k]['normal'][w]=t['normal']
for i,n in enumerate(crowd): x,y=(i%4)*512,(i//4)*512; put('crowd',x,y,R[n]['near']['tex']); slot[n]=('crowd',x,y,512)
for i,n in enumerate(staff): x,y=(i%2)*1024,(i//2)*1024; put('staff',x,y,R[n]['near']['tex']); slot[n]=('staff',x,y,1024)
for i,n in enumerate(names): x,y=1024+(i%8)*128,1536+(i//8)*128; put('crowd',x,y,R[n]['far']['tex']); slot[n+'/far']=('crowd',x,y,128)
bufs=[]; views=[]; acc=[]; images=[]
def view(b,stride=None,target=None):
    pad=(-sum(len(x) for x in bufs))%4; pad and bufs.append(b'\0'*pad); v=dict(buffer=0,byteOffset=sum(len(x) for x in bufs),byteLength=len(b)); stride and v.update(byteStride=stride); target and v.update(target=target); bufs.append(b); views.append(v); return len(views)-1
def accessor(v,ct,typ,count,norm=False,off=0,**k): a=dict(bufferView=v,byteOffset=off,componentType=ct,type=typ,count=count,**k); norm and a.update(normalized=True); acc.append(a); return len(acc)-1
def pic(a,q,lossless=False): f=io.BytesIO(); Image.fromarray(a).save(f,'WEBP',quality=q,method=6,lossless=lossless,exact=True); images.append(dict(bufferView=view(f.getvalue()),mimeType='image/webp')); return len(images)-1
meshes=[]; nodes=[]; total=0; sizes={}
from bake import between,look_at
def round_(m):
    """normals of the few faces that are left"""
    _,j=np.unique(np.round(m['P']/2e-5).astype(np.int64),axis=0,return_inverse=True); j=j.reshape(-1); P,F=m['P'],m['F']; c=np.cross(P[F[:,1]]-P[F[:,0]],P[F[:,2]]-P[F[:,0]]); v=np.zeros((j.max()+1,3)); [np.add.at(v,j[F[:,q]],c) for q in range(3)]; v=v[j]; l=np.linalg.norm(v,axis=1,keepdims=True); m['N']=np.where(l>1e-9,v/np.maximum(l,1e-9),m['N']); return m
def cloth(n,r):
    """woven cloth is matt, a down jacket shines a little: roughness of what was painted at .62 (jackets, gloves) and .66 (trousers)"""
    d=(cast.CROWD if n in cast.CROWD else cast.STAFF)[n]; j=.68 if d['look']=='quilt' else .80; return np.interp(r,[0,.45,.60,.64,.66,.70,.80,1],[0,.45,j,j,.85,.82,.85,1])
for n in names:
    # from very far: a hundred triangles, on the sheet of the far version
    R[n]['dot']=round_(between(R[n]['far'],dict(jacket=.26,trousers=.26,boot=.22,glove=.24,hat=.30,pom=.4,head=.20))); R[n]['look']['dot']=look_at(R[n]['dot']['W'],(cast.CROWD if n in cast.CROWD else cast.STAFF)[n].get('aim'))
    for lv,key in enumerate(('near','middle','far','dot')):
        m=R[n][key]; at,x,y,s=slot[n] if lv<2 else slot[n+'/far']; uv=(m['uv']*s+[x,y])/N; P=np.round((m['P']-LOW)/SPAN*65535); assert P.min()>=0 and P.max()<=65535,(n,key,P.min(),P.max()); W=m['W'].copy(); most=4 if lv==0 else 3 if lv==1 else 1; o=np.argsort(-W,axis=1)[:,:4]; w=np.take_along_axis(W,o,1); w[:,most:]=0; w[w<.02]=0; w/=w.sum(1,keepdims=True); q=np.floor(w*255+1e-9); rest=255-q.sum(1); f=w*255-q; r=np.argsort(np.argsort(-f,axis=1),axis=1); q=q+(r<rest[:,None])*(w>0); q[:,0]+=255-q.sum(1); o=np.where(q>0,o,0)
        # corners that became equal are one
        look=np.round(np.clip(R[n]['look'][key],0,1)*255); ro=np.round(np.clip(cloth(n,m['Ro']),0,1)*255); nn=np.round(m['N']/np.maximum(np.linalg.norm(m['N'],axis=1),1e-9)[:,None]*127); uq=np.round(uv*65535); row=np.c_[P,nn,uq,look,ro,o,q].astype(np.int64); u,first,inv=np.unique(row,axis=0,return_index=True,return_inverse=True); F=inv.reshape(-1)[m['F']]; F=F[(F[:,0]!=F[:,1])&(F[:,1]!=F[:,2])&(F[:,0]!=F[:,2])]
        import meshoptimizer as mo; idx=F.astype(np.uint32).ravel(); t=np.zeros_like(idx); mo.optimize_vertex_cache(t,idx,index_count=len(idx),vertex_count=len(u)); _,k0=np.unique(t,return_index=True); order=t[np.sort(k0)]; re=np.zeros(len(u),np.uint32); re[order]=np.arange(len(order)); u=u[order]; idx=re[t]; c=len(u)
        v=lambda a,dt,pad: np.c_[a,np.zeros((c,pad))].astype(dt).tobytes()
        p=accessor(view(v(u[:,:3],np.uint16,1),8,34962),5123,'VEC3',c,True,min=[int(z) for z in u[:,:3].min(0)],max=[int(z) for z in u[:,:3].max(0)]); no=accessor(view(v(u[:,3:6],np.int8,1),4,34962),5120,'VEC3',c,True); t0=accessor(view(v(u[:,6:8],np.uint16,0),4,34962),5123,'VEC2',c,True); t1=accessor(view(v(u[:,8:10],np.uint8,2),4,34962),5121,'VEC2',c,True); jo=accessor(view(v(u[:,10:14],np.uint8,0),4,34962),5121,'VEC4',c); we=accessor(view(v(u[:,14:18],np.uint8,0),4,34962),5121,'VEC4',c,True); ix=accessor(view(idx.astype(np.uint16).tobytes(),None,34963),5123,'SCALAR',len(idx)); assert c<65536
        meshes.append(dict(name=f'{n}_{lv}',primitives=[dict(attributes=dict(POSITION=p,NORMAL=no,TEXCOORD_0=t0,TEXCOORD_1=t1,JOINTS_0=jo,WEIGHTS_0=we),indices=ix,material=0 if at=='crowd' else 1)])); nodes.append(dict(name=f'{n}_{lv}',mesh=len(meshes)-1,scale=[SPAN]*3,translation=[float(z) for z in LOW])); sizes[f'{n}_{lv}']=(len(idx)//3,c); total+=c
mats=[]; tx=[]
for k in ('crowd','staff'):
    a=atlas[k]; t=lambda i:(tx.append(dict(extensions=dict(EXT_texture_webp=dict(source=i)),sampler=0)),len(tx)-1)[1]; half=a['tint'].reshape(N//2,2,N//2,2,3).mean((1,3)); c=t(pic(srgb(a['color']),86)); nm=t(pic(((a['normal']*.5+.5)*255+.5).clip(0,255).astype(np.uint8),88)); ti=t(pic((half*255+.5).astype(np.uint8),80,True)); mats.append(dict(name='People '+k,pbrMetallicRoughness=dict(baseColorTexture=dict(index=c),metallicFactor=0,roughnessFactor=.8),normalTexture=dict(index=nm),occlusionTexture=dict(index=ti,strength=0)))
g=dict(asset=dict(version='2.0',generator='scripts/people/pack.py',copyright='Faces, bodies and motions: Microsoft Rocketbox, (c) 2020 Microsoft, MIT. Clothes and equipment made for this game.'),extensionsUsed=['KHR_mesh_quantization','EXT_texture_webp'],extensionsRequired=['KHR_mesh_quantization','EXT_texture_webp'],scene=0,scenes=[dict(nodes=list(range(len(nodes))))],nodes=nodes,meshes=meshes,materials=mats,textures=tx,images=images,samplers=[dict(magFilter=9729,minFilter=9987,wrapS=33071,wrapT=33071)],accessors=acc,bufferViews=views)
binary=b''.join(bufs); binary+=b'\0'*((-len(binary))%4); g['buffers']=[dict(byteLength=len(binary))]; js=json.dumps(g,separators=(',',':')).encode(); js+=b' '*((-len(js))%4); open(f'{out}/people.glb','wb').write(struct.pack('<III',0x46546C67,2,28+len(js)+len(binary))+struct.pack('<II',len(js),0x4E4F534A)+js+struct.pack('<II',len(binary),0x004E4942)+binary)
# the motions: for each image and bone its turn (4) and the place of its joint (3, metres / 4)
rows=[]; who={}; REACH=4
def write(q,x): a=np.zeros((len(q),q.shape[1],8)); a[...,:4]=q; assert np.abs(x).max()<REACH; a[...,4:7]=x/REACH; rows.append(np.round(a*32767).astype('<i2')); return sum(len(r) for r in rows)-len(q)
for n in names:
    G=pickle.load(open(f'out/{n}.moves.pkl','rb')); L={}; rest=write(np.tile([0,0,0,1.],(1,len(G['rest']),1)),G['rest'][None])
    for k,m in G['moves'].items():
        q=m['q'].copy(); s=np.ones(q.shape[1])
        for i in range(1,len(q)): s=np.where((q[i]*q[i-1]).sum(-1)<0,-1,1); q[i]*=s[:,None]
        # the first image again at the end: the small step made during the loop is spread over it
        x=m['x'].copy(); go=x[-1]-x[0]; assert np.abs(go).max()<.08 and np.ptp(go,axis=0).max()<.01 and np.abs((q[-1]*q[0]).sum(-1)).min()>.9999,(n,k); x-=np.linspace(0,1,len(x))[:,None,None]*go; q[-1]=q[0]*np.where((q[0]*q[-2]).sum(-1)<0,-1,1)[:,None]
        L[k]=[write(q,x),len(q)-1]+([round(float(m['go']),4)] if k=='walk' else [])
    m=R[n]['near']; h=next(m['P'][a:b] for q,a,b in m['parts'] if q=='head'); top=max(m['P'][a:b,1].max() for q,a,b in m['parts'] if q in ('head','hat')); who[n]=dict(height=round(float(top),3),head=[round(float(v),3) for v in (h.min(0)+h.max(0))/2],rest=rest,moves=L)
data=np.concatenate(rows); head=json.dumps(dict(fps=FPS,bones=data.shape[1],rows=len(data),people=who),separators=(',',':')).encode(); head+=b' '*((-len(head)-4)%8); open(f'{out}/people-motion.bin','wb').write(struct.pack('<I',len(head))+head+data.tobytes())
print('performers',len(names),'corners',total,'glb MB',round(os.path.getsize(f'{out}/people.glb')/1e6,2),'motions kB',round(os.path.getsize(f'{out}/people-motion.bin')/1e3),'rows',len(data)); print('sheets kB',[views[i['bufferView']]['byteLength']//1000 for i in images]); print(sizes)
[Image.fromarray(srgb(atlas[k]['color'])).save(f'atlas_{k}.jpg',quality=85) for k in atlas]
