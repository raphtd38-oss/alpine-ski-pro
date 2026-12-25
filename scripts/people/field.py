"""field.py : shapes as grids of distances (metres), and their skins as even meshes, the kind a cloth can be cut from."""
import numpy as np, open3d as o3d
from scipy import ndimage as nd
class Grid:
    def __init__(s,lo,hi,h): s.lo=np.array(lo,float); s.h=h; s.n=np.ceil((np.array(hi,float)-s.lo)/h).astype(int)+1; s.x,s.y,s.z=np.meshgrid(*[(s.lo[k]+h*np.arange(s.n[k])).astype(np.float32) for k in range(3)],indexing='ij',sparse=True)
    def points(s): return np.stack(np.broadcast_arrays(s.x,s.y,s.z),-1).astype(np.float32)
    def at(s,f,p,order=1): return nd.map_coordinates(f,((np.asarray(p)-s.lo)/s.h).T,order=order,mode='nearest')
    def grad(s,f,p):
        e=s.h*.75; g=np.stack([s.at(f,p+np.eye(3)[k]*e)-s.at(f,p-np.eye(3)[k]*e) for k in range(3)],1); return g/np.maximum(np.linalg.norm(g,axis=1,keepdims=True),1e-9)
def scene(V,F): s=o3d.t.geometry.RaycastingScene(); s.add_triangles(o3d.core.Tensor(np.asarray(V,np.float32)),o3d.core.Tensor(np.asarray(F,np.uint32))); return s
def solid(g,V,F,thick=None):
    """distance to a surface, negative inside, even when the surface has small holes"""
    d=scene(V,F).compute_distance(o3d.core.Tensor(g.points())).numpy(); wall=d<(thick or g.h*.87); lab,_=nd.label(~wall); out=lab==lab[0,0,0]
    inner=~out; inner&=~wall|nd.binary_erosion(inner,iterations=1); return np.where(inner,-d,d).astype(np.float32)
def edt(mask,h,sy=1.):
    """distance to a mask, heights counted sy times"""
    sp=(h,h*sy,h); return (nd.distance_transform_edt(~mask,sampling=sp)-nd.distance_transform_edt(mask,sampling=sp)).astype(np.float32)
def closing(f,h,R,sy=1.):
    """the shape as a cloth would bridge it: hollows narrower than 2R filled"""
    pad=int(np.ceil(R/h/min(sy,1)))+2; q=np.pad(f,pad,constant_values=1.); a=edt(q<0,h,sy)-R; b=edt(a<0,h,sy)+R; return b[pad:-pad,pad:-pad,pad:-pad]
def smooth(f,h,s): return nd.gaussian_filter(f,s/h)
def union(a,b,k): t=np.clip(.5+.5*(b-a)/k,0,1); return b*(1-t)+a*t-k*t*(1-t)
def cut(a,b): return np.maximum(a,b)
def seg(g,a,b,ra,rb):
    """rounded cone from a to b"""
    a,b=np.array(a,float),np.array(b,float); u=b-a; L=u@u; t=np.clip(((g.x-a[0])*u[0]+(g.y-a[1])*u[1]+(g.z-a[2])*u[2])/L,0,1); return np.sqrt((g.x-a[0]-t*u[0])**2+(g.y-a[1]-t*u[1])**2+(g.z-a[2]-t*u[2])**2)-(ra+(rb-ra)*t)
def ball(g,c,r):
    r=np.broadcast_to(np.array(r,float),3); q=np.sqrt(((g.x-c[0])/r[0])**2+((g.y-c[1])/r[1])**2+((g.z-c[2])/r[2])**2); return (q-1)*r.min()
def box(g,c,b,r=0.,R=None):
    p=np.stack(np.broadcast_arrays(g.x-c[0],g.y-c[1],g.z-c[2]),-1); p=p@R if R is not None else p; q=np.abs(p)-(np.array(b)-r); return np.linalg.norm(np.maximum(q,0),axis=-1)+np.minimum(q.max(-1),0)-r
def nets(g,f,relax=6):
    """even quads on the zero level of f (surface nets), turned outward; relax: rounds of evening out"""
    n=np.array(f.shape); s=f<0; c=s[:-1,:-1,:-1].astype(np.int8)
    for a in range(8): c=c if a==0 else c+s[a&1:n[0]-1+(a&1),a>>1&1:n[1]-1+(a>>1&1),a>>2&1:n[2]-1+(a>>2&1)]
    cell=(c>0)&(c<8); idx=-np.ones(cell.shape,int); I=np.argwhere(cell); idx[cell]=np.arange(len(I)); P=np.zeros((len(I),3)); w=np.zeros(len(I))
    for ax in range(3):
        o=[k for k in range(3) if k!=ax]
        for u in (0,1):
            for v in (0,1):
                a=I.copy(); a[:,o[0]]+=u; a[:,o[1]]+=v; b=a.copy(); b[:,ax]+=1; fa,fb=f[tuple(a.T)],f[tuple(b.T)]; m=(fa<0)!=(fb<0); t=np.where(m,fa/np.where(m,fa-fb,1),0); q=a-I+0.; q[:,ax]+=t; P[m]+=q[m]; w+=m
    P=(P/w[:,None]+I)*g.h+g.lo; Q=[]
    for ax in range(3):
        o=[(ax+1)%3,(ax+2)%3]; sl=[slice(1,-1)]*3; sl[ax]=slice(0,-1); sh=[slice(1,-1)]*3; sh[ax]=slice(1,None); a,b=s[tuple(sl)],s[tuple(sh)]; E=np.argwhere(a!=b); up=a[tuple(E.T)]; e=E.copy(); e[:,o[0]]+=1; e[:,o[1]]+=1
        def at(du,dv): q=e.copy(); q[:,o[0]]-=du; q[:,o[1]]-=dv; return idx[tuple(q.T)]
        q=np.stack([at(1,1),at(0,1),at(0,0),at(1,0)],1); q[~up]=q[~up][:,::-1]; Q.append(q)
    Q=np.vstack(Q); Q=Q[(Q>=0).all(1)]
    for _ in range(relax):
        m=np.zeros_like(P); k=np.zeros(len(P))
        for a,b in ((0,1),(1,2),(2,3),(3,0)): np.add.at(m,Q[:,a],P[Q[:,b]]); np.add.at(m,Q[:,b],P[Q[:,a]]); np.add.at(k,Q[:,a],1); np.add.at(k,Q[:,b],1)
        P=P+.5*(m/np.maximum(k,1)[:,None]-P); G=g.grad(f,P); P=P-np.clip(g.at(f,P),-g.h,g.h)[:,None]*G*.9
    return P,Q
def tri(Q): return np.vstack([Q[:,[0,1,2]],Q[:,[0,2,3]]])
def clip(P,F,keep):
    """the faces whose corners all are in keep, renumbered"""
    F=F[keep[F].all(1)]; u,i=np.unique(F,return_inverse=True); return u,i.reshape(F.shape)
def normals(v,f):
    N=np.zeros_like(v); c=np.cross(v[f[:,1]]-v[f[:,0]],v[f[:,2]]-v[f[:,0]]); [np.add.at(N,f[:,q],c) for q in range(3)]; return N/np.maximum(np.linalg.norm(N,axis=1),1e-12)[:,None]
def largest(F,n):
    import scipy.sparse as sp, scipy.sparse.csgraph as cs; E=np.vstack([F[:,[0,1]],F[:,[1,2]]]); _,l=cs.connected_components(sp.coo_matrix((np.ones(len(E)),(E[:,0],E[:,1])),(n,n)),False); return l==np.bincount(l[F[:,0]]).argmax()
