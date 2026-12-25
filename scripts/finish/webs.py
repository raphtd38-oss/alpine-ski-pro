"""webs.py : coated fabric that is hung and pulled: banners laced on a frame, valances, the walls, the curtains and the roof of a tent.
Each function answers places on a fine grid P (n, m, 3) and R, where they were on the sheet before it was hung: x across, y up, metres, from its middle."""
import os,sys; sys.path[:0]=[os.path.join(os.path.dirname(os.path.abspath(__file__)),d) for d in ('../start','../people')]
import hashlib,pickle,numpy as np; from field import Grid; from cloth import wear,edges; from paint import noise; from shapes import grid
def sheet_(w,h,fine): n,m=[int(round(s/fine))+1 for s in (w,h)]; x,y=np.meshgrid(np.linspace(-w/2,w/2,n),np.linspace(-h/2,h/2,m),indexing='ij'); return np.stack([x,y,np.zeros_like(x)],-1)
def hang(w,h,held,slack=(.006,.003),fine=.03,rounds=8,steps=260,even=2,kb=.75,wind=0.,grav=9.8,seed=0,start=None):
    """a sheet in the plane z = 0 that settles under its weight. held(x, y): true where it is held; slack: how much longer than their room its threads are, across and down; wind: pressure on its back"""
    R=sheet_(w,h,fine); n,m=R.shape[:2]; P=R.reshape(-1,3); F=grid(n,m); at=np.array(held(P[:,0],P[:,1]),bool); X=P.copy(); rng=np.random.default_rng(seed)
    X[:,2]+=np.where(at,0,.004*noise(P+seed,.5,seed)); X=X if start is None else start(X,at)
    def threads(q,u): return 1+slack[0]*u[:,0]**2+slack[1]*u[:,1]**2
    g=Grid(X.min(0)-.8,X.max(0)+.8,.2); far=np.ones(g.n,np.float32); E=edges(F); near=np.maximum(np.bincount(E.ravel(),minlength=len(P)),1)[:,None]; hold=at.astype(float); X0=X.copy()
    for k in range(rounds):
        X=wear(P,F,X,(g,far),threads,hold,kb=kb,kc=.90,grav=grav,press=wind,steps=steps,self_=0,seed=seed+k); X[at]=X0[at]
        # so stiff a fabric makes no narrow fold
        for _ in range(even if k<rounds-1 else 1): U=X-P; q=np.zeros_like(U); np.add.at(q,E[:,0],U[E[:,1]]); np.add.at(q,E[:,1],U[E[:,0]]); X=np.where(at[:,None],X,P+.5*U+.5*q/near)
    return X.reshape(n,m,3),R
def once(name,make,**k):
    """simulated once: again only if its cut or this code changes"""
    f='web-%s-%s.pkl'%(name,hashlib.md5((repr(sorted(k.items()))+open(__file__).read()).encode()).hexdigest()[:10])
    if not os.path.exists(f): pickle.dump(make(**k),open(f,'wb'))
    return pickle.load(open(f,'rb'))
def eyelets(at,edge,step,fine):
    """near a hole of the hem: holes every `step` along an edge"""
    return np.abs(np.mod(at+step/2,step)-step/2)<fine*.51
def laced(w=5.5,h=1.75,step=.5,pull=.012,seed=0,wind=.35,slack=(.004,.006),sides=False,fine=.03):
    """a banner laced on tubes by elastic cord, above and below: each cord pulls as much as the hand that tied it"""
    on=lambda x,y: (np.abs(np.abs(y)-h/2)<fine*.51)&eyelets(x+w/2,0,step,fine)|(sides&(np.abs(np.abs(x)-w/2)<fine*.51)&eyelets(y+h/2,0,h/round(h/step),fine))
    def start(X,at):
        r=np.random.default_rng(seed); k=np.flatnonzero(at); s=np.sign(X[k,1])*(np.abs(np.abs(X[k,1])-h/2)<fine); X[k,1]+=s*r.uniform(-.2,1.,len(k))*pull; X[k,0]+=r.normal(0,pull*.5,len(k)); X[k,2]+=r.normal(0,pull*.6,len(k)); return X
    return hang(w,h,on,slack,fine,wind=wind,seed=seed,start=start)
def valance(w=5.44,h=.42,seed=0): return hang(w,h,lambda x,y: y>h/2-.004,(.034,0.),.02,rounds=7,steps=240,even=1,kb=.18,wind=.25,seed=seed)
def wall(w=2.6,h=2.42,seed=0): return hang(w,h,lambda x,y: (y>h/2-.004)|(np.abs(x)>w/2-.004)|((y<-h/2+.004)&eyelets(x+w/2,0,.52,.03)),(.007,.004),.03,wind=.5,seed=seed)
def roof(half=2.72,rise=2.60,ring=.17,n=(24,30),pull=1.05):
    """one side of the roof of a pagoda tent: coated fabric pulled from four straight edges up to a ring; each thread rests where its neighbours pull it. R: across, up along the cloth, share of the width (-1 to 1)"""
    from scipy.sparse import coo_matrix; from scipy.sparse.linalg import spsolve; nu,nv=n; N=4*nu; t=np.arange(N)/nu; k=t.astype(int)%4; f=t-t.astype(int); c=np.array([(-1,1),(1,1),(1,-1),(-1,-1)],float)*half
    low=c[k]*(1-f[:,None])+c[(k+1)%4]*f[:,None]; a=np.arctan2(low[:,1],low[:,0]); ix=lambda i,j: (i%N)+N*j; r,s,v=[],[],[]; B=np.zeros((N*(nv+1),3)); B[:N]=np.c_[low[:,0],np.zeros(N),low[:,1]]; B[N*nv:]=np.c_[np.cos(a)*ring,np.full(N,rise),np.sin(a)*ring]
    for j in range(nv+1):
        for i in range(N):
            o=ix(i,j)
            if j in (0,nv): r.append(o); s.append(o); v.append(1.); continue
            for q,w in ((ix(i+1,j),pull),(ix(i-1,j),pull),(ix(i,j+1),1.),(ix(i,j-1),1.)): r+=[o,o]; s+=[q,o]; v+=[-w,w]
    A=coo_matrix((v,(r,s))).tocsr(); X=np.stack([spsolve(A,B[:,q]) for q in range(3)],1).reshape(nv+1,N,3); X=np.concatenate([X,X[:,:1]],1); d0=np.gradient(X,axis=1); d1=np.gradient(X,axis=0); d0[:,0]=d0[:,-1]=(X[:,1]-X[:,-2])/2; M=np.cross(d0,d1); M/=np.linalg.norm(M,axis=-1,keepdims=True)
    P=X[:,:nu+1].transpose(1,0,2); M=M[:,:nu+1].transpose(1,0,2); across=np.concatenate([np.zeros((1,nv+1)),np.cumsum(np.linalg.norm(np.diff(P,axis=0),axis=-1),0)]); across-=across[-1:]/2; up=np.concatenate([np.zeros((nu+1,1)),np.cumsum(np.linalg.norm(np.diff(P,axis=1),axis=-1),1)],1)
    return P,np.stack([across,np.broadcast_to(up[nu//2],up.shape),across/np.maximum(across[-1:],1e-9)],-1),M
def bundle(h=2.36,tie=1.18,wide=(.085,.115,.060,.13),pleats=9,seed=0,n=(96,80)):
    """a curtain drawn aside, tied to its post. R: around, up"""
    a=np.linspace(0,2*np.pi,n[0]); y=np.linspace(0,h,n[1]); w=np.interp(y,[0,tie*.55,tie-.10,tie,tie+.12,h*.8,h],[wide[3],wide[3]*.92,wide[2]*1.35,wide[2],wide[2]*1.35,wide[1],wide[0]]); A,Y=np.meshgrid(a,y,indexing='ij'); W=np.broadcast_to(w,A.shape)
    rng=np.random.default_rng(seed); fold=sum(k*np.sin(q*A+f+.5*np.sin(Y*s)) for q,k,f,s in zip((pleats,pleats*2-1,5),(.55,.22,.25),rng.uniform(0,6.28,3),(1.7,2.3,1.1))); r=W*(1+.30*fold*np.clip(np.abs(Y-tie)/.12,.25,1)); lean=.05*np.sin(np.pi*np.clip((Y-tie)/(h-tie),0,1))
    return np.stack([r*np.cos(A)+lean,Y-h/2,r*np.sin(A)*.85],-1)[::-1],np.stack([(A-np.pi)*.12,Y-h/2,np.zeros_like(A)],-1)[::-1]
if __name__=='__main__':
    import time
    for name,f in (('laced',laced),('valance',valance),('wall',wall)): t=time.time(); X,R=f(); print(name,X.shape,'seconds',round(time.time()-t,1),'depth',np.round(np.percentile(X[...,2],[0,5,50,95,100]),3),'sag',round(float((X-R)[...,1].min()),3))
    P,R,M=roof(); print('roof',P.shape,'radius halfway',round(float(np.abs(P[12,np.argmin(np.abs(P[12,:,1]-1.3)),2])),2),'faces out',round(float(M[12,10] @ [0,1,0]),2),'length',round(float(R[12,-1,1]),2))
