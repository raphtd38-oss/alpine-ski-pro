"""glb.py : the files that the game loads: small numbers for the places, pictures in WebP."""
import io,json,struct,numpy as np; from PIL import Image
class File:
    def __init__(s,by,owner): s.by=by; s.owner=owner; s.bufs=[]; s.views=[]; s.acc=[]; s.images=[]; s.meshes=[]; s.nodes=[]; s.n=0
    def view(s,b,stride=None,target=None):
        pad=(-s.n)%4; pad and s.bufs.append(b'\0'*pad); s.n+=pad; v=dict(buffer=0,byteOffset=s.n,byteLength=len(b)); stride and v.update(byteStride=stride); target and v.update(target=target); s.bufs.append(b); s.n+=len(b); s.views.append(v); return len(s.views)-1
    def put(s,a,ct,typ,norm=False,stride=None,target=34962,**k): q=dict(bufferView=s.view(a.tobytes(),stride,target),componentType=ct,type=typ,count=len(a) if typ!='SCALAR' else a.size,**k); norm and q.update(normalized=True); s.acc.append(q); return len(s.acc)-1
    def pic(s,a,q): f=io.BytesIO(); Image.fromarray(a).save(f,'WEBP',quality=q,method=6,exact=True); s.images.append(dict(bufferView=s.view(f.getvalue()),mimeType='image/webp')); return len(s.images)-1
    def mesh(s,name,P,F,N,uv,material,T=None,small=True,uv1=None):
        import meshoptimizer as mo; i=F.astype(np.uint32).ravel(); t=np.zeros_like(i); mo.optimize_vertex_cache(t,i,index_count=len(i),vertex_count=len(P)); _,k=np.unique(t,return_index=True); o=t[np.sort(k)]; re=np.zeros(len(P),np.uint32); re[o]=np.arange(len(o)); i=re[t]; P,N,uv=P[o],N[o],uv[o]; T=None if T is None else T[o]; uv1=None if uv1 is None else uv1[o]; a={}; node=dict(name=name,mesh=len(s.meshes)); pad=lambda v,dt,n: np.c_[v,np.zeros((len(v),n))].astype(dt)
        if small: lo=P.min(0); span=float((P.max(0)-lo).max()); q=np.round((P-lo)/span*65535); a['POSITION']=s.put(pad(q,np.uint16,1),5123,'VEC3',True,8,min=[int(v) for v in q.min(0)],max=[int(v) for v in q.max(0)]); a['NORMAL']=s.put(pad(np.round(N*127),np.int8,1),5120,'VEC3',True,4); a['TEXCOORD_0']=s.put(np.round(uv*65535).astype(np.uint16),5123,'VEC2',True,4); node.update(scale=[span]*3,translation=[float(v) for v in lo])
        else:
            P=P.astype(np.float32); a['POSITION']=s.put(P,5126,'VEC3',min=[float(v) for v in P.min(0)],max=[float(v) for v in P.max(0)]); a['NORMAL']=s.put(N.astype(np.float32),5126,'VEC3'); a['TEXCOORD_0']=s.put(uv.astype(np.float32),5126,'VEC2')
            if T is not None: a['TANGENT']=s.put(T.astype(np.float32),5126,'VEC4')
            if uv1 is not None: a['TEXCOORD_1']=s.put(uv1.astype(np.float32),5126,'VEC2')
        s.meshes.append(dict(name=name,primitives=[dict(attributes=a,indices=s.put(i.astype(np.uint16 if len(P)<65536 else np.uint32),5123 if len(P)<65536 else 5125,'SCALAR',target=34963),material=material)])); s.nodes.append(node)
    def save(s,path,materials,textures):
        g=dict(asset=dict(version='2.0',generator=s.by,copyright=s.owner),extensionsUsed=['KHR_mesh_quantization','EXT_texture_webp'],extensionsRequired=['KHR_mesh_quantization','EXT_texture_webp'],scene=0,scenes=[dict(nodes=list(range(len(s.nodes))))],nodes=s.nodes,meshes=s.meshes,materials=materials,textures=textures,samplers=[dict(magFilter=9729,minFilter=9987,wrapS=33071,wrapT=33071)],images=s.images,accessors=s.acc,bufferViews=s.views); b=b''.join(s.bufs); b+=b'\0'*((-len(b))%4); g['buffers']=[dict(byteLength=len(b))]; j=json.dumps(g,separators=(',',':')).encode(); j+=b' '*((-len(j))%4); open(path,'wb').write(struct.pack('<III',0x46546C67,2,28+len(j)+len(b))+struct.pack('<II',len(j),0x4E4F534A)+j+struct.pack('<II',len(b),0x004E4942)+b)
