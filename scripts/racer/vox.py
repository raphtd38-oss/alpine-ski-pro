"""Solid modelling on a grid of distances (cm): the hard gear of the racer is drawn as unions, cuts and offsets, then meshed."""
import numpy as np, open3d as o3d
from scipy import ndimage as nd
from skimage.measure import marching_cubes
class Grid:
    def __init__(s,lo,hi,h):
        s.lo=np.array(lo,float); s.h=h; s.n=np.ceil((np.array(hi,float)-s.lo)/h).astype(int)+1
        s.x,s.y,s.z=np.meshgrid(*[(s.lo[k]+h*np.arange(s.n[k])).astype(np.float32) for k in range(3)],indexing='ij',sparse=True)
    def points(s,step=1):
        a=[(s.lo[k]+s.h*np.arange(0,s.n[k]+step,step)).astype(np.float32) for k in range(3)]; g=np.stack(np.meshgrid(*a,indexing='ij'),-1); return g
    def full(s,v): return np.full(s.n,v,np.float32)
    def at(s,field,p): return nd.map_coordinates(field,((np.asarray(p)-s.lo)/s.h).T,order=1,mode='nearest')
def scene(V,F):
    s=o3d.t.geometry.RaycastingScene(); s.add_triangles(o3d.core.Tensor(np.asarray(V,np.float32)),o3d.core.Tensor(np.asarray(F,np.uint32))); return s
def mesh_sdf(g,V,F,step=3,fill=True):
    """signed distance to a closed-enough mesh, sampled coarsely and interpolated"""
    q=g.points(step); s=scene(V,F); d=(s.compute_signed_distance if fill else s.compute_distance)(o3d.core.Tensor(q.reshape(-1,3))).numpy().reshape(q.shape[:3])
    c=[np.arange(g.n[k],dtype=np.float32)/step for k in range(3)]
    # separable linear interpolation
    for k in range(3):
        i=np.minimum(c[k].astype(int),d.shape[k]-2); t=(c[k]-i).reshape([-1 if a==k else 1 for a in range(3)]); d=np.take(d,i,k)*(1-t)+np.take(d,i+1,k)*t
    return d.astype(np.float32)
def dist(g,f):
    """true signed distance (cm) from the sign of an implicit function, sub-voxel by its local slope"""
    m=f<0; d=np.where(m,-(nd.distance_transform_edt(m)-.5),nd.distance_transform_edt(~m)-.5).astype(np.float32)*g.h
    gx,gy,gz=np.gradient(f); s=np.sqrt(gx*gx+gy*gy+gz*gz)/g.h; near=np.abs(d)<1.6*g.h; d[near]=np.clip(f[near]/np.maximum(s[near],1e-6),-2*g.h,2*g.h); return d
def smin(a,b,k): h=np.clip(.5+.5*(b-a)/k,0,1); return b*(1-h)+a*h-k*h*(1-h)
def smax(a,b,k): return -smin(-a,-b,k)
def blur(g,f,r): return nd.gaussian_filter(f,r/g.h)
def capsule(g,a,b,ra,rb=None):
    a,b=np.array(a,float),np.array(b,float); rb=ra if rb is None else rb; ab=b-a; q=((g.x-a[0])*ab[0]+(g.y-a[1])*ab[1]+(g.z-a[2])*ab[2])/(ab@ab); t=np.clip(q,0,1)
    return (np.sqrt((g.x-a[0]-t*ab[0])**2+(g.y-a[1]-t*ab[1])**2+(g.z-a[2]-t*ab[2])**2)-(ra+(rb-ra)*t)).astype(np.float32)
def box(g,c,half,r=0,R=None):
    """rounded box, R: 3x3 whose columns are its axes"""
    p=[g.x-c[0],g.y-c[1],g.z-c[2]]
    if R is not None: p=[p[0]*R[0,k]+p[1]*R[1,k]+p[2]*R[2,k] for k in range(3)]
    q=[np.abs(p[k])-(half[k]-r) for k in range(3)]; out=np.sqrt(sum(np.maximum(v,0)**2 for v in q)); return (out+np.minimum(np.maximum(np.maximum(q[0],q[1]),q[2]),0)-r).astype(np.float32)
def surface(g,f,smooth=0):
    f=np.nan_to_num(f,nan=5.); v,t,_,_=marching_cubes(f,0,spacing=(g.h,)*3); v=v+g.lo; return v,t[:,::-1].astype(np.int64)
def reduce(V,F,n):
    m=o3d.geometry.TriangleMesh(o3d.utility.Vector3dVector(V),o3d.utility.Vector3iVector(F)); m=m.simplify_quadric_decimation(int(n)); m.remove_degenerate_triangles(); m.remove_duplicated_vertices(); m.remove_unreferenced_vertices(); return np.asarray(m.vertices),np.asarray(m.triangles)
def pieces(V,F,least=50):
    m=o3d.geometry.TriangleMesh(o3d.utility.Vector3dVector(V),o3d.utility.Vector3iVector(F)); c,k,_=m.cluster_connected_triangles(); c=np.asarray(c);k=np.asarray(k); keep=k[c]>=least; f=F[keep]; u,i=np.unique(f,return_inverse=True); return V[u],i.reshape(-1,3)
