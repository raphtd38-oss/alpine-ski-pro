"""solid.py : hard objects of the start house, built straight away as light meshes. Every edge is rounded: a sharp one never catches the light.
Each function answers dict(P places, F faces, R the same places in the object's own axes, which the paint reads)."""
import numpy as np
unit=lambda a: a/np.maximum(np.linalg.norm(a,axis=-1,keepdims=True),1e-12)
def solid(P,F): P=np.asarray(P,float); return dict(P=P,F=np.asarray(F,int).reshape(-1,3),R=P.copy())
def put(m,at=(0,0,0),yaw=0.,M=None):
    """the object in its place: turned about the vertical (degrees), or by the matrix M (columns: its x, y and z)"""
    if M is None: c,s=np.cos(np.radians(yaw)),np.sin(np.radians(yaw)); M=np.array([[c,0,s],[0,1,0],[-s,0,c]])
    M=np.asarray(M,float); return dict(m,P=m['P']@M.T+np.asarray(at,float),M=M@m.get('M',np.eye(3)))
def shift(m,by): by=np.asarray(by,float); return dict(m,P=m['P']+by,R=m['R']+by)
def join(*L):
    """several shapes that make one object"""
    n=np.cumsum([0]+[len(m['P']) for m in L]); return dict(P=np.vstack([m['P'] for m in L]),F=np.vstack([m['F']+k for m,k in zip(L,n)]),R=np.vstack([m['R'] for m in L]))
def box(w,h,d,r=.003,c=(0,0,0)):
    """a block with chamfered edges"""
    e=np.array([w,h,d])/2; r=min(r,e.min()*.98); S=np.array([(x,y,z) for x in (-1,1) for y in (-1,1) for z in (-1,1)],float); P=[]; ix={}
    for i,s in enumerate(S):
        for a in range(3): q=s*(e-r); q[a]=s[a]*e[a]; ix[i,a]=len(P); P.append(q)
    F=[]; at={tuple(s):i for i,s in enumerate(S)}
    for a in range(3):
        b,c_=(a+1)%3,(a+2)%3
        for s in (-1,1):
            v=[]
            for p,q in ((-1,-1),(1,-1),(1,1),(-1,1)): t=np.zeros(3); t[a],t[b],t[c_]=s,p,q; v.append(ix[at[tuple(t)],a])
            v=v if s>0 else v[::-1]; F+=[(v[0],v[1],v[2]),(v[0],v[2],v[3])]
        # the four edges along a
        for p in (-1,1):
            for q in (-1,1):
                t0=np.zeros(3); t0[b],t0[c_]=p,q; t0[a]=-1; t1=t0.copy(); t1[a]=1; i,j=at[tuple(t0)],at[tuple(t1)]; v=[ix[i,b],ix[j,b],ix[j,c_],ix[i,c_]]; v=v if p*q<0 else v[::-1]; F+=[(v[0],v[1],v[2]),(v[0],v[2],v[3])]
    for i,s in enumerate(S): v=[ix[i,0],ix[i,1],ix[i,2]]; F.append(tuple(v if s.prod()>0 else v[::-1]))
    return shift(solid(P,F),c)
def ends(P,F,rings,n,first,last):
    """round caps"""
    for k,way in ((0,1),(rings-1,-1)):
        if (first if k==0 else last) is None: continue
        c=len(P); P.append(first if k==0 else last); r=[k*n+i for i in range(n)]; F+=[(c,r[(i+1)%n],r[i]) if way>0 else (c,r[i],r[(i+1)%n]) for i in range(n)]
def lathe(prof,n=24,c=(0,0,0)):
    """turned about its own vertical. prof: (radius, height) from the bottom to the top"""
    P=[]; F=[]; t=np.arange(n)/n*2*np.pi
    for r,y in prof: P+=[(max(r,1e-5)*np.cos(a),y,-max(r,1e-5)*np.sin(a)) for a in t]
    for k in range(len(prof)-1):
        for i in range(n): a,b,c_,d=k*n+i,k*n+(i+1)%n,(k+1)*n+(i+1)%n,(k+1)*n+i; F+=[(a,b,c_),(a,c_,d)]
    ends(P,F,len(prof),n,(0,prof[0][1],0),(0,prof[-1][1],0)); return shift(solid(P,F),c)
def turned(m,_):
    """faces that look outward"""
    P,F=m['P'],m['F']; v=(np.cross(P[F[:,1]]-P[F[:,0]],P[F[:,2]]-P[F[:,0]])*P[F[:,0]]).sum(); return F if v>0 else F[:,::-1]
def fillet(path,r,steps=5):
    """the corners of a path bent to a radius"""
    p=[np.asarray(q,float) for q in path]; out=[p[0]]
    for a,b,c in zip(p[:-2],p[1:-1],p[2:]):
        u,v=unit(a-b),unit(c-b); t=min(r,np.linalg.norm(a-b)*.49,np.linalg.norm(c-b)*.49); s,e=b+u*t,b+v*t; out+=[(1-k)**2*s+2*k*(1-k)*b+k*k*e for k in np.linspace(0,1,steps)]
    return np.array(out+[p[-1]])
def tube(path,r,n=10,bend=0.,cap='chamfer'):
    """a bar or a cable along a path. r: one radius, or one at each point. R: around it (m), along it (m), distance from its axis"""
    p=fillet(path,bend) if bend else np.asarray(path,float); r=np.broadcast_to(np.asarray(r,float),(len(p),)).copy()
    if cap=='chamfer':
        for end in (0,-1): u=unit(p[1]-p[0]) if end==0 else unit(p[-2]-p[-1]); k=min(r[end]*.3,np.linalg.norm(p[1]-p[0])*.4); q=p[end]+u*k; (p,r)=(np.vstack([p[:1],q,p[1:]]),np.r_[r[0]*.72,r[0],r[1:]]) if end==0 else (np.vstack([p[:-1],q,p[-1:]]),np.r_[r[:-1],r[-1],r[-1]*.72])
    elif cap=='round':
        for end in (0,-1):
            u=unit(p[1]-p[0]) if end==0 else unit(p[-2]-p[-1]); R0=r[end]; a=np.radians([8,38,65]); q=[p[end]+u*(R0*(1-np.cos(x))) for x in a]; s=[R0*np.sin(x) for x in a]; k=p[end]+u*R0
            (p,r)=(np.vstack([q,[k],p[1:]]),np.r_[s,R0,r[1:]]) if end==0 else (np.vstack([p[:-1],[k],q[::-1]]),np.r_[r[:-1],R0,s[::-1]])
    T=np.gradient(p,axis=0); T=unit(T); x=np.cross(T[0],[0,1.,0]); x=x if np.linalg.norm(x)>.2 else np.cross(T[0],[1.,0,0]); x=unit(x); t=np.arange(n)/n*2*np.pi; P=[]; R=[]; s=np.r_[0,np.cumsum(np.linalg.norm(np.diff(p,axis=0),axis=1))]
    for k in range(len(p)): x=unit(x-T[k]*(x@T[k])); y=np.cross(T[k],x); P+=list(p[k]+(np.outer(np.cos(t),x)+np.outer(np.sin(t),y))*r[k]); R+=[(np.cos(a)*r[k],s[k],np.sin(a)*r[k]) for a in t]
    F=[]
    for k in range(len(p)-1):
        for i in range(n): a,b,c,d=k*n+i,k*n+(i+1)%n,(k+1)*n+(i+1)%n,(k+1)*n+i; F+=[(a,b,c),(a,c,d)]
    ends(P,F,len(p),n,p[0] if cap else None,p[-1] if cap else None)
    if cap: R+=[(0,s[0],0),(0,s[-1],0)]
    m=dict(P=np.array(P),F=np.array(F),R=np.array(R)); k=(p[len(p)//2]+p[len(p)//2-1])/2; f=m['F'][(len(p)//2-1)*2*n]; a,b,c=m['P'][f]; m['F']=m['F'] if np.cross(b-a,c-a)@((a+b+c)/3-k)>0 else m['F'][:,::-1]; return m
def plate(outline,h,r=.002,c=(0,0,0)):
    """a flat piece cut out along a convex outline (x, z), h thick"""
    o=np.asarray(outline,float); area=(o[:,0]*np.roll(o[:,1],-1)-o[:,1]*np.roll(o[:,0],-1)).sum(); o=o if area>0 else o[::-1]; n=len(o); d=unit(np.roll(o,-1,0)-np.roll(o,1,0)); inn=np.stack([-d[:,1],d[:,0]],1); P=[]; F=[]
    for y,k in ((-h/2,1),(-h/2+r,0),(h/2-r,0),(h/2,1)): q=o+inn*r*k; P+=[(a,y,b) for a,b in q]
    for k in range(3):
        for i in range(n): a,b,c_,d_=k*n+i,k*n+(i+1)%n,(k+1)*n+(i+1)%n,(k+1)*n+i; F+=[(a,c_,b),(a,d_,c_)]
    F+=[(0,i,i+1) for i in range(1,n-1)]; e=3*n; F+=[(e,e+i+1,e+i) for i in range(1,n-1)]; m=solid(P,F); m['F']=turned(m,0); return shift(m,c)
def rounded(w,d,r,n=4):
    """the outline of a rectangle with round corners"""
    a=np.linspace(0,np.pi/2,n+1); q=[]
    for k,(sx,sz) in enumerate(((1,1),(-1,1),(-1,-1),(1,-1))): q+=[(sx*(w/2-r)+r*np.cos(k*np.pi/2+t),sz*(d/2-r)+r*np.sin(k*np.pi/2+t)) for t in a]
    return np.array(q)
def sheet(P):
    """a thin bent leaf seen from both sides: P (n, m, 3)"""
    P=np.asarray(P,float); n,m=P.shape[:2]; i=np.arange(n*m).reshape(n,m); q=np.stack([i[:-1,:-1],i[1:,:-1],i[1:,1:],i[:-1,1:]],-1).reshape(-1,4); F=np.vstack([q[:,[0,1,2]],q[:,[0,2,3]]]); u,v=np.meshgrid(np.linspace(0,1,n),np.linspace(0,1,m),indexing='ij'); return dict(P=P.reshape(-1,3),F=F,R=np.stack([u.ravel(),v.ravel(),np.zeros(n*m)],1))
def shade(P,F,crease=50.,weld=2e-5):
    """corners split where the surface breaks, with normals that lean on the large faces: P index, faces, normals"""
    _,j=np.unique(np.round(P/weld).astype(np.int64),axis=0,return_inverse=True); j=j.reshape(-1); c=np.cross(P[F[:,1]]-P[F[:,0]],P[F[:,2]]-P[F[:,0]]); n=unit(c); G=j[F]; from collections import defaultdict; by=defaultdict(list)
    for f,g in enumerate(G):
        for v in set(g): by[v].append(f)
    k=np.cos(np.radians(crease)); N=np.zeros((len(F),3,3))
    for v,fs in by.items():
        fs=np.array(fs); near=(n[fs]@n[fs].T)>k; s=near@c[fs]
        for a,f in enumerate(fs):
            for q in np.flatnonzero(G[f]==v): N[f,q]=s[a]
    N=unit(N); key=np.c_[F.reshape(-1),np.round(N.reshape(-1,3)*2000).astype(int)]; _,first,inv=np.unique(key,axis=0,return_index=True,return_inverse=True); return F.reshape(-1)[first],inv.reshape(-1,3),N.reshape(-1,3)[first]
def closed(m):
    """checks that the faces look outward and that nothing gapes: volume (m3), edges that do not meet their opposite"""
    P,F=m['P'],m['F']; _,j=np.unique(np.round(P/2e-5).astype(np.int64),axis=0,return_inverse=True); F2=j.reshape(-1)[F]; e=np.vstack([F2[:,[0,1]],F2[:,[1,2]],F2[:,[2,0]]]); k=e[:,0]*(j.max()+1)+e[:,1]; o=e[:,1]*(j.max()+1)+e[:,0]; c=2+(np.sort(k)!=np.sort(o)).astype(int); return np.einsum('ij,ij->i',P[F[:,0]],np.cross(P[F[:,1]],P[F[:,2]])).sum()/6,int((c!=2).sum())
if __name__=='__main__':
    for n,m in dict(box=box(.1,.2,.3,.01),lathe=lathe([(.03,0),(.04,.01),(.04,.2),(.02,.22)],12),tube=tube([(0,0,0),(0,.3,0),(.2,.3,.1)],.01,8,.05),round=tube([(0,0,0),(0,.3,0)],.02,10,0,'round'),plate=plate(rounded(.2,.1,.02),.01)).items(): v,o=closed(m); i,F,N=shade(m['P'],m['F']); print(n,'litres',round(v*1000,4),'open edges',o,'faces',len(F),'corners',len(i))
