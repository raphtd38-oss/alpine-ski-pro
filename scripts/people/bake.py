"""bake.py : the detailed person made light: one mesh per level of detail, one sheet, and in each texel what the detailed person shows there."""
import glob,os,ctypes,numpy as np,open3d as o3d,xatlas,meshoptimizer as mo; from PIL import Image; from scipy import ndimage as nd
from finish import *
from scipy.spatial import cKDTree
from meshoptimizer._loader import lib as _mo
_mo.meshopt_simplifyWithAttributes.argtypes=[ctypes.c_void_p,ctypes.c_void_p,ctypes.c_size_t,ctypes.c_void_p,ctypes.c_size_t,ctypes.c_size_t,ctypes.c_void_p,ctypes.c_size_t,ctypes.c_void_p,ctypes.c_size_t,ctypes.c_void_p,ctypes.c_size_t,ctypes.c_float,ctypes.c_uint,ctypes.c_void_p]; _mo.meshopt_simplifyWithAttributes.restype=ctypes.c_size_t
BONES=['Pelvis','Spine','Spine1','Spine2','Neck','Head']+[s+' '+n for s in 'LR' for n in ('Clavicle','UpperArm','Forearm','Hand','Thigh','Calf','Foot','Toe0')]
unit=lambda a: a/np.maximum(np.linalg.norm(a,axis=-1,keepdims=True),1e-12)
def reduce_(b):
    """each bone of the free body, or the one it hangs from, among the 22 of the game"""
    ix={B_+n:i for i,n in enumerate(BONES)}; m=np.zeros((len(b.bones),len(BONES)))
    for i in range(len(b.bones)):
        j=i
        while b.bones[j] not in ix and b.par[j]>=0: j=b.par[j]
        m[i,ix.get(b.bones[j],0)]=1
    return m
def lighter(P,F,A,w,count,lock=False):
    i=F.astype(np.uint32).ravel().copy(); o=np.zeros_like(i); P=np.ascontiguousarray(P,np.float32); A=np.ascontiguousarray(A,np.float32); n=mo.simplify_with_attributes(o,i,P,A,np.asarray(w,np.float32),target_index_count=int(count)*3,target_error=1.,options=mo.SIMPLIFY_LOCK_BORDER if lock else 0); G=o[:n].reshape(-1,3).astype(int); u,k=np.unique(G,return_inverse=True); return u,k.reshape(-1,3)
def pieces(p,fin,opacity=False):
    """all that is drawn, in full detail, by name"""
    out={}; M=reduce_(p.b)
    for n,q in fin.items():
        F=q['F'][q.get('keep',np.ones(len(q['F']),bool))]; u,i=np.unique(F,return_inverse=True); out[n]=dict(P=q['P'][u]-p.base,F=i.reshape(-1,3),C=q['C'][u],T=q['T'][u],Ro=q['Ro'][u],W=q['W'][u]@M,R=q.get('R',q['P'])[u])
        if 'again' in q: out[n].update({k:q[k][u] for k in ('S','edge','X0','Rr','L','N0','inner')},again=q['again']); out[n]['S']=out[n]['S']-p.base
    if 'hat' in out and hasattr(p,'lighthat'): out['hat']['light']={k:dict(P=v['P']-p.base,F=v['F'],uv=v['uv']) for k,v in p.lighthat.items()}
    h=p.head; a=p.a; hm=[i for i,x in enumerate(a.mats) if 'head' in x][0]; F=h['F'][(h['mat']==hm)&h['cut'][h['F']].all(1)&h.get('keep',np.ones(len(h['F']),bool))]; uv=h['uv'][(h['mat']==hm)&h['cut'][h['F']].all(1)&h.get('keep',np.ones(len(h['F']),bool))]
    # what no one can see: the inside of the mouth when it is shut
    P=h['P']-p.base; N=vn_(P,h['F'][h['mat']==hm]); sc=scene(np.vstack([P]+([out['hat']['P']] if 'hat' in out else [])),np.vstack([F]+([out['hat']['F']+len(P)] if 'hat' in out else []))); rng=np.random.default_rng(3); D=unit(rng.normal(size=(64,3))); c=np.stack([P[F].mean(1),*(P[F].mean(1)*.4+P[F[:,k]]*.6 for k in range(3))],1); fn=unit(np.cross(P[F[:,1]]-P[F[:,0]],P[F[:,2]]-P[F[:,0]])); o=np.repeat((c+fn[:,None]*.0004)[:,:,None],64,2); d=np.broadcast_to(D,o.shape); t=sc.cast_rays(o3d.core.Tensor(np.concatenate([o,d],-1).astype(np.float32)))['t_hit'].numpy(); ok=(np.einsum('fij,fj->fi',d[:,0],fn)>.05)[:,None]; see=((t>1.)&ok).sum((1,2)); F,uv=F[see>1],uv[see>1]
    # corners that share a place but not a place in the picture are kept apart
    key=np.c_[F.reshape(-1,1).astype(float),np.round(uv.reshape(-1,2)*8192)]; u,first,inv=np.unique(key,axis=0,return_index=True,return_inverse=True); v=F.reshape(-1)[first]; W=np.zeros((len(v),len(BONES))); W[:,BONES.index('Head')]=1; ny=joint(p.b,'Neck')[1]; k=np.clip((h['V'][v,1]+h['d'][1]-ny)/(.06*p.k),0,1); W[:,BONES.index('Head')]=k; W[:,BONES.index('Neck')]=1-k
    f=glob.glob(AV+f'{a.name}/*_head_color.tga')[0]; m=glob.glob(AV+f'{a.name}/*_head_normal.tga')[0]; out['head']=dict(P=P[v],F=inv.reshape(-1).reshape(-1,3),uv=uv.reshape(-1,2)[first],color=f,normal=m,W=W,R=P[v],N=N[v]); return out
DENSE=dict(pom=.8,jacket=1.,trousers=.75,boot=.60,glove=.85,hat=1.,neck=.65,eyes=1.,head=2.3,bell=1.,pole=.45,flag=.55,phone=1.,camera=.8,board=.7,pen=.6,radio=1.,blade=.45,pack=.8,strap=.7)
PROP=dict(pom=90,bell=260,pole=90,flag=360,phone=90,camera=620,board=150,pen=40,radio=170,blade=260,pack=620,strap=240)
def kind(n): return n[:-1] if n[:-1] in ('boot','glove','strap') else n
def unfold(L,size,pad,cost=5.,tight=()):
    """a sheet for all the pieces. L: {name: P (to unfold), F}. Returns for each: corners (index in P), faces, uv in texels"""
    def go(scale,close=False):
        a=xatlas.Atlas(); co=xatlas.ChartOptions(); co.max_iterations=4; co.normal_deviation_weight=1.6; co.max_cost=cost; co.use_input_mesh_uvs=True; co.roundness_weight=.02; co.straightness_weight=4.; po=xatlas.PackOptions(); po.padding=pad; po.bilinear=True; po.resolution=size; po.texels_per_unit=scale; po.rotate_charts=True; po.bruteForce=close or size<=512
        for n,(P,F,t) in L.items(): (a.add_mesh(P.astype(np.float32)*DENSE.get(kind(n),1.),F.astype(np.uint32)) if t is None else a.add_mesh(P.astype(np.float32)*DENSE.get(kind(n),1.),F.astype(np.uint32),None,t.astype(np.float32)))
        a.generate(co,po); return a
    best=None
    # a set of large objects may need coarser texels than a person does
    for lo,hi in ((size*.12,size*1.2),(size*.02,size*.12)):
        for _ in range(7):
            m=(lo*hi)**.5; a=go(m)
            if a.atlas_count==1 and max(a.width,a.height)<=size: best,lo=a,m
            else: hi=m
        if best is not None: break
    assert best is not None,'these pieces do not fit on one sheet'
    # packed closer, which takes minutes: scales to try, the largest first
    for k in tight:
        a=go(lo*k,True)
        if a.atlas_count==1 and max(a.width,a.height)<=size: best,lo=a,lo*k; break
    out={}
    for i,n in enumerate(L): v,f,uv=best[i]; out[n]=(v.astype(int),f.astype(int),uv*[best.width,best.height] if uv.max()<=1.0001 else uv)
    print('sheet',size,'texels per metre',round(lo),'charts',best.chart_count,flush=True); return out
def raster(uv,F,size):
    """for each texel: its triangle and place in it; -1 outside"""
    tri=np.full((size,size),-1,np.int32); w=np.zeros((size,size,3),np.float32); far=np.full((size,size),1e9,np.float32)
    for i,(a,b,c) in enumerate(uv[F]):
        x0,x1=int(max(np.floor(min(a[0],b[0],c[0])-1.5),0)),int(min(np.ceil(max(a[0],b[0],c[0])+1.5),size-1)); y0,y1=int(max(np.floor(min(a[1],b[1],c[1])-1.5),0)),int(min(np.ceil(max(a[1],b[1],c[1])+1.5),size-1)); x,y=np.meshgrid(np.arange(x0,x1+1)+.5,np.arange(y0,y1+1)+.5); d=(b[0]-a[0])*(c[1]-a[1])-(c[0]-a[0])*(b[1]-a[1])
        if abs(d)<1e-9: continue
        v=((x-a[0])*(c[1]-a[1])-(c[0]-a[0])*(y-a[1]))/d; q=((b[0]-a[0])*(y-a[1])-(x-a[0])*(b[1]-a[1]))/d; u=1-v-q; m=np.minimum(np.minimum(u,v),q); l=max(np.hypot(*(b-a)),np.hypot(*(c-a)),np.hypot(*(c-b))); out=np.maximum(-m,0)*abs(d)/max(l,1e-6)
        s=(slice(y0,y1+1),slice(x0,x1+1)); ok=(out<1.3)&(out<far[s]); far[s]=np.where(ok,out,far[s]); tri[s]=np.where(ok,i,tri[s]); bary=np.clip(np.stack([u,v,q],-1),0,1); bary/=bary.sum(-1,keepdims=True); w[s]=np.where(ok[...,None],bary,w[s])
    return tri,w
def sample(im,uv): h,w=im.shape[:2]; return np.stack([nd.map_coordinates(im[...,c],[uv[:,1]*h-.5,uv[:,0]*w-.5],order=1,mode='wrap') for c in range(im.shape[2])],1)
def tangent(P,uv,F):
    """the way u and v grow, on each triangle"""
    e1,e2=P[F[:,1]]-P[F[:,0]],P[F[:,2]]-P[F[:,0]]; a,b=uv[F[:,1]]-uv[F[:,0]],uv[F[:,2]]-uv[F[:,0]]; d=a[:,0]*b[:,1]-a[:,1]*b[:,0]; d=np.where(np.abs(d)<1e-14,1e-14,d)[:,None]; return (e1*b[:,1:2]-e2*a[:,1:2])/d,(e2*a[:,:1]-e1*b[:,:1])/d
def screenframe(T,B,N):
    """the frame that the shader finds from the picture: see TBNderivative of the engine. Rows: u, v up, normal"""
    # gradients of u and v on the surface seen along N
    c=np.cross(T,B); s=np.sign((c*N).sum(-1,keepdims=True)); s[s==0]=1; d=(c*N).sum(-1,keepdims=True); d=np.where(np.abs(d)<1e-12,1e-12,d); gu=np.cross(B,N)/d; gv=np.cross(N,T)/d; m=np.sqrt(np.maximum((gu*gu).sum(-1,keepdims=True),(gv*gv).sum(-1,keepdims=True))); return gu/m,gv/m
def crisp(q,G,ww,cut,s,C,T,n1,px):
    """seams, zips and words drawn again texel by texel (px metres wide), on the folds of the cloth. cut: faces and weights of the light mesh, its places and where they were on the cloth as it was cut: a seam runs straight from corner to corner, as a sewn one does, and not along each small wave of the cloth"""
    out_=(q['inner'][G]*ww[...,0]).sum(1)<.5; g,k,X0,R0,L0=cut; g,k=g[out_],k[out_][...,None]; s,G,ww=s[out_],G[out_],ww[out_]; at=lambda v: (v[g]*k).sum(1); R,L,N=at(R0),at(L0),unit((q['N0'][G]*ww).sum(1)); paint.PX[0]=px*1.15; c,t,z,r=q['again'](R,L); C[s]=c; T[s]=t
    X,Y=X0[g],R0[g]; E=np.stack([X[:,1]-X[:,0],X[:,2]-X[:,0]],2); D=np.stack([Y[:,1]-Y[:,0],Y[:,2]-Y[:,0]],2); e1=unit(np.cross(N,np.where(np.abs(N[:,1:2])<.9,[[0,1.,0]],[[1.,0,0]]))); e2=np.cross(N,e1); g=np.einsum('nji,njk->nik',E,E)+np.eye(2)*1e-12; back=np.linalg.solve(g,np.transpose(E,(0,2,1))); n=N.copy(); h=px*.6
    for e in (e1,e2): v=np.einsum('nij,njk,nk->ni',D,back,e)*h; n-=e*np.clip((q['again'](R+v,L)[2]-q['again'](R-v,L)[2])/(2*h),-1.2,1.2)[:,None]
    n1[s]=unit(n); paint.PX[0]=.0012
def look_at(W,aim):
    """how much each corner turns with the head when the person follows the racer"""
    i={n:k for k,n in enumerate(BONES)}; a=np.zeros(len(BONES)); up=[i[s+' '+n] for s in 'LR' for n in ('Clavicle','UpperArm','Forearm','Hand')]
    if aim: a[i['Pelvis']]=.10; a[i['Spine']]=.40; a[i['Spine1']]=.75; a[i['Spine2']]=1; a[up]=1; a[i['Neck']]=a[i['Head']]=1
    else: a[i['Spine']]=.08; a[i['Spine1']]=.22; a[i['Spine2']]=.38; a[up]=.38; a[i['Neck']]=.75; a[i['Head']]=1
    return W@a
def level(H,budget,size,pad,rays=96,cost=5.,relief=1.,err=.65,over={},hats='near'):
    """one light mesh of the whole person with its own sheet"""
    LO={}
    for n,q in H.items():
        k=kind(n); c=budget.get(k,PROP.get(k,100)*budget.get('props',1.)); 
        if c<1: continue
        if n=='hat' and 'light' in q: v=q['light'][hats]; LO[n]=dict(P=v['P'],F=v['F'],R=v['P'],W=np.eye(len(BONES))[np.full(len(v['P']),BONES.index('Head'))],src=cKDTree(q['P']).query(v['P'])[1],uv=v['uv'],given=True); continue
        p0=q.get('S',q['P']); N=q['N'] if 'S' not in q else q.setdefault('NS',paint.vn(q['S'],q['F'])); A,w=(np.c_[N,q['uv']*3],[.4]*3+[1.]*2) if k=='head' else (np.c_[N,q['T'],q['C'].mean(1)],[.35]*3+[.25]*3+[.1]); A,w=(np.c_[A,q['edge']],w+[3.]) if 'edge' in q else (A,w); u,F=lighter(p0,q['F'],A,w,c); LO[n]=dict(P=p0[u],F=F,R=q['R'][u],W=q['W'][u],src=u,uv=q['uv'][u] if 'uv' in q else None)
    UV=unfold({n:(q['R'],q['F'],q['uv']) for n,q in LO.items()},size,pad,cost); Ps,Fs,uv,Ws,ids,Ns,Ro,part,Rest,Labs=[],[],[],[],[],[],[],[],[],[]; at=0; names=list(LO); rect=None
    for i,n in enumerate(names):
        v,f,t=UV[n]; q=LO[n]; _,j=np.unique(np.round(q['P'][v]/2e-5).astype(np.int64),axis=0,return_inverse=True); j=j.reshape(-1); P=q['P'][v]; c=np.cross(P[f[:,1]]-P[f[:,0]],P[f[:,2]]-P[f[:,0]]); s=np.zeros((j.max()+1,3)); 
        for k in range(3): np.add.at(s,j[f[:,k]],c)
        fineN=unit(H[n].get('NS',H[n]['N'])[q['src']][v]); s=unit(s[j]); N=s.copy() if 'given' in q else unit(s*(1-err)+fineN*err) if kind(n) not in ('eyes','phone','camera','board','radio') else fineN; bad=np.linalg.norm(N,axis=1)<.5; N[bad]=fineN[bad]; Ps.append(P); Fs.append(f+at); uv.append(t); Ws.append(q['W'][v]); Ns.append(N); ids.append(np.full(len(f),i)); Ro.append(H[n]['Ro'][q['src']][v] if 'Ro' in H[n] else np.full(len(v),.52)); part.append((n,at,at+len(v))); at+=len(v); k_=q['src'][v]; Rest.append(H[n]['Rr'][k_] if 'again' in H[n] else np.zeros((len(v),3))); Labs.append(H[n]['L'][k_] if 'again' in H[n] else np.zeros((len(v),4)))
        if 'given' in q: rect=q['uv'][v]
    Rest,Labs=np.vstack(Rest),np.vstack(Labs); P,F,uv,W,N,ids,Ro=np.vstack(Ps),np.vstack(Fs),np.vstack(uv),np.vstack(Ws),np.vstack(Ns),np.concatenate(ids),np.concatenate(Ro); tri_,w=raster(uv,F,size); m=tri_>=0; t=tri_[m]; b=w[m]; X=np.einsum('nk,nkj->nj',b,P[F[t]]); n0=unit(np.einsum('nk,nkj->nj',b,N[F[t]])); Tu,Bv=tangent(P,uv/size,F); gu,gv=screenframe(Tu[t],Bv[t],n0)
    C=np.zeros((len(t),3)); T=np.zeros((len(t),3)); n1=n0.copy(); Y=X.copy(); whole=o3d.t.geometry.RaycastingScene(); [whole.add_triangles(o3d.core.Tensor(q['P'].astype(np.float32)),o3d.core.Tensor(q['F'].astype(np.uint32))) for q in H.values()]
    for i,n in enumerate(names):
        q=H[n]; s=np.flatnonzero(ids[t]==i)
        if not len(s): continue
        sc=scene(q['P'],q['F']); x,nn=X[s],n0[s]; best=np.full(len(s),np.inf); fi=np.zeros(len(s),int); bc=np.zeros((len(s),2)); r=(.014 if kind(n) in ('jacket','trousers') else .008)*(3 if size<200 else 1)
        for sg in (1,-1):
            h=sc.cast_rays(o3d.core.Tensor(np.c_[x-nn*sg*1e-5,nn*sg].astype(np.float32))); th=h['t_hit'].numpy(); ok=(th<r)&(th<best)&((h['primitive_normals'].numpy()*nn).sum(1)>.1); best[ok]=th[ok]; fi[ok]=h['primitive_ids'].numpy()[ok]; bc[ok]=h['primitive_uvs'].numpy()[ok]
        z=~np.isfinite(best)
        if z.any(): c=sc.compute_closest_points(o3d.core.Tensor(x[z].astype(np.float32))); fi[z]=c['primitive_ids'].numpy(); bc[z]=c['primitive_uvs'].numpy()
        G=q['F'][fi]; ww=np.c_[1-bc.sum(1),bc][...,None]; Y[s]=(q['P'][G]*ww).sum(1); hn=unit((q['N'][G]*ww).sum(1)); given=q
        if n=='head':
            uvh=(q['uv'][G]*ww).sum(1); C[s]=(sample(np.asarray(Image.open(q['color']).convert('RGB'),np.float32)/255,uvh))**2.2; nm=sample(np.asarray(Image.open(q['normal']).convert('RGB'),np.float32)/127.5-1,uvh); a_,b_=tangent(q['P'],q['uv'],q['F']); hu,hv=screenframe(a_[fi],b_[fi],hn); n1[s]=unit(hu*nm[:,:1]-hv*nm[:,1:2]+hn*np.maximum(nm[:,2:3],.2))
        else: C[s]=(q['C'][G]*ww).sum(1); T[s]=(q['T'][G]*ww).sum(1); n1[s]=hn
        if 'again' in q: crisp(q,G,ww,(F[t[s]],b[s],P,Rest,Labs),s,C,T,n1,np.median(np.linalg.norm(Tu[t[s]],axis=1)*np.linalg.norm(Bv[t[s]],axis=1))**.5/size)
        # what lies over it and is not drawn at this distance is painted on it
        for v in over.get(n,[]):
            if v not in H: continue
            q=H[v]; h=scene(q['P'],q['F']).cast_rays(o3d.core.Tensor(np.c_[x-nn*.004,nn].astype(np.float32))); ok=(h['t_hit'].numpy()<.030)&((h['primitive_normals'].numpy()*nn).sum(1)>0)
            if ok.any(): G=q['F'][h['primitive_ids'].numpy()[ok]]; bb=h['primitive_uvs'].numpy()[ok]; ww=np.c_[1-bb.sum(1),bb][...,None]; j=s[ok]; C[j]=(q['C'][G]*ww).sum(1); T[j]=(q['T'][G]*ww).sum(1); Y[j]=(q['P'][G]*ww).sum(1); n1[j]=unit((q['N'][G]*ww).sum(1))
    # shade of the person on itself
    rng=np.random.default_rng(5); D=unit(rng.normal(size=(rays,3))); near_=.45; vis=np.zeros(len(Y)); tot=np.zeros(len(Y)); o=Y+n1*.0025+n0*.0015
    CARRY=('jacket','trousers','head','neck','hat','pom','eyes','boot'); clothes=o3d.t.geometry.RaycastingScene(); [clothes.add_triangles(o3d.core.Tensor(q['P'].astype(np.float32)),o3d.core.Tensor(q['F'].astype(np.uint32))) for n,q in H.items() if kind(n) in CARRY]; still_=np.array([kind(n) in CARRY for n in names])[ids[t]]
    for d in D:
        c=n1@d; k=c>.02; still=still_ 
        if not k.any(): continue
        ray=np.c_[o[k],np.broadcast_to(d,(k.sum(),3))].astype(np.float32); h=whole.cast_rays(o3d.core.Tensor(ray))['t_hit'].numpy(); z=still[k]; h[z]=clothes.cast_rays(o3d.core.Tensor(ray[z]))['t_hit'].numpy(); g=np.where(np.isfinite(h),np.clip(h/near_,0,1)**.7,1.)*(1+.5*d[1]); vis[k]+=g*c[k]; tot[k]+=c[k]*(1+.5*d[1])
    ao=np.clip(vis/np.maximum(tot,1e-6),.16,1); wt=np.einsum('nk,nkj->nj',b,W[F[t]]); 
    # the creases of the elbows and the wrists come and go with the gestures: they are not printed as if they stayed
    for q in 'LR': u_,f_,h_=(wt[:,BONES.index(q+' '+k)] for k in ('UpperArm','Forearm','Hand')); fold=np.clip(4*np.maximum(u_*f_,f_*h_)*1.6,0,1); ao=np.maximum(ao,.62*fold); ao=np.maximum(ao,.40*np.clip(u_+f_,0,1))
    # u and v need not be square on the surface: solve n1 = x gu + y gv + z n0
    a11,a12,a22=(gu*gu).sum(1),(gu*gv).sum(1),(gv*gv).sum(1); r1,r2=(n1*gu).sum(1),(n1*gv).sum(1); de=np.maximum(a11*a22-a12*a12,1e-3); L=np.stack([(r1*a22-r2*a12)/de,(r2*a11-r1*a12)/de],1); s=np.linalg.norm(L,axis=1); L*=np.where(s>.92,.92/np.maximum(s,1e-9),1.)[:,None]*relief; L=np.c_[L,np.sqrt(np.maximum(1-(L*L).sum(1),0))]
    def sheet(v): im=np.zeros((size,size,v.shape[1]),np.float32); im[m]=v; k=nd.distance_transform_edt(~m,return_distances=False,return_indices=True); return im[k[0],k[1]]
    return dict(P=P,F=F,uv=uv/size,N=N,W=W,Ro=Ro,tex=dict(color=sheet(C),tint=sheet(T),normal=sheet(L),ao=sheet(ao[:,None])),parts=part,ids=ids,rect=rect)
MIDDLE=dict(pom=.30,jacket=.20,trousers=.20,boot=.24,glove=.20,hat=.24,neck=.24,eyes=.26,head=.30)
FAR=dict(pom=10,jacket=138,trousers=80,boot=26,glove=22,hat=46,neck=0,eyes=0,head=92,props=.16)
def between(a,share,hats=None):
    """the middle distance: the same sheet, each piece made lighter by itself"""
    out=dict(P=[],F=[],uv=[],N=[],W=[],Ro=[]); at=0
    for i,(n,x,y) in enumerate(a['parts']):
        if n=='hat' and hats and a.get('rect') is not None:
            # each corner of the lighter cap is found on the wool of the other one, then on the sheet
            m=hats['middle']; g=a['F'][a['ids']==i]-x; r=a['rect'][g]; e,h=r[:,1]-r[:,0],r[:,2]-r[:,0]; de=e[:,0]*h[:,1]-e[:,1]*h[:,0]; w=m['uv'][:,None]-r[None,:,0]; u1=(w[...,0]*h[:,1]-w[...,1]*h[:,0])/de; u2=(e[:,0]*w[...,1]-e[:,1]*w[...,0])/de; l=np.stack([1-u1-u2,u1,u2],2); k=l.min(2).argmax(1); off=l.min(2).max(1).min(); off<-.02 and print('cap: a corner off its sheet by',round(float(-off),3)); assert off>-.2; l=np.clip(l[np.arange(len(k)),k],0,1); l/=l.sum(1,keepdims=True); t=(a['uv'][x:y][g[k]]*l[...,None]).sum(1)
            _,j=np.unique(np.round(m['P']/2e-5).astype(np.int64),axis=0,return_inverse=True); j=j.reshape(-1); c=np.cross(m['P'][m['F'][:,1]]-m['P'][m['F'][:,0]],m['P'][m['F'][:,2]]-m['P'][m['F'][:,0]]); v=np.zeros((j.max()+1,3)); [np.add.at(v,j[m['F'][:,q]],c) for q in range(3)]; n_=len(m['P']); out['F'].append(m['F']+at); at+=n_; [out[q].append(w) for q,w in dict(P=m['P'],uv=t,N=unit(v[j]),W=np.eye(len(BONES))[np.full(n_,BONES.index('Head'))],Ro=np.full(n_,.92)).items()]; continue
        F=a['F'][a['ids']==i]-x; P,uv,N=a['P'][x:y],a['uv'][x:y],a['N'][x:y]; s=np.ptp(P,axis=0).max(); head=n=='head'; u,G=lighter(P,F,np.c_[N,uv*(6 if head else 3)],([.16]*3 if head else [.22]*3)+[1.]*2,max(len(F)*share.get(kind(n),.24),10)); out['F'].append(G+at); at+=len(u)
        for k in ('P','uv','N','W','Ro'): out[k].append(a[k][x:y][u])
    return {k:(np.concatenate(v) if v[0].ndim==1 else np.vstack(v)) for k,v in out.items()}
def light(p,fin,budget,size,rays=96):
    H=pieces(p,fin)
    for q in H.values(): q['N']=paint.vn(q['P'],q['F']) if q.get('N') is None else q['N']
    hats=H.get('hat',{}).get('light'); a=level(H,budget,size,4 if size>600 else 2,rays,hats='close' if size>600 else 'near'); far=level(H,FAR,128,1,64,cost=20.,err=.3,over=dict(head=['eyes','neck']),hats='far'); return dict(near=a,middle=between(a,MIDDLE if size<600 else {k:v*.62 for k,v in MIDDLE.items()},hats),far=far)
NEAR=dict(pom=96,jacket=2000,trousers=1050,boot=230,glove=330,hat=480,neck=150,eyes=170,head=1500,props=1.); CLOSE=dict(pom=260,jacket=5400,trousers=3000,boot=700,glove=1000,hat=1000,neck=360,eyes=420,head=3600,props=2.4)
def srgb(a): return (np.clip(a,0,1)**(1/2.2)*255+.5).astype(np.uint8)
