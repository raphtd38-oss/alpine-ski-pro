"""Folds of the bib: a looser cloth over the suit, set on the crouch, written in its own sheet (front | back)."""
import sys; sys.path.insert(0,'.'); import numpy as np, open3d as o3d
from PIL import Image; from scipy import ndimage as nd; from scipy.sparse import coo_matrix,diags
from assemble import *; import folds
p=parts()['bib']; r=np.round(p['V'],3); u,first,weld=np.unique(r,axis=0,return_index=True,return_inverse=True); weld=weld.reshape(-1); F=weld[p['F']]; print('bib',len(first),len(F))
h,x,b,Fd=folds.simulate(p['V'][first],p['W'][first][:,:33],F,1,extra=1.035,tether=.006,kb=.2,outer=1.6); D=x-b
e=np.vstack([Fd[:,[0,1]],Fd[:,[1,2]],Fd[:,[2,0]]]); L=coo_matrix((np.ones(len(e)*2),(np.r_[e[:,0],e[:,1]],np.r_[e[:,1],e[:,0]])),shape=(len(x),len(x))).tocsr(); L.data[:]=1; L=(diags(1/np.asarray(L.sum(1)).ravel())@L).tocsr()
for _ in range(8): D=.35*D+.65*(L@D)
x=b+D*1.5; n0,n1=vn(b,Fd),vn(x,Fd)
from suitmap import sub
def corners(a):
    c=a[p['F']].astype(float)
    for _ in range(3): c=sub(c)
    return c
Bc=b[:len(first)][weld]; T,Bv=frame(Bc,p['uv'],p['F']); UV=corners(p['uv']); TC,BC=corners(unit(T)),corners(unit(Bv)); W,H=1024,512; nf=len(UV); s=o3d.t.geometry.RaycastingScene(); s.add_triangles(o3d.core.Tensor(np.concatenate([UV.reshape(-1,2)*[W,H],np.zeros((nf*3,1))],1).astype(np.float32)),o3d.core.Tensor(np.arange(nf*3,dtype=np.uint32).reshape(-1,3)))
U,V=np.meshgrid(np.arange(W)+.5,np.arange(H)+.5); g=s.cast_rays(o3d.core.Tensor(np.stack([U,V,U*0+5,U*0,U*0,U*0-1],-1).astype(np.float32))); f=g['primitive_ids'].numpy(); c=g['primitive_uvs'].numpy(); ok=np.isfinite(g['t_hit'].numpy()); f=f[ok]; c1,c2=c[ok][:,:1],c[ok][:,1:2]; c0=1-c1-c2
va=lambda a: unit(a[Fd[f,0]]*c0+a[Fd[f,1]]*c1+a[Fd[f,2]]*c2); ca=lambda a: a[f,0]*c0+a[f,1]*c1+a[f,2]*c2; a0,a1=va(n0),va(n1); t=ca(TC); t=unit(t-(t*a0).sum(1,keepdims=True)*a0); w=np.sign((np.cross(a0,t)*-ca(BC)).sum(1)); bt=np.cross(a0,t)*w[:,None]
n=np.stack([(a1*t).sum(1),(a1*bt).sum(1),(a1*a0).sum(1)],1); n/=np.maximum(n[:,2:],.25); sl=np.hypot(n[:,0],n[:,1]); n[:,:2]*=(.6*np.tanh(sl/.6)/np.maximum(sl,1e-6))[:,None]; n[:,2]=1; n=unit(n)
o=np.zeros((H,W,3)); o[...,2]=1; o[ok]=n; i=nd.distance_transform_edt(~ok,return_distances=False,return_indices=True); o=o[i[0],i[1]]; Image.fromarray(np.clip(o*127.5+128,0,255).astype(np.uint8)).save('tex/bib_n.png'); print('filled',ok.mean().round(2))
