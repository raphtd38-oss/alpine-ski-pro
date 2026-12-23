"""Folds of the suit: the cloth cut for the standing body, set on the crouched one. Heights (cm) over the taut skin, on a mesh subdivided three times."""
import sys,time; sys.path.insert(0,'.'); import numpy as np, numba as nb
from rigdef import *; from meshcut import clip
t0=time.time(); kp=np.load('keyposes.npz'); S=kp['S'].astype(float); names,R,P=bones(S); k=np.load('suit_fit.npz'); B=[str(b) for b in k['B']]
M=np.stack([R[b].as_matrix() for b in B],1); T=np.stack([P[b] for b in B],1); O=T-np.einsum('nbij,bj->nbi',M,T[0])
def mids(F,n):
    e=np.sort(np.vstack([F[:,[0,1]],F[:,[1,2]],F[:,[2,0]]]),1); u,i=np.unique(e,axis=0,return_inverse=True); i=i.reshape(-1); m=n+i.reshape(3,-1).T
    return u,np.vstack([np.c_[F[:,0],m[:,0],m[:,2]],np.c_[F[:,1],m[:,1],m[:,0]],np.c_[F[:,2],m[:,2],m[:,1]],m])
def vn(v,f):
    N=np.zeros_like(v); c=np.cross(v[f[:,1]]-v[f[:,0]],v[f[:,2]]-v[f[:,0]]); [np.add.at(N,f[:,q],c) for q in range(3)]; return N/np.maximum(np.linalg.norm(N,axis=1),1e-12)[:,None]
def dense(v,F,levels,a=.7):
    """rounded subdivision: new points on the tangent planes of the coarse corners"""
    n=vn(v,F)
    for _ in range(levels):
        u,F2=mids(F,len(v)); m=(v[u[:,0]]+v[u[:,1]])/2; q=[m-((m-v[u[:,c]])*n[u[:,c]]).sum(1)[:,None]*n[u[:,c]] for c in (0,1)]; x=m*(1-a)+a*(q[0]+q[1])/2
        nn=n[u[:,0]]+n[u[:,1]]; nn/=np.linalg.norm(nn,axis=1)[:,None]; v=np.vstack([v,x]); n=np.vstack([n,nn]); F=F2
    return v,F
@nb.njit(cache=True,fastmath=True)
def relax(x,b,n,E,L0,EB,LB,iters,ks,kc,kb,tether,inner,outer,fix):
    for it in range(iters):
        for c in range(len(E)):
            i,j=E[c,0],E[c,1]; dx=x[j,0]-x[i,0]; dy=x[j,1]-x[i,1]; dz=x[j,2]-x[i,2]; d=(dx*dx+dy*dy+dz*dz)**.5+1e-9; k=(kc if d<L0[c] else ks)*.5*(d-L0[c])/d
            wi,wj=fix[i],fix[j]
            x[i,0]+=wi*k*dx; x[i,1]+=wi*k*dy; x[i,2]+=wi*k*dz; x[j,0]-=wj*k*dx; x[j,1]-=wj*k*dy; x[j,2]-=wj*k*dz
        for c in range(len(EB)):
            i,j=EB[c,0],EB[c,1]; dx=x[j,0]-x[i,0]; dy=x[j,1]-x[i,1]; dz=x[j,2]-x[i,2]; d=(dx*dx+dy*dy+dz*dz)**.5+1e-9; k=kb*.5*(d-LB[c])/d
            x[i,0]+=k*dx; x[i,1]+=k*dy; x[i,2]+=k*dz; x[j,0]-=k*dx; x[j,1]-=k*dy; x[j,2]-=k*dz
        for i in range(len(x)):
            h=(x[i,0]-b[i,0])*n[i,0]+(x[i,1]-b[i,1])*n[i,1]+(x[i,2]-b[i,2])*n[i,2]; g=-tether*h
            if h+g<inner: g=inner-h
            if h+g>outer: g=outer-h
            tx=x[i,0]-b[i,0]-h*n[i,0]; ty=x[i,1]-b[i,1]-h*n[i,1]; tz=x[i,2]-b[i,2]-h*n[i,2]; q=.02
            x[i,0]+=g*n[i,0]-q*tx; x[i,1]+=g*n[i,1]-q*ty; x[i,2]+=g*n[i,2]-q*tz
    return x
def opposite(F):
    """pairs of points across each inner edge"""
    e=np.sort(np.vstack([F[:,[0,1]],F[:,[1,2]],F[:,[2,0]]]),1); o=np.r_[F[:,2],F[:,0],F[:,1]]; key=e[:,0].astype(np.int64)*(F.max()+1)+e[:,1]; s=np.argsort(key,kind='stable'); k_,o=key[s],o[s]; m=np.where(k_[1:]==k_[:-1])[0]; return np.c_[o[m],o[m+1]]
def simulate(X,W,F,p,levels=3,extra=1.015,slack=.0,tether=.012,kb=.12,outer=1.3,seed=1,iters=(260,220,260)):
    lbs=np.einsum('vb,bij,vj->vi',W,M[p],X,optimize=True)+W@O[p]; x=None; rng=np.random.default_rng(seed)
    for lv in range(1,levels+1):
        r0,Fd=dense(X,F,lv); b,_=dense(lbs,F,lv); n=vn(b,Fd); E=np.unique(np.sort(np.vstack([Fd[:,[0,1]],Fd[:,[1,2]],Fd[:,[2,0]]]),1),axis=0); L0=np.linalg.norm(r0[E[:,0]]-r0[E[:,1]],axis=1)*(extra+slack)
        Eb=opposite(Fd); LB=np.linalg.norm(b[Eb[:,0]]-b[Eb[:,1]],axis=1)*1.0; rng.shuffle(E.T) if False else None
        o_=rng.permutation(len(E)); E=E[o_]; L0=L0[o_]
        if x is None: x=b+n*rng.normal(0,.05,len(b))[:,None]
        else: hprev,tprev=h,tg; u,_=mids(Fprev,len(hprev)); h2=np.r_[hprev,(hprev[u[:,0]]+hprev[u[:,1]])/2]; tg2=np.vstack([tprev,(tprev[u[:,0]]+tprev[u[:,1]])/2]); x=b+n*(h2+rng.normal(0,.008,len(b)))[:,None]+tg2
        fix=np.ones(len(b)); x=relax(x.copy(),b,n,E.astype(np.int64),L0,Eb.astype(np.int64),LB,iters[lv-1],.18,.95,kb if lv<3 else .42,tether*(1. if lv<3 else .6),-.02,outer,fix)
        h=((x-b)*n).sum(1); tg=x-b-h[:,None]*n; Fprev=Fd; print('level',lv,len(b),'h mm mean',round(h.mean()*10,2),'p99',round(np.percentile(h,99)*10,1),'std',round(h.std()*10,2),round(time.time()-t0,1),flush=True)
    return h,x,b,Fd
if __name__=='__main__':
    q=np.load('suit_uv.npz'); X,W,F=q['X'][q['first']],q['W'][q['first']],q['weld'][q['F']]
    h,x,b,Fd=simulate(X,W,F,1); np.savez('folds.npz',h=h,x=x.astype(np.float32),b=b.astype(np.float32),F=Fd,Xc=X,Wc=W,Fc=F,r0=dense(X,F,3)[0].astype(np.float32))
