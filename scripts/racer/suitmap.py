"""Textures of the suit: folds and seams (normal), shade of the crouch, cut and colours (two teams)."""
import sys,time; sys.path.insert(0,'.'); import numpy as np, open3d as o3d
from PIL import Image,ImageDraw,ImageFont; from scipy import ndimage as nd
from folds import vn; t0=time.time(); N=2048
q=np.load('suit_uv.npz'); d=np.load('folds.npz'); side=float(q['side']); isl=q['isl']; names=[str(n) for n in q['names']]; Fw=q['F']; PX=side/N
def sub(C):
    m=[(C[:,a]+C[:,b])/2 for a,b in ((0,1),(1,2),(2,0))]; return np.concatenate([np.stack([C[:,0],m[0],m[2]],1),np.stack([C[:,1],m[1],m[0]],1),np.stack([C[:,2],m[2],m[1]],1),np.stack(m,1)])
def corners(a,L=3):
    c=a[Fw].astype(float)
    for _ in range(L): c=sub(c)
    return c
# frame of the texture on the coarse mesh, as the game sees it
def frame(P,uv,F):
    e1,e2=P[F[:,1]]-P[F[:,0]],P[F[:,2]]-P[F[:,0]]; a,b=uv[F[:,1]]-uv[F[:,0]],uv[F[:,2]]-uv[F[:,0]]; det=a[:,0]*b[:,1]-a[:,1]*b[:,0]; det=np.where(np.abs(det)<1e-14,1e-14,det)
    tu=(e1*b[:,1:2]-e2*a[:,1:2])/det[:,None]; tv=(e2*a[:,:1]-e1*b[:,:1])/det[:,None]; ar=np.linalg.norm(np.cross(e1,e2),axis=1)[:,None]; T=np.zeros_like(P); B=np.zeros_like(P)
    for k in range(3): np.add.at(T,F[:,k],tu*ar); np.add.at(B,F[:,k],tv*ar)
    return T,B
if __name__=='__main__':
    weld=q['weld']; Bc=d['b'][:len(d['Xc'])].astype(float)[weld]; T,Bv=frame(Bc,q['uv'],Fw)
    UV=corners(q['uv']); TC=corners(T/np.linalg.norm(T,axis=1,keepdims=True)); BC=corners(Bv/np.linalg.norm(Bv,axis=1,keepdims=True)); nf=len(UV); ISL=np.tile(isl[Fw[:,0]],64)
    Fd=d['F']; x,b,r0=d['x'].astype(float),d['b'].astype(float),d['r0'].astype(float); AMP=1.9; 
    from scipy.sparse import coo_matrix,diags
    e=np.vstack([Fd[:,[0,1]],Fd[:,[1,2]],Fd[:,[2,0]]]); L=coo_matrix((np.ones(len(e)*2),(np.r_[e[:,0],e[:,1]],np.r_[e[:,1],e[:,0]])),shape=(len(x),len(x))).tocsr(); L.data[:]=1; L=(diags(1/np.asarray(L.sum(1)).ravel())@L).tocsr(); D=x-b
    for _ in range(7): D=.35*D+.65*(L@D)      # a suit has no creases finer than a centimetre
    x=b+D*AMP
    nb_,nx=vn(b,Fd),vn(x,Fd)
    # shade of the crouch, 48 rays from each point
    s=o3d.t.geometry.RaycastingScene(); s.add_triangles(o3d.core.Tensor(x.astype(np.float32)),o3d.core.Tensor(Fd.astype(np.uint32))); rng=np.random.default_rng(2); ao=np.zeros(len(x)); K=48
    for i in range(K):
        r=rng.normal(size=3); r/=np.linalg.norm(r); D=nx+r*.999; D/=np.linalg.norm(D,axis=1,keepdims=True); t=s.cast_rays(o3d.core.Tensor(np.hstack([x+nx*.12,D]).astype(np.float32)))['t_hit'].numpy(); ao+=np.where(np.isfinite(t),np.clip(t/38,0,1)**.6,1)
    ao/=K; print('shade',ao.mean().round(2),round(time.time()-t0,1),flush=True)
    # stretch of the cloth between the pattern and the crouch
    def area(p): return np.linalg.norm(np.cross(p[Fd[:,1]]-p[Fd[:,0]],p[Fd[:,2]]-p[Fd[:,0]]),axis=1)
    st=np.zeros(len(x)); w_=np.zeros(len(x)); a0,a1=area(r0),area(b)
    for k in range(3): np.add.at(st,Fd[:,k],a1); np.add.at(w_,Fd[:,k],a0)
    st/=w_
    # texels
    m=o3d.t.geometry.RaycastingScene(); P=np.concatenate([UV.reshape(-1,2)*N,np.zeros((nf*3,1))],1).astype(np.float32); m.add_triangles(o3d.core.Tensor(P),o3d.core.Tensor(np.arange(nf*3,dtype=np.uint32).reshape(-1,3)))
    g=(np.arange(N)+.5).astype(np.float32); U,V=np.meshgrid(g,g); ray=np.stack([U,V,np.full_like(U,5),np.zeros_like(U),np.zeros_like(U),-np.ones_like(U)],-1); h=m.cast_rays(o3d.core.Tensor(ray)); f=h['primitive_ids'].numpy(); c=h['primitive_uvs'].numpy(); ok=np.isfinite(h['t_hit'].numpy()); print('filled',ok.mean().round(3),round(time.time()-t0,1),flush=True)
    f=f[ok]; c1,c2=c[ok][:,0:1],c[ok][:,1:2]; c0=1-c1-c2
    vat=lambda a: (a[Fd[f,0]].reshape(len(f),-1)*c0+a[Fd[f,1]].reshape(len(f),-1)*c1+a[Fd[f,2]].reshape(len(f),-1)*c2); cat=lambda a: a[f,0]*c0+a[f,1]*c1+a[f,2]*c2
    unit=lambda a: a/np.maximum(np.linalg.norm(a,axis=1,keepdims=True),1e-9)
    n0,n1=unit(vat(nb_)),unit(vat(nx)); t=cat(TC); t=unit(t-(t*n0).sum(1,keepdims=True)*n0); bv=cat(BC); w=np.sign((np.cross(n0,t)*-bv).sum(1)); bt=np.cross(n0,t)*w[:,None]     # up in the picture = decreasing v
    np.savez('texel_at.npz',f=Fd[f].astype(np.int32),c=np.hstack([c0,c1,c2]).astype(np.float32)); np.savez('texel.npz',ok=ok,P=vat(r0).astype(np.float32),n=np.stack([(n1*t).sum(1),(n1*bt).sum(1),(n1*n0).sum(1)],1).astype(np.float32),ao=vat(ao)[:,0].astype(np.float32),st=vat(st)[:,0].astype(np.float32),isl=ISL[f].astype(np.int8),rn=unit(vat(vn(r0,Fd))).astype(np.float32)); print('done',round(time.time()-t0,1))
