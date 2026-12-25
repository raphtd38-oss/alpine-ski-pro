"""cloth.py : clothes put on a body in its posture: threads that keep their length, folds that resist, weight, contact, and the cloth against itself."""
import numpy as np, numba as nb; from field import *
@nb.njit(cache=True,fastmath=True)
def tri_(f,lo,h,p0,p1,p2,out):
    """value and slope of a grid of distances"""
    n0,n1,n2=f.shape; a=min(max((p0-lo[0])/h,0.),n0-1.001); b=min(max((p1-lo[1])/h,0.),n1-1.001); c=min(max((p2-lo[2])/h,0.),n2-1.001); i,j,k=int(a),int(b),int(c); a-=i; b-=j; c-=k
    q000,q100,q010,q110=f[i,j,k],f[i+1,j,k],f[i,j+1,k],f[i+1,j+1,k]; q001,q101,q011,q111=f[i,j,k+1],f[i+1,j,k+1],f[i,j+1,k+1],f[i+1,j+1,k+1]
    x00=q000+(q100-q000)*a; x10=q010+(q110-q010)*a; x01=q001+(q101-q001)*a; x11=q011+(q111-q011)*a; y0=x00+(x10-x00)*b; y1=x01+(x11-x01)*b
    out[1]=(((q100-q000)*(1-b)+(q110-q010)*b)*(1-c)+((q101-q001)*(1-b)+(q111-q011)*b)*c); out[2]=((x10-x00)*(1-c)+(x11-x01)*c); out[3]=y1-y0; l=(out[1]**2+out[2]**2+out[3]**2)**.5+1e-9; out[1]/=l; out[2]/=l; out[3]/=l; return y0+(y1-y0)*c
@nb.njit(cache=True,fastmath=True)
def apart(x,w,rest,r,near,m):
    """the cloth does not go through itself: points closer than r, that are not neighbours on the cloth, part"""
    n=len(x); lo0,lo1,lo2=x[:,0].min(),x[:,1].min(),x[:,2].min(); d0=int((x[:,0].max()-lo0)/r)+2; d1=int((x[:,1].max()-lo1)/r)+2; d2=int((x[:,2].max()-lo2)/r)+2; head=-np.ones(d0*d1*d2,np.int32); nxt=np.empty(n,np.int32); key=np.empty((n,3),np.int32)
    for i in range(n): a,b,c=int((x[i,0]-lo0)/r),int((x[i,1]-lo1)/r),int((x[i,2]-lo2)/r); key[i,0]=a; key[i,1]=b; key[i,2]=c; q=(a*d1+b)*d2+c; nxt[i]=head[q]; head[q]=i
    hits=0
    for i in range(n):
        for a in range(max(key[i,0]-1,0),min(key[i,0]+2,d0)):
            for b in range(max(key[i,1]-1,0),min(key[i,1]+2,d1)):
                for c in range(max(key[i,2]-1,0),min(key[i,2]+2,d2)):
                    j=head[(a*d1+b)*d2+c]
                    while j>=0:
                        if j>i:
                            e0=x[j,0]-x[i,0]; e1=x[j,1]-x[i,1]; e2=x[j,2]-x[i,2]; d=e0*e0+e1*e1+e2*e2
                            if d<r*r:
                                s=(rest[j,0]-rest[i,0])**2+(rest[j,1]-rest[i,1])**2+(rest[j,2]-rest[i,2])**2
                                if s>near*near:
                                    d=d**.5+1e-9; k=m*(r-d)/d/(w[i]+w[j]+1e-9); x[i,0]-=w[i]*k*e0; x[i,1]-=w[i]*k*e1; x[i,2]-=w[i]*k*e2; x[j,0]+=w[j]*k*e0; x[j,1]+=w[j]*k*e1; x[j,2]+=w[j]*k*e2; hits+=1
                        j=nxt[j]
    return hits
@nb.njit(cache=True,fastmath=True)
def run(x,w,F,E,L0,ks,kc,Bd,LB,kb,f,lo,h,skin,mu,grav,press,goal,hold,rest,steps,iters,dt,damp,rself,wself):
    n=len(x); v=np.zeros_like(x); o=np.empty(4); p=x.copy()
    for st in range(steps):
        N=np.zeros_like(x)
        if press!=0:
            for t in range(len(F)):
                a,b,c=F[t]; u0,u1,u2=x[b,0]-x[a,0],x[b,1]-x[a,1],x[b,2]-x[a,2]; q0,q1,q2=x[c,0]-x[a,0],x[c,1]-x[a,1],x[c,2]-x[a,2]; m0,m1,m2=u1*q2-u2*q1,u2*q0-u0*q2,u0*q1-u1*q0
                for i in (a,b,c): N[i,0]+=m0; N[i,1]+=m1; N[i,2]+=m2
        for i in range(n):
            l=(N[i,0]**2+N[i,1]**2+N[i,2]**2)**.5+1e-12
            for c in range(3): v[i,c]=v[i,c]*damp+dt*press*N[i,c]/l
            v[i,1]-=dt*grav
            for c in range(3): p[i,c]=x[i,c]; x[i,c]+=dt*v[i,c]*(w[i]>0)
        for it in range(iters):
            for e in range(len(E)):
                i,j=E[e,0],E[e,1]; d0=x[j,0]-x[i,0]; d1=x[j,1]-x[i,1]; d2=x[j,2]-x[i,2]; d=(d0*d0+d1*d1+d2*d2)**.5+1e-9; s=w[i]+w[j]
                if s==0: continue
                k=(kc if d<L0[e] else ks)*(d-L0[e])/d/s; x[i,0]+=w[i]*k*d0; x[i,1]+=w[i]*k*d1; x[i,2]+=w[i]*k*d2; x[j,0]-=w[j]*k*d0; x[j,1]-=w[j]*k*d1; x[j,2]-=w[j]*k*d2
            for e in range(len(Bd)):
                i,j=Bd[e,0],Bd[e,1]; d0=x[j,0]-x[i,0]; d1=x[j,1]-x[i,1]; d2=x[j,2]-x[i,2]; d=(d0*d0+d1*d1+d2*d2)**.5+1e-9; s=w[i]+w[j]
                if s==0: continue
                k=kb[e]*(d-LB[e])/d/s; x[i,0]+=w[i]*k*d0; x[i,1]+=w[i]*k*d1; x[i,2]+=w[i]*k*d2; x[j,0]-=w[j]*k*d0; x[j,1]-=w[j]*k*d1; x[j,2]-=w[j]*k*d2
            for i in range(n):
                if hold[i]>0:
                    for c in range(3): x[i,c]+=hold[i]*(goal[i,c]-x[i,c])
                if w[i]==0: continue
                d=tri_(f,lo,h,x[i,0],x[i,1],x[i,2],o)
                if d<skin[i]:
                    g=skin[i]-d; x[i,0]+=g*o[1]; x[i,1]+=g*o[2]; x[i,2]+=g*o[3]
                    m0=x[i,0]-p[i,0]; m1=x[i,1]-p[i,1]; m2=x[i,2]-p[i,2]; q=m0*o[1]+m1*o[2]+m2*o[3]; m0-=q*o[1]; m1-=q*o[2]; m2-=q*o[3]; l=(m0*m0+m1*m1+m2*m2)**.5+1e-12; k=min(1.,mu*g/l); x[i,0]-=k*m0; x[i,1]-=k*m1; x[i,2]-=k*m2
            if rself>0 and (st*iters+it)%5==0: apart(x,w,rest,rself,2.6*rself,wself)
        for i in range(n):
            for c in range(3): v[i,c]=(x[i,c]-p[i,c])/dt
            l=(v[i,0]**2+v[i,1]**2+v[i,2]**2)**.5
            if l>1.5: v[i,0]*=1.5/l; v[i,1]*=1.5/l; v[i,2]*=1.5/l
    return x
def edges(F): return np.unique(np.sort(np.vstack([F[:,[0,1]],F[:,[1,2]],F[:,[2,0]]]),1),axis=0)
def opposite(F):
    e=np.sort(np.vstack([F[:,[0,1]],F[:,[1,2]],F[:,[2,0]]]),1); o=np.r_[F[:,2],F[:,0],F[:,1]]; key=e[:,0].astype(np.int64)*(F.max()+1)+e[:,1]; s=np.argsort(key,kind='stable'); k,o=key[s],o[s]; m=np.where(k[1:]==k[:-1])[0]; return np.c_[o[m],o[m+1]]
def border(F):
    """corners on the open edges, and those edges in order"""
    e=np.vstack([F[:,[0,1]],F[:,[1,2]],F[:,[2,0]]]); k=np.sort(e,1); u,i,c=np.unique(k,axis=0,return_inverse=True,return_counts=True); return e[c[i.reshape(-1)]==1]
def weights(b,P,names,k=16,s=.035,F=None):
    """how much each bone carries a point of the cloth, from the skin near it"""
    from scipy.spatial import cKDTree; ids=[b.ix[B_+n] for n in names]; W=b.W.copy(); W=W[:,ids]; W=W/np.maximum(W.sum(1,keepdims=True),1e-9); ok=b.W[:,ids].sum(1)>.5; d,i=cKDTree(b.V[ok]).query(P,k=k); g=np.exp(-.5*((d-d[:,:1])/s)**2)+1e-9; w=(W[ok][i]*g[...,None]).sum(1); w/=w.sum(1,keepdims=True)
    if F is not None:
        E=edges(F)
        for _ in range(12): m=w.copy(); c=np.ones(len(w)); np.add.at(m,E[:,0],w[E[:,1]]); np.add.at(m,E[:,1],w[E[:,0]]); np.add.at(c,E[:,0],1); np.add.at(c,E[:,1],1); w=m/c[:,None]
    full=np.zeros((len(P),len(b.bones))); full[:,ids]=w; return full
B_='Bip01 '
def wear(P,F,x0,field,scale,hold,skin=.004,ks=.95,kc=.55,kb=.10,mu=.35,grav=9.8,press=0.,steps=2400,iters=1,dt=1/900,damp=.996,self_=.010,wself=.5,seed=0,rest_bend=1.):
    """P: the cloth as cut; x0: where it starts; field: (grid, distances) of what it is worn over; scale: (n) per edge direction, see fold()"""
    g,f=field; E=edges(F); rng=np.random.default_rng(seed); E=E[rng.permutation(len(E))]; d=P[E[:,1]]-P[E[:,0]]; L=np.linalg.norm(d,axis=1); L0=L*scale((P[E[:,0]]+P[E[:,1]])/2,d/L[:,None]); Bd=opposite(F); Bd=Bd[rng.permutation(len(Bd))]; LB=np.linalg.norm(P[Bd[:,0]]-P[Bd[:,1]],axis=1)*rest_bend; k=np.broadcast_to(np.asarray(kb,float),len(P)); K=(k[Bd[:,0]]+k[Bd[:,1]])/2
    w=np.ones(len(P)); w[hold>=1]=0; x=x0.copy(); x[hold<1]+=rng.normal(0,.0006,(int((hold<1).sum()),3))
    return run(x,w,F.astype(np.int64),E.astype(np.int64),L0,ks,kc,Bd.astype(np.int64),LB,K,f.astype(np.float32),g.lo,g.h,np.broadcast_to(np.asarray(skin,float),len(P)).copy(),mu,grav,press,x0,np.where(hold>=1,0.,hold),P,steps,iters,dt,damp,self_,wself)

def loops(F):
    """the open edges, corner after corner"""
    e=border(F); nx=dict(zip(e[:,0].tolist(),e[:,1].tolist())); left=set(nx); out=[]
    while left:
        a=left.pop(); l=[a]; b=nx[a]
        while b!=a and b in left: left.discard(b); l.append(b); b=nx[b]
        if len(l)>7: out.append(np.array(l))
    return out
def evenrims(P,F,n=8):
    """the open edges as clean lines"""
    P=P.copy()
    for l in loops(F):
        for _ in range(n): q=P[l]; P[l]=q+.5*((np.roll(q,1,0)+np.roll(q,-1,0))/2-q)
    return P
def inward(P,F):
    """at each corner of the open edges, the way the cloth goes in, told by the coarse cloth"""
    E=edges(F); d=np.zeros_like(P); c=np.zeros(len(P)); isb=np.zeros(len(P),bool); ll=loops(F); far=P.copy()
    for l in ll: isb[l]=True
    # two rings away: steadier than the next corner
    for _ in range(3): m=far.copy(); n=np.ones(len(P)); np.add.at(m,E[:,0],far[E[:,1]]); np.add.at(m,E[:,1],far[E[:,0]]); np.add.at(n,E[:,0],1); np.add.at(n,E[:,1],1); far=m/n[:,None]
    d=far-P
    for l in ll:
        t=np.roll(P[l],-1,0)-np.roll(P[l],1,0); t/=np.maximum(np.linalg.norm(t,axis=1),1e-9)[:,None]; q=d[l]; q=q-(q*t).sum(1,keepdims=True)*t
        for _ in range(10): q=(np.roll(q,1,0)+q*2+np.roll(q,-1,0))/4
        d[l]=q/np.maximum(np.linalg.norm(q,axis=1),1e-9)[:,None]
    d[~isb]=0
    for _ in range(2): m=d.copy(); np.add.at(m,E[:,0],d[E[:,1]]); np.add.at(m,E[:,1],d[E[:,0]]); m/=np.maximum(np.linalg.norm(m,axis=1),1e-9)[:,None]; d=np.where(isb[:,None],d,m)
    return d
def rims(P,F,N,D,deep=.024,thick=.004):
    """the openings turned inward: one sees the thickness of the cloth, then its lining. D: inward(). Returns P,F and for each new corner the one it comes from"""
    Ps=[P]; Fs=[F]; src=[np.arange(len(P))]; at=len(P)
    for l in loops(F):
        d=D[l]/np.maximum(np.linalg.norm(D[l],axis=1),1e-9)[:,None]; nn=N[l]-(N[l]*d).sum(1,keepdims=True)*d
        for _ in range(8): nn=(np.roll(nn,1,0)+nn*2+np.roll(nn,-1,0))/4
        nn/=np.maximum(np.linalg.norm(nn,axis=1),1e-9)[:,None]; prev=l; n=len(l)
        for r in (P[l]-nn*thick*.6-d*thick*.4,P[l]-nn*thick*1.3+d*thick,P[l]-nn*thick*1.5+d*deep):
            i=np.arange(at,at+n); Ps.append(r); src.append(l); at+=n; j=np.roll(np.arange(n),-1); Fs.append(np.vstack([np.c_[prev[j],prev,i],np.c_[prev[j],i,i[j]]])); prev=i
    return np.vstack(Ps),np.vstack(Fs),np.concatenate(src)
