"""shapes.py : what the finish area is built of, beside the shapes of scripts/start/solid.py: boards, rolled sections, lattice girders, and hanging sheets."""
import os,sys; sys.path[:0]=[os.path.join(os.path.dirname(os.path.abspath(__file__)),d) for d in ('../start','../people')]
import numpy as np; from solid import *
def slab(w,h,d,c=(0,0,0),but=()):
    """a board with sharp edges, twelve triangles. but: faces that no one sees, as (axis, side)"""
    P=[]; F=[]
    for a in range(3):
        for s in (-1,1):
            if (a,s) in but: continue
            b,e=(a+1)%3,(a+2)%3; q=np.zeros((4,3)); q[:,a]=s; q[:,b]=[-1,1,1,-1]; q[:,e]=[-1,-1,1,1]; q=q if s>0 else q[::-1]; n=len(P); P+=list(q*np.array([w,h,d])/2); F+=[(n,n+1,n+2),(n,n+2,n+3)]
    return shift(solid(P,F),c)
def strip(profile,length,closed=False,caps=False):
    """a section (y, z) drawn out along x, from the middle. An open one goes from the bottom of its front up and back: that side is seen"""
    q=np.asarray(profile,float); n=len(q); P=[(x,y,z) for x in (-length/2,length/2) for y,z in q]; F=[]
    for i in range(n if closed else n-1): j=(i+1)%n; F+=[(i,n+j,j),(i,n+i,n+j)]
    if caps: F+=[(0,i+1,i) for i in range(1,n-1)]+[(n,n+i,n+i+1) for i in range(1,n-1)]
    m=solid(P,F); m['F']=turned(m,0) if closed else m['F']; return m
def bar(a,b,r,n=6):
    """a tube without its ends, for girders and railings"""
    m=tube([a,b],r,n,0.,None); return m
def girder(length=1.,wide=.47,chord=.0255,lace=.0125,sides=(6,4)):
    """a metre of square lattice girder along x, from its middle: four chords and a zigzag on each face"""
    h=wide/2; L=length/2; c=[np.array(v)*h for v in ((-1,-1),(1,-1),(1,1),(-1,1))]; p=lambda k,x: (x,*c[k%4]); out=[bar(p(k,-L),p(k,L),chord,sides[0]) for k in range(4)]
    for k in range(4):
        a,b=(k,k+1) if k%2==0 else (k+1,k); out+=[bar(p(a,-L+.02),p(b,-.02),lace,sides[1]),bar(p(b,.02),p(a,L-.02),lace,sides[1])]
    return join(*out)
def grid(n,m): i=np.arange(n*m).reshape(n,m); q=np.stack([i[:-1,:-1],i[1:,:-1],i[1:,1:],i[:-1,1:]],-1); odd=(np.add.outer(np.arange(n-1),np.arange(m-1))%2==1)[...,None]; return np.where(odd[...,None],np.stack([q[...,[0,1,2]],q[...,[0,2,3]]],-2),np.stack([q[...,[0,1,3]],q[...,[1,2,3]]],-2)).reshape(-1,3)
def hung(P,R,low,coat,dens=1.,reach=.05,keep=None,**k):
    """a sheet of cloth told by a fine grid of places P (n, m, 3) and of where they were before it was hung R (n, m, 3), drawn with a coarse one.
    low: for each axis how many cells, or the lines to keep (shares of the length, 0 to 1). keep(x, y): the cells that are there"""
    n,m=P.shape[:2]; pick=[np.unique(np.round((np.linspace(0,1,c+1) if np.isscalar(c) else np.asarray(c,float))*(s-1)).astype(int)) for s,c in zip((n,m),low)]; j=np.ix_(*pick); F=grid(n,m); f=grid(*map(len,pick)); d=[np.gradient(P,axis=a) for a in (0,1)]; N=np.cross(d[0],d[1]); N/=np.maximum(np.linalg.norm(N,axis=-1,keepdims=True),1e-12)
    from scipy import ndimage as nd; soft=np.stack([nd.gaussian_filter(N[...,a],[s/len(c)*.5 for s,c in zip((n,m),pick)],mode='nearest') for a in range(3)],-1); soft/=np.linalg.norm(soft,axis=-1,keepdims=True); q=[P[j].reshape(-1,3),soft[j].reshape(-1,3),R[j].reshape(-1,3)]
    if keep is not None:
        # the two triangles of a cell stay or go together
        c=q[2][f].reshape(-1,6,3); c=(c.max(1)+c.min(1))/2; on=np.repeat(keep(c[:,0],c[:,1]),2); u,i=np.unique(f[on],return_inverse=True); q=[a[u] for a in q]; f=i.reshape(-1,3)
    return dict(kind='hung',P=P.reshape(-1,3),F=F,N=N.reshape(-1,3),coat=coat,dens=dens,reach=reach,low=dict(P=q[0],F=f,N=q[1],R=q[2]),**k)
