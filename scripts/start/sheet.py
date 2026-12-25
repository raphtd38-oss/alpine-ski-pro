"""sheet.py : a set of objects on one sheet. Hard objects are drawn as they were built, cloth is made lighter first; each texel gets the colour, the relief and the polish of the object, and the shade that its neighbours, the walls and the floor cast on it."""
import os,sys; sys.path.insert(0,os.path.join(os.path.dirname(os.path.abspath(__file__)),'../people'))
import numpy as np,open3d as o3d,paint; from bake import lighter,unfold,raster,tangent,screenframe
from field import scene; from scipy import ndimage as nd; from solid import shade
sys.path.insert(0,os.path.join(os.path.dirname(os.path.abspath(__file__)),'../blender')); import lamp
unit=lambda a: a/np.maximum(np.linalg.norm(a,axis=-1,keepdims=True),1e-12)
def grow(P,F):
    """a normal for each place, whatever the seams"""
    _,j=np.unique(np.round(P/2e-5).astype(np.int64),axis=0,return_inverse=True); j=j.reshape(-1); c=np.cross(P[F[:,1]]-P[F[:,0]],P[F[:,2]]-P[F[:,0]]); s=np.zeros((j.max()+1,3)); [np.add.at(s,j[F[:,k]],c) for k in range(3)]; return unit(s[j])
def laid(q,dens):
    """cloth is unfolded as it was cut. A face that has no width there (a turned-in edge) would get no room on the sheet: it is unfolded as it hangs"""
    F=q['F']; area=lambda A: np.linalg.norm(np.cross(A[F[:,1]]-A[F[:,0]],A[F[:,2]]-A[F[:,0]]),axis=1); lost=area(q['U'])<.25*area(q['P']*dens); v,i=np.unique(F[lost],return_inverse=True); n=len(q['P'])
    r={k:np.concatenate([q[k],q[k][v]]) for k in ('P','N','R','src')}; return dict(r,U=np.vstack([q['U'],(q['P'][v]+[0,0,50.])*dens]),F=np.vstack([F[~lost],i.reshape(-1,3)+n]))
def light(it):
    """what the game draws of an object: places, faces, normals, place on the object, corner of the detailed one"""
    if it['kind']=='hung': q=it['low']; return dict(q,src=np.arange(len(q['P'])),U=q[it.get('unfold','R')]*it['dens'])
    if it['kind']=='solid': v,F,N=shade(it['P'],it['F'],it.get('crease',60.)); return dict(P=it['P'][v],F=F,N=N,R=it['R'][v],src=v,U=it['P'][v]*it['dens'])
    p=it.get('S',it['P']); it['N']=paint.vn(it['P'],it['F']); NS=paint.vn(p,it['F']) if 'S' in it else it['N']; C=it['C'].mean(1) if 'C' in it else np.zeros(len(p)); A,w=np.c_[NS,C],[.35]*3+[.15]
    if 'edge' in it: A,w=np.c_[A,it['edge']],w+[3.]
    if 'inner' in it: A,w=np.c_[A,it['inner']],w+[1.5]
    u,F=lighter(p,it['F'],A,w,it['budget']); P=p[u]; N=unit(grow(P,F)*.35+NS[u]*.65); R=it.get('Rr',it['R'])[u]; q=dict(P=P,F=F,N=N,R=R,src=u,U=(R if it['kind']=='woven' else P)*it['dens']); return laid(q,it['dens']) if it['kind']=='woven' else q
def cycles(what,size,**job):
    """asks Blender for a bevel or for the light (../blender/lamp.py), in a process of its own"""
    import subprocess,tempfile
    with tempfile.TemporaryDirectory(dir='.') as d:
        np.savez(f'{d}/job.npz',what=what,size=size,**job); subprocess.run([sys.executable,lamp.__file__,f'{d}/job.npz',f'{d}/out.npz'],check=True,env=dict(os.environ,OMP_NUM_THREADS=str(os.cpu_count())))
        return dict(np.load(f'{d}/out.npz'))
def bake(items,size,pad=4,rays=128,around=None,near=.55,cost=5.,relief=1.,tight=(),blender=None):
    """items: name → object. around: (P, F) of what stands there without being drawn (walls, floor).
    blender: dict(spp, radius) → sharp edges are rounded off and the light is that of Cycles, with its bounces, instead of the open sky seen by each texel"""
    names=list(items); LO={n:light(items[n]) for n in names if items[n]['kind']!='back'}
    for n in names:
        # the lining of a cloth follows the light mesh of its outside, a little further in: it can never come through
        if items[n]['kind']!='back': continue
        it=items[n]; q=LO[it['of']]; o=items[it['of']]; f=q['F'][(it['keep'](q['R'],o['L'][q['src']])&(o['inner'][q['src']]<.5))[q['F']].all(1)]; g=grow(q['P'],q['F']); u,i=np.unique(f,return_inverse=True); LO[n]=laid(dict(P=q['P'][u]-g[u]*it['off'],F=i.reshape(-1,3)[:,::-1],N=-q['N'][u],R=q['R'][u],src=u,U=q['R'][u]*it['dens']),it['dens'])
    UV=unfold({f'hut {k:03d}':(LO[n]['U'],LO[n]['F'],None) for k,n in enumerate(names)},size,pad,cost,tight); Ps,Fs,Ns,Rs,uv,ids,span=[],[],[],[],[],[],{}; at=0
    for k,n in enumerate(names):
        v,f,t=UV[f'hut {k:03d}']; q=LO[n]; Ps.append(q['P'][v]); Ns.append(q['N'][v]); Rs.append(q['R'][v]); q['back']=q['src'][v]; Fs.append(f+at); uv.append(t); ids.append(np.full(len(f),k)); span[n]=(at,at+len(v),sum(map(len,Fs[:-1])),sum(map(len,Fs))); at+=len(v)
    P,F,N,R,uv,ids=np.vstack(Ps),np.vstack(Fs),np.vstack(Ns),np.vstack(Rs),np.vstack(uv),np.concatenate(ids); tri_,w=raster(uv,F,size); m=tri_>=0; t=tri_[m]; b=w[m]; mix=lambda A: np.einsum('nk,nkj->nj',b,A[F[t]]); X,n0,R0=mix(P),unit(mix(N)),mix(R); Tu,Bv=tangent(P,uv/size,F); gu,gv=screenframe(Tu[t],Bv[t],n0); px=np.sqrt(np.linalg.norm(Tu,axis=1)*np.linalg.norm(Bv,axis=1))/size; n=len(t); C=np.zeros((n,3)); G=np.full(n,.5); M=np.zeros(n); n1=n0.copy(); Y=X.copy()
    nb=n0
    if blender:
        q=cycles('bevel',size,P=P,F=F,N=N,uv=uv/size,radius=blender.get('radius',.005))['normal'][m].astype(float); far=np.linalg.norm(q,axis=1); q=unit(q); on=np.isin(ids[t],[k for k,x in enumerate(names) if items[x]['kind']=='solid'])&(np.abs(far-1)<.2)&((q*n0).sum(1)>.35); nb=np.where(on[:,None],q,n0)
    def rise(relief_of,s,x0,r0,nn,h):
        """the slope of a relief that is told on the object, seen on the surface"""
        g=F[t[s]]; A,B=x0[g],r0[g]; E=np.stack([A[:,1]-A[:,0],A[:,2]-A[:,0]],2); D=np.stack([B[:,1]-B[:,0],B[:,2]-B[:,0]],2); e1=unit(np.cross(nn,np.where(np.abs(nn[:,1:2])<.9,[[0,1.,0]],[[1.,0,0]]))); e2=np.cross(nn,e1); q=np.einsum('nji,njk->nik',E,E)+np.eye(2)*1e-13; back=np.linalg.solve(q,np.transpose(E,(0,2,1))); o=nn.copy()
        for e in (e1,e2): v=np.einsum('nij,njk,nk->ni',D,back,e)*h[:,None]; o-=e*np.clip((relief_of(v)-relief_of(-v))/(2*h),-1.2,1.2)[:,None]
        return unit(o)
    for k,name in enumerate(names):
        it=items[name]; s=np.flatnonzero(ids[t]==k)
        if not len(s): continue
        p=float(np.median(px[t[s]])); paint.PX[0]=p*1.1; h=np.full(len(s),p*.6)
        if it['kind'] in ('solid','back'):
            c,z,r,mt=it['coat']((R0[s],n0[s],X[s])); C[s],G[s],M[s]=c,r,mt; n1[s]=rise(lambda v: it['coat']((R0[s]+v,n0[s],X[s]))[1],s,P,R,nb[s],h)
        else:
            sc=scene(it['P'],it['F']); x,nn=X[s],n0[s]; best=np.full(len(s),np.inf); fi=np.zeros(len(s),int); bc=np.zeros((len(s),2))
            for sg in (1,-1): q=sc.cast_rays(o3d.core.Tensor(np.c_[x-nn*sg*1e-5,nn*sg].astype(np.float32))); th=q['t_hit'].numpy(); ok=(th<it.get('reach',.014))&(th<best)&((q['primitive_normals'].numpy()*nn).sum(1)>.1); best[ok]=th[ok]; fi[ok]=q['primitive_ids'].numpy()[ok]; bc[ok]=q['primitive_uvs'].numpy()[ok]
            z=~np.isfinite(best)
            if z.any(): q=sc.compute_closest_points(o3d.core.Tensor(x[z].astype(np.float32))); fi[z]=q['primitive_ids'].numpy(); bc[z]=q['primitive_uvs'].numpy()
            g=it['F'][fi]; ww=np.c_[1-bc.sum(1),bc][...,None]; Y[s]=(it['P'][g]*ww).sum(1); n1[s]=unit((it['N'][g]*ww).sum(1))
            if it['kind']=='hung':
                # what is sewn and printed on a sheet stands on its folds
                base=n1[s].copy(); C[s],_,G[s],M[s]=it['coat']((R0[s],base,X[s])); n1[s]=rise(lambda v: it['coat']((R0[s]+v,base,X[s]))[1],s,P,R,base,h); continue
            C[s]=(it['C'][g]*ww).sum(1); G[s]=(it['Ro'][g]*ww[...,0]).sum(1)
            if it['kind']=='woven':
                # seams, zips and words are drawn again texel by texel, on the cloth as it was cut
                out=(it['inner'][g]*ww[...,0]).sum(1)<.5; j=s[out]; L0=it['L'][LO[name]['back']]; full=np.zeros((len(P),L0.shape[1])); a0,a1=span[name][:2]; full[a0:a1]=L0; L=np.einsum('nk,nkj->nj',b[j],full[F[t[j]]]); rr=R0[j]; q=it['again'](rr,L); C[j]=q[0]; G[j]=q[3]; base=unit((it['N0'][g[out]]*ww[out]).sum(1)); n1[j]=rise(lambda v: it['again'](rr+v,L)[2],j,P,R,base,h[out])
    if blender:
        flat=np.zeros((size,size,3),np.float32); flat[m]=np.clip(C*(1-.5*M[:,None]),.004,.92); kind=np.array([dict(skin=1,clear=2).get(items[x].get('mat'),0) for x in names]); g=around or (np.zeros((3,3)),np.zeros((1,3),int))
        E=cycles('light',size,P=P,F=F,N=N,uv=uv/size,color=flat,thin=kind[ids],gP=g[0],gF=g[1],spp=blender.get('spp',192))['light']; lit=m&(E.sum(2)>1e-4); near_=nd.distance_transform_edt(~lit,return_distances=False,return_indices=True); E=E[near_[0],near_[1]][m]; free=lamp.open_(n0)
        ao=np.where(kind[ids[t]]==2,1.,np.clip(lamp.lum(E)/lamp.lum(free),.05,1.)); hue=np.clip((E/lamp.lum(E)[:,None])/(free/lamp.lum(free)[:,None]),.7,1.4)**.6; C=C*hue/np.maximum(lamp.lum(hue)[:,None],1e-6); paint.PX[0]=.0012
    else:
        paint.PX[0]=.0012; whole=o3d.t.geometry.RaycastingScene(); [whole.add_triangles(o3d.core.Tensor(np.asarray(q['P'],np.float32)),o3d.core.Tensor(np.asarray(q['F'],np.uint32))) for q in items.values() if q['kind']!='back']
        if around is not None: whole.add_triangles(o3d.core.Tensor(np.asarray(around[0],np.float32)),o3d.core.Tensor(np.asarray(around[1],np.uint32)))
        rng=np.random.default_rng(5); vis=np.zeros(n); tot=np.zeros(n); o=Y+n1*.0022+n0*.0018
        for d in unit(rng.normal(size=(rays,3))):
            c=n1@d; k=(c>.02)&(n0@d>0)
            if not k.any(): continue
            q=whole.cast_rays(o3d.core.Tensor(np.c_[o[k],np.broadcast_to(d,(k.sum(),3))].astype(np.float32)))['t_hit'].numpy(); up=1+.45*d[1]; vis[k]+=np.where(np.isfinite(q),np.clip(q/near,0,1)**.7,1.)*c[k]*up; tot[k]+=c[k]*up
        # `light`: what a part gets at least, from the white cloth or snow around it
        ao=np.clip(vis/np.maximum(tot,1e-6),.10,1); low=np.array([items[k].get('light',0.) for k in names])[ids[t]]; ao=low+(1-low)*ao
    a11,a12,a22=(gu*gu).sum(1),(gu*gv).sum(1),(gv*gv).sum(1); r1,r2=(n1*gu).sum(1),(n1*gv).sum(1); de=np.maximum(a11*a22-a12*a12,1e-3); L=np.stack([(r1*a22-r2*a12)/de,(r2*a11-r1*a12)/de],1); q=np.linalg.norm(L,axis=1); L*=np.where(q>.92,.92/np.maximum(q,1e-9),1.)[:,None]*relief; L=np.c_[L,np.sqrt(np.maximum(1-(L*L).sum(1),0))]
    fill=nd.distance_transform_edt(~m,return_distances=False,return_indices=True)
    def sheet(v): im=np.zeros((size,size,v.shape[1]),np.float32); im[m]=v; return im[fill[0],fill[1]]
    # the shade is softened a little: 128 rays leave a grain
    a=np.zeros((size,size),np.float32); a[m]=ao; u=nd.gaussian_filter(m.astype(np.float32),1.1); a=np.where(m,nd.gaussian_filter(a,1.1)/np.maximum(u,1e-6),0)[m]
    print('texels per metre',{k:round(1/max(float(np.median(px[ids==i])),1e-6)) for i,k in enumerate(names)} if len(names)<60 else round(1/float(np.median(px))),'filled',round(m.mean(),2),flush=True); return dict(P=P,F=F,uv=uv/size,N=N,R=R,back=np.concatenate([LO[n]['back'] for n in names]),ids=ids,names=names,span=span,tex=dict(color=sheet(C),normal=sheet(L),orm=sheet(np.c_[a,G,M])))
