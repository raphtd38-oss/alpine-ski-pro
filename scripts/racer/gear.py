"""Hard parts of the racer: light meshes, one shared sheet of textures, and what each texel sees on the dense model."""
import sys,time; sys.path.insert(0,'.'); import numpy as np, open3d as o3d, xatlas
from vox import scene,reduce; from folds import vn,dense; from rigdef import *; from scipy.spatial import cKDTree; from scipy.interpolate import CubicSpline
t0=time.time(); say=lambda *a: print(*a,round(time.time()-t0,1),flush=True); N=2048
fit=np.load('suit_fit.npz'); J0={str(n):v.astype(float) for n,v in zip(fit['names'],fit['J0'])}; PIV=fit['PIV']; su=np.load('folds.npz'); suitV,suitF=su['r0'].astype(float),su['F']
# where the parts sit on the standing body
def bootframe(s='L'):
    a,k=J0['foot'+s],J0['shin'+s]; up=(k-a)/np.linalg.norm(k-a); side=np.array([1.,0,0]); side-=(side@up)*up; side/=np.linalg.norm(side); fw=np.cross(side,up); c,si=np.cos(np.radians(15)),np.sin(np.radians(15)); return np.stack([side,up*c-fw*si,up*si+fw*c],1),a
MB,OB=bootframe(); fromboot=lambda v: (v-PIV)@MB.T+OB; pf=np.load('polefix.npz'); frompole=lambda v: v@pf['R'].T+pf['c']; same=lambda v: v
# poles: middle of the shaft in cm, tip last (src/render/racer/figure.ts)
BENT=np.array([[o*np.sin(np.radians(-73)),y,o*np.cos(np.radians(-73))] for y,o in ((-6.5,0),(-15,1.6),(-25,5.2),(-36,8.6),(-50,10.8),(-66,11.2),(-82,9.8),(-98,7.0),(-111,3.6),(-113.8,2.8))])
def tube(bent):
    k=np.r_[0,np.cumsum(np.linalg.norm(np.diff(BENT,axis=0),axis=1))]; cs=CubicSpline(k,BENT*([1,1,1] if bent else [0,1,0])); L=k[-1]
    prof=[(0,1.02),(3,.98),(12,.95),(30,.92),(50,.86),(70,.78),(85,.70),(L-9.2,.62),(L-9.0,.85),(L-8.6,1.0),(L-6.6,1.05),(L-6.2,2.75),(L-5.7,2.9),(L-5.5,2.55),(L-5.3,.85),(L-3.2,.72),(L-2.9,.5),(L-.8,.42),(L,.16)]
    m=np.unique(np.r_[np.linspace(0,L-9.2,26),[p[0] for p in prof]]); r=np.interp(m,[p[0] for p in prof],[p[1] for p in prof]); n=10; V=[];  T=cs(m,1); T/=np.linalg.norm(T,axis=1,keepdims=True); C=cs(m)
    for c,t,a in zip(C,T,r):
        x=np.array([1.,0,0]); x-=(x@t)*t; x/=np.linalg.norm(x); y=np.cross(t,x); ang=np.linspace(0,2*np.pi,n,endpoint=False); V.append(c+a*(np.cos(ang)[:,None]*x+np.sin(ang)[:,None]*y))
    V=np.vstack(V); F=[]; q=len(m)
    for i in range(q-1):
        for j in range(n): a,b,c_,d=i*n+j,i*n+(j+1)%n,(i+1)*n+j,(i+1)*n+(j+1)%n; F+=[(a,b,c_),(b,d,c_)]
    F+=[((q-1)*n,(q-1)*n+j,(q-1)*n+j+1) for j in range(1,n-1)]; F=np.array(F); 
    if (np.cross(V[F[0,1]]-V[F[0,0]],V[F[0,2]]-V[F[0,0]])@(V[F[0,0]]-C[0]))<0: F=F[:,::-1]
    return V,F
def outward(V,F): return F if (V[F[:,0]]*np.cross(V[F[:,1]],V[F[:,2]])).sum()>0 else F[:,::-1].copy()
def load(f): d=np.load(f); return dict(V=d['V'].astype(float),F=outward(d['V'].astype(float),d['F']),lab=d['lab'] if 'lab' in d.files else np.zeros(len(d['V']),np.uint8),extra={k:d[k] for k in d.files if d[k].ndim==1 and len(d[k])==len(d['V']) and k!='lab'})
face=np.load('face.npz')
PARTS=dict(helmet=(load('helmet_hi.npz'),6800,same),face=(dict(V=face['Vd'].astype(float),F=face['Fd'],lab=face['labd'],extra={}),None,same),glove=(load('glove_hi.npz'),5200,same),bootlow=(load('bootlow_hi.npz'),6200,fromboot),bootcuff=(load('bootcuff_hi.npz'),9000,fromboot),binding=(load("binding_hi.npz"),4100,fromboot),grip=(load('grip_hi.npz'),1100,frompole),guard=(load('guard_hi.npz'),1400,frompole),shin=(load('shin_hi.npz'),2600,same),chin=(load('chin_hi.npz'),900,same))
for n,b in (('shaftbent',True),('shaft',False)): V,F=tube(b); PARTS[n]=(dict(V=V,F=F,lab=np.zeros(len(V),np.uint8),extra={}),0,frompole)
lens=np.load('lens.npz')
# neighbours that hide or shade a part, in the standing place
place={n:p[2](p[0]['V']) for n,p in PARTS.items()}; short=suitV[:,1]>9.0; sf=suitF[short[suitF].all(1)]
def merged(ns,extra=()):
    vs,fs,o=[],[],0
    for v,f in [(place[n],PARTS[n][0]['F']) for n in ns]+list(extra): vs.append(v); fs.append(f+o); o+=len(v)
    return scene(np.vstack(vs),np.vstack(fs))
suit=(suitV,suitF); cut=(suitV,sf); hood=(lens['V'].astype(float),lens['F']); ski=None
NEAR=dict(helmet=merged(['helmet','face'],[hood,suit]),face=merged(['helmet','face'],[hood,suit]),glove=merged(['glove','grip'],[suit]),bootlow=merged(['bootlow','bootcuff','binding'],[cut]),bootcuff=merged(['bootlow','bootcuff','binding'],[cut]),binding=merged(['binding'],[]),grip=merged(['grip','glove'],[]),guard=merged(['guard','glove','grip'],[]),shin=merged(['shin'],[suit]),chin=merged(['chin','helmet','face'],[hood]),shaft=merged(['shaft']),shaftbent=merged(['shaftbent']))
rng=np.random.default_rng(3); DIR=rng.normal(size=(96,3)); DIR/=np.linalg.norm(DIR,axis=1,keepdims=True)
def seen(part,V,F,far=60):
    """faces of the light mesh from which the outside can be seen"""
    p=PARTS[part][2](V); n=vn(p,F); c=np.stack([p[F].mean(1)]+[p[F[:,k]]*.8+p[F].mean(1)*.2 for k in range(3)],1); fn=np.cross(p[F[:,1]]-p[F[:,0]],p[F[:,2]]-p[F[:,0]]); fn/=np.maximum(np.linalg.norm(fn,axis=1,keepdims=True),1e-9); out=np.zeros(len(F),int)
    for d in DIR[:64]:
        D=fn+d*.98; D/=np.linalg.norm(D,axis=1,keepdims=True)
        for k in range(4): h=NEAR[part].cast_rays(o3d.core.Tensor(np.hstack([c[:,k]+fn*.18,D]).astype(np.float32)))['t_hit'].numpy(); out+=h>far
    return out
LOW={}
for n,(d,target,_) in PARTS.items():
    if n=='face': v,f=face['V'].astype(float),face['F']
    elif target==0: v,f=d['V'],d['F']
    elif n=='binding': k=np.load('binding_low.npz'); v,f=k['V'].astype(float),k['F']
    else:
        v,f=reduce(d['V'],d['F'],target*(1.6 if n in('helmet','bootcuff') else 1.15)); 
    s=seen(n,v,f) if n not in('shaft','shaftbent','binding') else np.full(len(f),9); keep=s>=(3 if n!='bootcuff' else 2)
    if n=='bootcuff':       # its outside goes up under the hem of the suit, without a hole
        c_=v[f].mean(1); la=np.radians(15); up_=(c_[:,1]-11.9)*np.cos(la)+(c_[:,2]+4.8)*np.sin(la); fw_=(c_[:,2]+4.8)*np.cos(la)-(c_[:,1]-11.9)*np.sin(la); g_=np.cross(v[f[:,1]]-v[f[:,0]],v[f[:,2]]-v[f[:,0]]); keep=(keep|((up_>3.5)&(g_[:,0]*c_[:,0]+(g_[:,2]*np.cos(la)-g_[:,1]*np.sin(la))*fw_>0)))&(up_<np.where(d['lab'][cKDTree(d['V']).query(c_)[1]]==1,10.5,8.2))
    if n=='bootlow': c_=v[f].mean(1); r_=c_[:,1]-4.4-np.interp(c_[:,2],[-13,-9,-5,-1,3,6],[8.2,8.0,7.6,9.0,12.0,13.6]); keep|=(c_[:,1]>10.)&(r_>-4)&(r_<3.4)       # bared when the cuff bends
    f=f[keep]; u,i=np.unique(f,return_inverse=True); v,f=v[u],i.reshape(-1,3); LOW[n]=(v,f); say(n,'faces',len(f),'hidden',int((~keep).sum()))
# one sheet, one scale; the plain back of things gets the same scale as the rest
def pack(scale):
    a=xatlas.Atlas(); co=xatlas.ChartOptions(); co.max_iterations=3; co.normal_deviation_weight=2.; co.max_cost=2.6; po=xatlas.PackOptions(); po.padding=5; po.bilinear=True; po.resolution=N; po.texels_per_unit=scale; po.rotate_charts=True; po.bruteForce=False
    for n,(v,f) in LOW.items(): w=dict(face=1.25,shaft=.75,shaftbent=.75,binding=.85,bootcuff=.8,shin=.75,guard=.8,grip=.8).get(n,1.); a.add_mesh((v*w).astype(np.float32),f.astype(np.uint32),vn(v,f).astype(np.float32))
    a.generate(co,po); return a
lo,hi=8.,40.
for _ in range(7):
    m=(lo+hi)/2; a=pack(m); ok=a.atlas_count==1; lo,hi=(m,hi) if ok else (lo,m)
a=pack(lo); say('scale px/cm',round(lo,2),'pages',a.atlas_count,'used',round(a.utilization,2) if not isinstance(a.utilization,(list,tuple)) else a.utilization,a.width,a.height)
OUT={}
for i,(n,(v,f)) in enumerate(LOW.items()): vm,idx,uv=a[i]; OUT[n]=dict(V=v[vm],F=idx.astype(int),uv=np.asarray(uv,float)*[a.width/N,a.height/N],N=vn(v,f)[vm])
from suitmap import frame
np.savez('gear_low.npz',**{n+'_'+k:x for n,o in OUT.items() for k,x in o.items()},parts=np.array(list(OUT)))
# --- what every texel sees
g=(np.arange(N)+.5).astype(np.float32); U,Vg=np.meshgrid(g,g); ray=o3d.core.Tensor(np.stack([U,Vg,np.full_like(U,5),np.zeros_like(U),np.zeros_like(U),-np.ones_like(U)],-1).reshape(-1,6)); PID=np.full(N*N,-1,np.int8); POS=np.zeros((N*N,3),np.float32); NTS=np.zeros((N*N,3),np.float32); NTS[:,2]=1; NOR=np.zeros((N*N,3),np.float32); AO=np.ones(N*N,np.float32); LAB=np.zeros(N*N,np.uint8); EX={}
unit=lambda q: q/np.maximum(np.linalg.norm(q,axis=1,keepdims=True),1e-9)
for i,(n,o) in enumerate(OUT.items()):
    v,f,uv,nn=o['V'],o['F'],o['uv'],o['N']; T,Bv=frame(v,uv,f); T=unit(T-(T*nn).sum(1,keepdims=True)*nn); w=np.sign((np.cross(nn,T)*-Bv).sum(1)); w[w==0]=1; OUT[n]['T']=np.c_[T,w]
    s=scene(np.c_[uv*N,np.zeros(len(uv))],f); h=s.cast_rays(ray); ids=h['primitive_ids'].numpy(); c=h['primitive_uvs'].numpy(); k=np.where(np.isfinite(h['t_hit'].numpy()))[0]; fi=ids[k]; c1,c2=c[k,0:1],c[k,1:2]; c0=1-c1-c2; it=lambda q: q[f[fi,0]]*c0+q[f[fi,1]]*c1+q[f[fi,2]]*c2
    p,ns,ts=it(v),unit(it(nn)),unit(it(T)); ww=w[f[fi,0]][:,None]; bs=unit(it(np.cross(nn,T)*w[:,None])); d=PARTS[n][0]; dn=vn(d['V'],d['F']); hi_=scene(d['V'],d['F']); D=.30 if n in('grip','chin','shaft','shaftbent','face') else .42
    r=hi_.cast_rays(o3d.core.Tensor(np.hstack([p+ns*D,-ns]).astype(np.float32))); t=r['t_hit'].numpy(); good=t<2*D; q=r['primitive_ids'].numpy().astype(np.int64); quv=r['primitive_uvs'].numpy(); b=np.where(~good)[0]
    if len(b): cl=hi_.compute_closest_points(o3d.core.Tensor(p[b].astype(np.float32))); q[b]=cl['primitive_ids'].numpy(); quv[b]=cl['primitive_uvs'].numpy()
    F_=d['F'][q]; e1,e2=quv[:,:1],quv[:,1:2]; e0=1-e1-e2; hv=lambda x: x[F_[:,0]]*e0+x[F_[:,1]]*e1+x[F_[:,2]]*e2; hp,hn=hv(d['V']),unit(hv(dn)); near=np.argmax(np.hstack([e0,e1,e2]),1); lab=d['lab'][F_[np.arange(len(F_)),near]]
    M=np.stack([ts,bs,ns],2); nt=np.linalg.solve(M+np.eye(3)*1e-9,hn[:,:,None])[:,:,0]; nt[nt[:,2]<.05]=[0,0,1]; NTS[k]=unit(nt); POS[k]=hp; NOR[k]=hn; LAB[k]=lab; PID[k]=i
    P2=PARTS[n][2](hp); e=PARTS[n][2](hp+hn)-P2; ao=np.zeros(len(k))
    for q_ in DIR[:64]: Dv=e+q_*.999; Dv/=np.linalg.norm(Dv,axis=1,keepdims=True); tt=NEAR[n].cast_rays(o3d.core.Tensor(np.hstack([P2+e*.06,Dv]).astype(np.float32)))['t_hit'].numpy(); ao+=np.where(np.isfinite(tt),np.clip(tt/14,0,1)**.7,1)
    AO[k]=ao/64
    for kx,vx in d['extra'].items(): EX.setdefault(n+'_'+kx,np.zeros(N*N,np.float32))[k]=hv(vx.astype(np.float32)[:,None])[:,0]
    say(n,'texels',len(k),'missed',len(b))
np.savez('gear_tex.npz',PID=PID,POS=POS,NTS=NTS,NOR=NOR,AO=AO,LAB=LAB,parts=np.array(list(OUT)),**{'x_'+k:v[PID==list(OUT).index(k.split('_')[0])] for k,v in EX.items()})
np.savez('gear_low.npz',**{n+'_'+k:x for n,o in OUT.items() for k,x in o.items()},parts=np.array(list(OUT))); say('done')
