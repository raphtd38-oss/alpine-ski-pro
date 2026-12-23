"""glb.py out.glb : the finished racer, one skin of 39 flat bones, metres, the axes of the game (Y up, +Z ahead, left hand at +X)."""
import sys,io,json,struct; sys.path.insert(0,'.'); import numpy as np
from PIL import Image; from assemble import *
out=sys.argv[1]; P_=parts(); blob=bytearray(); views=[]; acc=[]; imgs=[]; tex=[]; mats=[]
def view(b,stride=None,target=None):
    while len(blob)%4: blob.append(0)
    v=dict(buffer=0,byteOffset=len(blob),byteLength=len(b)); 
    if stride: v['byteStride']=stride
    if target: v['target']=target
    blob.extend(b); views.append(v); return len(views)-1
def accessor(a,kind,norm=False,stride=None,target=34962,mm=False):
    ct={np.dtype('f4'):5126,np.dtype('u2'):5123,np.dtype('i2'):5122,np.dtype('u1'):5121,np.dtype('i1'):5120}[a.dtype]
    d=dict(bufferView=view(a.tobytes(),stride,target),componentType=ct,count=len(a),type=kind)
    if norm: d['normalized']=True
    if mm: d['min']=a.min(0).tolist(); d['max']=a.max(0).tolist()
    acc.append(d); return len(acc)-1
def texture(name,q,lossless=False,size=None):
    im=Image.open(f'tex/{name}.png').convert('RGB'); im=im.resize(size,Image.LANCZOS) if size else im; f=io.BytesIO(); im.save(f,'WEBP',quality=q,method=6,lossless=lossless,use_sharp_yuv=True); b=f.getvalue(); print(name,im.size,len(b)//1024,'KB'); imgs.append(dict(name=name,mimeType='image/webp',bufferView=view(b))); tex.append(dict(name=name,sampler=0,extensions=dict(EXT_texture_webp=dict(source=len(imgs)-1)))); return len(tex)-1
n_={k:texture(k+'_n',92) for k in ('suit','gear','bib')}; o_={k:texture(k+'_o',84) for k in ('suit','gear','ski')}
def material(name,a,n=None,o=None,rough=1.,metal=1.,color=None):
    m=dict(name=name,pbrMetallicRoughness=dict(metallicFactor=metal,roughnessFactor=rough)); p=m['pbrMetallicRoughness']
    if a is not None: p['baseColorTexture']=dict(index=a)
    if color: p['baseColorFactor']=color
    if o is not None: p['metallicRoughnessTexture']=dict(index=o); m['occlusionTexture']=dict(index=o)
    if n is not None: m['normalTexture']=dict(index=n)
    mats.append(m); return len(mats)-1
M=dict(suit=material('suit',texture('suit_a',88),n_['suit'],o_['suit']),gear=material('gear',texture('gear_a',88),n_['gear'],o_['gear']),bib=material('bib',None,n_['bib'],rough=.62,metal=0.),lens=material('lens',None,rough=.05,color=[.95,.42,.08,1.]))
material('suit other',texture('suit_b',86),n_['suit'],o_['suit']); material('gear other',texture('gear_b',86),n_['gear'],o_['gear']); material('ski',texture('ski_a',88),None,o_['ski']); material('ski other',texture('ski_b',86),None,o_['ski'])
def quat(R):
    from scipy.spatial.transform import Rotation as Ro
    return Ro.from_matrix(R).as_quat().tolist()
nodes=[dict(name='Racer',children=[])]; ib=[]
for b in BONES:
    R,c=FR[b]; d=dict(name=b,translation=(c/100).tolist()); 
    if not np.allclose(R,np.eye(3)): d['rotation']=quat(R)
    nodes[0]['children'].append(len(nodes)); nodes.append(d); m=np.eye(4); m[:3,:3]=R.T; m[:3,3]=-R.T@c/100; ib.append(m.T.reshape(-1))
skin=dict(name='Racer',joints=list(range(1,1+len(BONES))),inverseBindMatrices=accessor(np.array(ib,'f4'),'MAT4',target=None)); meshes=[]; tri=0
for k,p in P_.items():
    V=p['V']/100; F=p['F']; W=p['W']; o=np.argsort(-W,1)[:,:4]; w=np.take_along_axis(W,o,1); w/=w.sum(1,keepdims=True); q=np.floor(w*255+.5).astype(int); q[:,0]+=255-q.sum(1); assert (q>=0).all(); o[q==0]=0
    a=dict(POSITION=accessor(V.astype('f4'),'VEC3',mm=True)); n4=np.zeros((len(V),4),'i2'); n4[:,:3]=np.round(unit(p['N'])*32767); a['NORMAL']=accessor(n4,'VEC3',True,8)
    if k!='lens':
        t4=np.zeros((len(V),4),'i1'); t4[:,:3]=np.round(unit(p['T'][:,:3])*127); t4[:,3]=np.where(p['T'][:,3]<0,-127,127); a['TANGENT']=accessor(t4,'VEC4',True,4); uv=p['uv']; assert uv.min()>=-1e-6 and uv.max()<=1+1e-6,(k,uv.min(),uv.max()); a['TEXCOORD_0']=accessor(np.round(np.clip(uv,0,1)*65535).astype('u2'),'VEC2',True,4)
    a['JOINTS_0']=accessor(o.astype('u1'),'VEC4',stride=4); a['WEIGHTS_0']=accessor(q.astype('u1'),'VEC4',True,4)
    mat={'suit':'suit','bib':'bib','lens':'lens'}.get(k,'gear'); meshes.append(dict(name=k,primitives=[dict(attributes=a,indices=accessor(F.reshape(-1).astype('u2'),'SCALAR',target=34963),material=M[mat])])); nodes[0]['children'].append(len(nodes)); nodes.append(dict(name=k,mesh=len(meshes)-1,skin=0)); tri+=len(F)
g=dict(asset=dict(version='2.0',generator='Alpine Ski Pro, scripts/racer',copyright='Body derived from MHR (Meta, Apache-2.0) and Blender Human Base Meshes (CC0); see docs/ASSETS.md'),extensionsUsed=['EXT_texture_webp','KHR_mesh_quantization'],extensionsRequired=['EXT_texture_webp','KHR_mesh_quantization'],scene=0,scenes=[dict(nodes=[0])],nodes=nodes,meshes=meshes,skins=[skin],materials=mats,textures=tex,images=imgs,samplers=[dict(magFilter=9729,minFilter=9987,wrapS=33071,wrapT=33071)],accessors=acc,bufferViews=views)
while len(blob)%4: blob.append(0)
g['buffers']=[dict(byteLength=len(blob))]; j=json.dumps(g,separators=(',',':')).encode(); j+=b' '*(-len(j)%4)
open(out,'wb').write(struct.pack('<III',0x46546C67,2,12+8+len(j)+8+len(blob))+struct.pack('<II',len(j),0x4E4F534A)+j+struct.pack('<II',len(blob),0x004E4942)+bytes(blob)); print(out,tri,'triangles',sum(len(p['V']) for p in P_.values()),'vertices',round((len(blob)+len(j))/1e6,2),'MB')
