"""mats.py <out folder> : the safety mats along the start ramp and round the finish (mats.glb): a block of foam that was hit more than once, in a cover of coated fabric that is a little too large for it.
A mat is 2 m long, 1.22 m high and .56 m deep. Its own axes: x along the fence, y up from its foot, z toward the racers."""
import os,sys,time,pickle,hashlib; HERE=os.path.dirname(os.path.abspath(__file__)); sys.path[:0]=[HERE,os.path.join(HERE,'../people')]
import numpy as np,open3d as o3d,paint; from scipy import ndimage as nd; from concurrent.futures import ProcessPoolExecutor as Pool
from field import Grid,box; from cloth import wear,edges; from coat import grit; from bake import raster,tangent,screenframe; from sheet import grow
LONG,TALL,DEEP,ROUND=1.985,1.22,.56,.026
HALF=np.array([LONG,TALL,DEEP])/2; MIDDLE=np.array([0,TALL/2,0]); ARC=ROUND*np.pi/4
# panels of the cover: the way its two axes point, and the way it faces. Front, top and back follow each other round the mat
SIDES=dict(front=((1,0,0),(0,1,0),(0,0,1)),top=((1,0,0),(0,0,-1),(0,1,0)),back=((1,0,0),(0,-1,0),(0,0,-1)),right=((0,0,-1),(0,1,0),(1,0,0)),left=((0,0,1),(0,1,0),(-1,0,0)),under=((1,0,0),(0,0,1),(0,-1,0)))
SEEN=('front','top','back','right','left')
unit=lambda a: a/np.maximum(np.linalg.norm(a,axis=-1,keepdims=True),1e-12)
def half(side): A,B,_=SIDES[side]; return [abs(np.array(v))@HALF-ROUND for v in (A,B)]
def sewn(side,a,b):
    """a place of a panel (metres from its middle) on the cover as it is sewn: flat, then round to the seam that it shares with the next one"""
    A,B,N=np.array(SIDES[side],float); u,v=half(side); t=[np.tan(np.sign(x)*np.maximum(np.abs(x)-h,0)/ROUND) for x,h in ((a,u),(b,v))]; n=unit(np.stack([t[0],t[1],np.ones_like(t[0])],-1)); at=MIDDLE+np.clip(a,-u,u)[...,None]*A+np.clip(b,-v,v)[...,None]*B+N*(abs(N)@HALF-ROUND); return at+ROUND*(n@np.stack([A,B,N]))
def mesh(lines):
    """the panels as grids that share their seams. lines(side, 0 or 1): places of the grid along each axis"""
    P,F,at=[],[],{}; n=0
    for side in SIDES:
        a,b=lines(side,0),lines(side,1); P.append(sewn(side,*np.meshgrid(a,b,indexing='ij')).reshape(-1,3)); i=np.arange(len(a)*len(b)).reshape(len(a),len(b))+n; at[side]=i; q=np.stack([i[:-1,:-1],i[1:,:-1],i[1:,1:],i[:-1,1:]],-1); odd=(np.add.outer(np.arange(len(a)-1),np.arange(len(b)-1))%2==1)[...,None]
        F.append(np.where(odd[...,None],np.stack([q[...,[0,1,2]],q[...,[0,2,3]]],-2),np.stack([q[...,[0,1,3]],q[...,[1,2,3]]],-2)).reshape(-1,3)); n+=len(a)*len(b)
    P=np.vstack(P); _,first,j=np.unique(np.round(P/1e-5).astype(np.int64),axis=0,return_index=True,return_inverse=True); j=j.reshape(-1); return P[first],j[np.vstack(F)],{k:j[v] for k,v in at.items()}
def cover(seed,fine=.018,rounds=14,steps=260):
    """the cover put over its foam. Answers its places, panel after panel."""
    P,F,at=mesh(lambda side,k: np.linspace(-1,1,int(round(2*(half(side)[k]+ARC)/fine))+1)*(half(side)[k]+ARC)); g=Grid([-1.05,-.05,-.34],[1.05,1.29,.34],.0125); rng=np.random.default_rng(seed)
    foam=box(g,MIDDLE,HALF-.009,.046).astype(np.float32); bend=rng.uniform(-1,1,4)
    # foam keeps the memory of what hit it: broad hollows in its face and along its upper edge, and it leans a little
    for _ in range(6): c=np.array([rng.uniform(-.85,.85),rng.uniform(.25,1.15),.28]); r=rng.uniform(.13,.34,2); foam+=rng.uniform(.006,.020)*np.exp(-((g.x-c[0])/r[0])**2-((g.y-c[1])/r[1])**2)*np.clip((g.z+.10)/.3,0,1)
    for _ in range(3): foam+=rng.uniform(.010,.024)*np.exp(-((g.x-rng.uniform(-.9,.9))/rng.uniform(.12,.30))**2)*np.clip((g.y-.95)/.27,0,1)**2
    foam+=.008*bend[0]*np.sin(np.pi*g.x*bend[1])*np.clip(g.y,0,1)
    def threads(m,u):
        d=HALF-np.abs(m-MIDDLE); o=np.argsort(d,axis=1); edge=np.take_along_axis(d,o[:,1:2],1)[:,0]; along=np.abs(np.take_along_axis(u,o[:,2:3],1)[:,0]); return np.where(edge<.020,1.020-.046*along**2,1.020)
    # so stiff a fabric makes no narrow fold: what is narrower than a hand is evened out as the cover settles, and its spare length gathers in wide ones
    E=edges(F); near=np.maximum(np.bincount(E.ravel(),minlength=len(P)),1)[:,None]
    def stiff(U,times):
        for _ in range(times): m=np.zeros_like(U); np.add.at(m,E[:,0],U[E[:,1]]); np.add.at(m,E[:,1],U[E[:,0]]); U=.5*U+.5*m/near
        return U
    f=np.minimum(foam,np.broadcast_to(g.y+.004,g.n)).astype(np.float32); X=P+unit(P-MIDDLE)*(.006+.010*paint.noise(P+seed,.34,seed)[:,None])
    for k in range(rounds): X=wear(P,F,X,(g,f),threads,np.zeros(len(P)),skin=.003,kb=.80,kc=.90,grav=9.8,press=1.0,mu=.45,steps=steps,self_=0,seed=seed+k); X=P+stiff(X-P,2)
    return {k:X[v] for k,v in at.items()}
class Panel:
    """a panel at any place of it"""
    def __init__(s,X,side): s.X=[nd.spline_filter(X[...,k],3,mode='mirror') for k in range(3)]; s.n=X.shape; s.h=np.array(half(side))+ARC; s.side=side
    def at(s,a,b): q=[(np.asarray(v)/h+1)/2*(n-1) for v,h,n in zip((a,b),s.h,s.n)]; return np.stack([nd.map_coordinates(x,q,order=3,mode='mirror',prefilter=False) for x in s.X],-1)
def coat(side,a,b,seed):
    """what is sewn and welded on a panel, and what a winter leaves there: share of the colour that is left, relief (m), roughness"""
    n=a.size; a,b=a.ravel(),b.ravel(); C=np.ones((n,3)); z=np.zeros(n); r=np.full(n,.43); st=(C,np.zeros((n,3)),z,r); u,v=np.array(half(side))+ARC; lay,line,step=paint.lay,paint.line,paint.step; e=np.minimum(u-np.abs(a),v-np.abs(b)); P=sewn(side,a,b)+[7.1*seed,0,3.3*seed]; web=(.30,.31,.33)
    box_=lambda x,y,w,h: np.minimum(w-np.abs(x),h-np.abs(y))
    def strap(d,along,w):
        """webbing: a ribbed ribbon with a seam near each edge. d: from its middle, along: its length"""
        m=step(w-np.abs(d))*step(along); lay(st,m,color=web,h=.0022,rough=.82); lay(st,line(np.abs(d)-w+.005,.0010)*m,color=(.52,.52,.53),h=-.0006)
    # weld beside the seams, and the cord in them
    lay(st,line(e-.017,.0030),color=(.80,.80,.82),h=-.0009); lay(st,line(e,.0050,.0030),color=(.55,.55,.58),h=.0030,rough=.55)
    if side=='front':
        # the printed sheet is welded on the cover: its edge shows. A flap closes the joint with the mat before it
        lay(st,step(e-.046),h=.0006); lay(st,line(e-.046,.0014),color=(.84,.84,.86)); lay(st,line(e-.058,.0050,.004),h=-.0004)
        q=box_(a+u-.074,b,.050,v-.055); lay(st,step(q),color=(.90,.90,.91),h=.0026,rough=.60); lay(st,line(q-.007,.0012),color=(.62,.62,.64),h=-.0010); lay(st,line(q-.036,.0012),color=(.70,.70,.72),h=-.0008); lay(st,line(q+.002,.0020),color=(.60,.60,.64))
        # folded when it was put away
        for d,k in ((a-.31,1.),(a+.36,-1.),(b-.03,1.)): lay(st,line(d+.004*np.sin(a*9+b*7+seed),.0040,.012)*step(q*-1)*.8,color=(.95,.95,.96),h=.0011*k)
    if side=='top':
        for c in (-.47,.47): t=a-c; strap(b-.02,.150-np.abs(t),.020); lay(st,step(.020-np.abs(b-.02))*np.clip(1-(t/.105)**2,0,1),h=.0120); [lay(st,line(box_(t-s*.126,b-.02,.017,.013),.0010)*step(box_(t-s*.126,b-.02,.020,.017)),color=(.62,.62,.64),h=-.0005) for s in (1,-1)]
    if side=='back':
        q=box_(a,b+.24,u-.05,.036); lay(st,step(q),color=(.86,.86,.87),h=.0022,rough=.62); lay(st,line(q-.006,.0012),color=(.62,.62,.64),h=-.0008)
        for c in (-.62,.62): strap(a-c,v-.02-np.abs(b),.024); k=box_(a-c,b-.12,.034,.026); lay(st,step(k),color=(.17,.17,.18),h=.0060,rough=.40); lay(st,step(box_(a-c,b-.12,.022,.007)),color=(.05,.05,.05),h=-.0040)
        t=(a+.1235)%.247-.1235; d=np.hypot(t,b-v+.034); lay(st,line(d-.0095,.0045),color=(.62,.63,.64),h=.0016,rough=.35); lay(st,step(.0055-d),color=(.04,.04,.05),h=-.0010)
    if side in ('left','right'):
        d=np.hypot(a,b-.30); lay(st,step(.052-d)*(.5+.5*np.sign(np.sin(a*900)*np.sin(b*900))),color=(.10,.10,.11),h=-.0008,rough=.8); lay(st,line(d-.055,.0060),color=(.50,.50,.52),h=.0020)
        q=box_(a-(.18 if side=='left' else -.18),b,.027,v-.06); lay(st,step(q),color=(.22,.22,.24),h=.0018,rough=.95)
    # grey rubs, longer than high, where skis, boots and shovels touched it, and dirt that dried toward its foot
    y=P[:,1]; rub=grit(P*[.22,2.6,1.],.045,seed+3,4); wide=grit(P,.42,seed+5); m=np.clip((rub+.75*wide-.85)*1.5,0,1)*(.8 if side!='top' else .5); lay(st,m,color=(.70,.71,.74),h=0,rough=.62); lay(st,np.clip((.34-y)/.34,0,1)**1.5*np.clip(.45+.8*grit(P*[1,.5,1],.13,seed+8),0,1)*.55,color=(.74,.73,.71),rough=.60)
    fine=grit(P,.012,seed+9); z+=.00006*fine; r[:]=np.clip(r+.05*wide+.03*fine,.25,1); C*=(1+.030*wide)[:,None]; return np.clip(C,.02,1),z,r
SIZE=1536; DENSE=dict(front=420.,top=420.,back=258.,right=350.,left=350.); GAP=8
def places():
    """where each panel of each mat stands on the sheet (pixels): x, y, width, height"""
    out={}
    for k in (0,1):
        y0=k*SIZE//2+GAP; w={s:[2*(h+ARC)*DENSE[s] for h in half(s)] for s in SEEN}; x1=GAP*2+w['front'][0]; y1=y0+w['back'][1]+GAP; out[k]=dict(front=(GAP,y0+w['top'][1]+GAP,*w['front']),top=(GAP,y0,*w['top']),back=(x1,y0,*w['back']),right=(x1,y1,*w['right']),left=(x1+w['right'][0]+GAP,y1,*w['left']))
    assert all(x+w<SIZE and y+h<(k+1)*SIZE//2 for k,o in out.items() for x,y,w,h in o.values()); return out
def light(X,k,where):
    """what the game draws: few faces, whose lines follow the seams"""
    n=dict(front=(6,3),top=(6,1),back=(6,3),right=(1,3),left=(1,3)); P,N,F,uv,panel=[],[],[],[],[]; c=0
    for s in SEEN:
        l=[np.r_[-h-ARC,np.linspace(-h,h,m+1),h+ARC] for h,m in zip(half(s),n[s])]; a,b=np.meshgrid(*l,indexing='ij'); q=Panel(X[s],s).at(a,b); soft=Panel(np.stack([nd.gaussian_filter(X[s][...,i],2.2,mode='nearest') for i in range(3)],-1),s).at(a,b); inner=np.zeros(a.shape,bool); inner[2:-2,2:-2]=True; q=np.where(inner[...,None],soft,q); i=np.arange(a.size).reshape(a.shape)+c; f=np.stack([i[:-1,:-1],i[1:,:-1],i[1:,1:],i[:-1,1:]],-1); odd=(np.add.outer(np.arange(f.shape[0]),np.arange(f.shape[1]))%2==1)[...,None]
        F.append(np.where(odd[...,None],np.stack([f[...,[0,1,2]],f[...,[0,2,3]]],-2),np.stack([f[...,[0,1,3]],f[...,[1,2,3]]],-2)).reshape(-1,3)); x,y,w,h=where[s]; t=np.stack([a/l[0][-1],b/l[1][-1]],-1)*.5+.5; P.append(q.reshape(-1,3)); uv.append(np.stack([x+t[...,0]*w,y+(1-t[...,1])*h],-1).reshape(-1,2)); panel.append(np.stack([t[...,0],(SEEN.index(s)+.1+.8*t[...,1])/len(SEEN)],-1).reshape(-1,2)); c+=a.size
    P,F,uv,panel=np.vstack(P),np.vstack(F),np.vstack(uv),np.vstack(panel); N=grow(P,F)
    # the hem turns under the mat: what is seen of it goes on straight down
    foot=P[:,1]<.03; ways=np.array([dict(front=(0,0,1),top=(0,1,0),back=(0,0,-1),right=(1,0,0),left=(-1,0,0))[s] for s in SEEN],float)[(panel[:,1]*len(SEEN)).astype(int)]; N=np.where(foot[:,None],unit(N*(1,0,1)+.6*ways),N)
    return dict(P=P,F=F,N=N,uv=uv,panel=panel)
def bake(Xs,rays=160,near=.5):
    """each texel gets the lie of the cover that hangs there, what is sewn on it and the shade of its folds, of the snow and of the next mats"""
    where=places(); L=[light(X,k,where[k]) for k,X in enumerate(Xs)]; color=np.ones((SIZE,SIZE,3),np.float32); normal=np.zeros((SIZE,SIZE,3),np.float32); normal[...,2]=1; orm=np.zeros((SIZE,SIZE,3),np.float32); known=np.zeros((SIZE,SIZE),bool); way=unit(np.random.default_rng(5).normal(size=(rays,3)))
    for k,(X,q) in enumerate(zip(Xs,L)):
        fine=mesh(lambda side,j: np.linspace(-1,1,Xs[k][side].shape[j])*(half(side)[j]+ARC)); V=np.zeros_like(fine[0]); [V.__setitem__(fine[2][s],X[s]) for s in SIDES]; sc=o3d.t.geometry.RaycastingScene(); [sc.add_triangles(o3d.core.Tensor((V+[d*(LONG+.012),0,0]).astype(np.float32)),o3d.core.Tensor(fine[1].astype(np.uint32))) for d in (-1,0,1)]
        g=np.array([(-9,.05,-9),(-9,.05,9),(9,.05,9),(9,.05,-9)],np.float32); sc.add_triangles(o3d.core.Tensor(g),o3d.core.Tensor(np.array([(0,1,2),(0,2,3)],np.uint32)))
        tri,w=raster(q['uv'],q['F'],SIZE); m=tri>=0; ys,xs=np.nonzero(m); t=tri[m]; n0=unit(np.einsum('nk,nkj->nj',w[m],q['N'][q['F'][t]])); Tu,Bv=tangent(q['P'],q['uv']/SIZE,q['F']); gu,gv=screenframe(Tu[t],Bv[t],n0); Y=np.zeros_like(n0); n1=n0.copy()
        for s in SEEN:
            x,y,W,H=where[k][s]; i=np.arange(int(x)-2,int(x+W)+4); j=np.arange(int(y)-2,int(y+H)+4); p=Panel(X[s],s); a,b=np.meshgrid(((i+.5-x)/W*2-1)*p.h[0],(1-(j+.5-y)/H*2)*p.h[1],indexing='ij'); ca,cb=np.clip(a,-p.h[0],p.h[0]),np.clip(b,-p.h[1],p.h[1]); paint.PX[0]=1.1/DENSE[s]; C,z,r=coat(s,ca,cb,k); A=p.at(ca,cb)
            # the relief stands on the cover, across it. Beyond a seam the lie of the last thread goes on
            def lie(A): d=[np.gradient(A,axis=c) for c in (0,1)]; c=-np.cross(d[0],d[1]); c[:3]=c[3]; c[-4:]=c[-5]; c[:,:3]=c[:,3:4]; c[:,-4:]=c[:,-5:-4]; return unit(c)
            N=lie(A); A=A+N*z.reshape(a.shape)[...,None]; N=lie(A); here=(xs>=i[0])&(xs<=i[-1])&(ys>=j[0])&(ys<=j[-1])&(np.searchsorted(np.cumsum([(np.array(q['panel'][q['F'][:,0],1]*len(SEEN)).astype(int)==c).sum() for c in range(len(SEEN))]),t,side='right')==SEEN.index(s)); u,v=xs[here]-i[0],ys[here]-j[0]; Y[here]=A[u,v]; n1[here]=N[u,v]; color[ys[here],xs[here]]=C.reshape(*a.shape,3)[u,v]; orm[ys[here],xs[here],1]=r.reshape(a.shape)[u,v]
        vis,tot=np.zeros(len(t)),np.zeros(len(t)); o=Y+n1*.004
        for d in way:
            c=n1@d; f=c>.02; hit=sc.cast_rays(o3d.core.Tensor(np.c_[o[f],np.broadcast_to(d,(f.sum(),3))].astype(np.float32)))['t_hit'].numpy(); up=1+.45*d[1]; vis[f]+=np.where(np.isfinite(hit),np.clip(hit/near,0,1)**.7,1.)*c[f]*up; tot[f]+=c[f]*up
        orm[ys,xs,0]=np.clip(vis/np.maximum(tot,1e-6),.10,1); a11,a12,a22=(gu*gu).sum(1),(gu*gv).sum(1),(gv*gv).sum(1); r1,r2=(n1*gu).sum(1),(n1*gv).sum(1); de=np.maximum(a11*a22-a12*a12,1e-3); l=np.stack([(r1*a22-r2*a12)/de,(r2*a11-r1*a12)/de],1); e=np.linalg.norm(l,axis=1); l*=np.where(e>.92,.92/np.maximum(e,1e-9),1.)[:,None]; normal[ys,xs]=np.c_[l,np.sqrt(np.maximum(1-(l*l).sum(1),0))]; known|=m
    fill=nd.distance_transform_edt(~known,return_distances=False,return_indices=True); soft=nd.gaussian_filter(known.astype(np.float32),1.1); a=nd.gaussian_filter(np.where(known,orm[...,0],0),1.1)/np.maximum(soft,1e-6); orm[...,0]=np.where(known,a,0); return L,dict(color=color[fill[0],fill[1]],normal=normal[fill[0],fill[1]],orm=orm[fill[0],fill[1]])
def made(seed):
    """simulated once: again only if the code changes"""
    f='mat-%d-%s.pkl'%(seed,hashlib.md5((open(__file__).read().split('class Panel')[0]+open(os.path.join(HERE,'../people/cloth.py')).read()).encode()).hexdigest()[:10])
    if not os.path.exists(f): pickle.dump(cover(seed),open(f,'wb'))
    return pickle.load(open(f,'rb'))
def write(L,tex,out):
    from glb import File; f=File('scripts/start/mats.py','Made for this game.'); n=lambda v:(np.clip(v,0,1)*255+.5).astype(np.uint8); small=lambda v: v.reshape(SIZE//2,2,SIZE//2,2,3).mean((1,3))
    for k,q in enumerate(L): f.mesh(f'mat {k}',q['P'],q['F'],q['N'],q['uv']/SIZE,0,small=False,uv1=q['panel'])
    c=f.pic(n(small(tex['color'])**(1/2.2)),88); l=f.pic(n(tex['normal']*.5+.5),88); o=f.pic(n(small(tex['orm'])),86); tx=lambda i: dict(extensions=dict(EXT_texture_webp=dict(source=i)),sampler=0)
    f.save(out,[dict(name='safety mats',pbrMetallicRoughness=dict(baseColorTexture=dict(index=0),metallicRoughnessTexture=dict(index=2),metallicFactor=0.,roughnessFactor=1.),normalTexture=dict(index=1),occlusionTexture=dict(index=2))],[tx(c),tx(l),tx(o)]); print(out,os.path.getsize(out),'bytes',[len(q['F']) for q in L],'triangles')
if __name__=='__main__':
    t0=time.time(); out=sys.argv[1] if len(sys.argv)>1 else 'out'; os.makedirs(out,exist_ok=True)
    with Pool(2) as p: Xs=list(p.map(made,(3,8)))
    print('covers',round(time.time()-t0),'s',flush=True); L,tex=bake(Xs,int(os.environ.get('RAYS',160))); pickle.dump(dict(L=L,tex=tex),open('mats.pkl','wb')); print('sheet',round(time.time()-t0),'s',flush=True); write(L,tex,out+'/mats.glb')
