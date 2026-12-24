"""meshcut.py : cuts, smoothing and simplification of meshes."""
import numpy as np
def clip(F,phi,attrs):
    """cut the faces where phi < 0, new points on the edges; attrs: per-vertex arrays, interpolated"""
    out=[];new={};extra=[]
    n=len(phi)
    def cut(a,b):
        k=(min(a,b),max(a,b))
        if k not in new: t=phi[k[0]]/(phi[k[0]]-phi[k[1]]); new[k]=n+len(extra); extra.append((k[0],k[1],t))
        return new[k]
    s=phi>=0; c=s[F].sum(1); out=[tuple(f) for f in F[c==3]]
    for f in F[(c>0)&(c<3)]:
        i=[k for k in range(3) if s[f[k]]]
        if len(i)==1: a,b,d=f[i[0]],f[(i[0]+1)%3],f[(i[0]+2)%3]; out.append((a,cut(a,b),cut(a,d)))
        else: k=[k for k in range(3) if not s[f[k]]][0]; a,b,d=f[k],f[(k+1)%3],f[(k+2)%3]; x,y=cut(a,b),cut(a,d); out+= [(x,b,d),(x,d,y)]
    out=np.array(out); ex=np.array(extra) if extra else np.zeros((0,3)); i,j,t=ex[:,0].astype(int),ex[:,1].astype(int),ex[:,2]
    full=[np.concatenate([q,(q[i]*(1-t).reshape((-1,)+(1,)*(q.ndim-1))+q[j]*t.reshape((-1,)+(1,)*(q.ndim-1)))]) for q in attrs]
    u,inv=np.unique(out,return_inverse=True); return inv.reshape(-1,3),[q[u] for q in full]
