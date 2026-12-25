"""cloths.py : the cloths of the start house. Jackets, bags and the cover of the timing desk are cut, then hang or fall by the same simulation as the clothes of the people (scripts/people/cloth.py)."""
import os,sys; sys.path.insert(0,os.path.join(os.path.dirname(os.path.abspath(__file__)),'../people'))
import numpy as np; from field import *; from meshcut import clip as slice_; from wear import jacket,joint; from cloth import wear as drape,edges,inward,rims,loops; import paint
unit=lambda a: a/np.maximum(np.linalg.norm(a,axis=-1,keepdims=True),1e-12)
def opened(P,F,lab,mid,y0):
    """the zip of a jacket undone from the collar down to y0: the cloth is cut along the middle of its front"""
    P=P.copy(); front=P[:,2]>mid(P[:,1]); near=front&(np.abs(P[:,0])<.0055)&(P[:,1]>y0); P[near,0]=0; one=np.eye(lab.max()+1)[lab]; go=front[F].all(1)&(P[F][...,1]>y0-.02).any(1); Ps,Fs,Ls,side=[P],[F[~go]],[one],[np.zeros(len(P))]; at=len(P)
    for s in (1,-1):
        d=P[:,0]*s; d=np.where(np.abs(d)<1e-6,1e-9,d); f,(p,l)=slice_(F[go],d,[P,one]); Ps.append(p); Fs.append(f+at); Ls.append(l); side.append(np.full(len(p),float(s))); at+=len(p)
    P,L,side=np.vstack(Ps),np.vstack(Ls),np.concatenate(side); F=np.vstack(Fs); cut=(np.abs(P[:,0])<1e-5)&(P[:,1]>y0)&(P[:,2]>mid(P[:,1])); key=np.c_[np.round(P/2e-5),np.where(cut,side,0)].astype(np.int64); _,first,inv=np.unique(key,axis=0,return_index=True,return_inverse=True); F=inv.reshape(-1)[F]; F=F[(F[:,0]!=F[:,1])&(F[:,1]!=F[:,2])&(F[:,0]!=F[:,2])]; u,i=np.unique(F,return_inverse=True); return P[first][u],i.reshape(-1,3),L[first][u].argmax(1)
def hanger(n0,k=1.):
    """a coat hanger: shape for the simulation, in the frame of the jacket"""
    c=n0+np.array([0,-.030,-.012])*k; e=[c+np.array([s*.205,-.062,.004])*k for s in (1,-1)]; m=[c+np.array([s*.09,-.016,0])*k for s in (1,-1)]; return c,m,e
def hung(b,on='hanger',down=None,kb=.35,press=0.,steps=3200,slack=1.,self_=.013,seed=0,skin=.006,**cutting):
    """a jacket cut around a body, then left to hang against a wall behind it. down: how far its zip is undone (m from the ground, body standing)"""
    J=jacket(b,**cutting); P,F,lab=J['P'],J['F'],J['lab']; k=joint(b,'Head')[1]/1.587; n0=joint(b,'Neck'); y=np.linspace(.6,1.7,45); m=np.array([(lambda q:(q.min()+q.max())/2 if len(q) else np.nan)(P[(np.abs(P[:,1]-v)<.03)&(np.abs(P[:,0])<.1),2]) for v in y]); ok=np.isfinite(m); mid=lambda v:np.interp(v,y[ok],m[ok])
    if down is not None: P,F,lab=opened(P,F,lab,mid,down)
    back=P[(lab==3)&(np.abs(P[:,0])<.03)&(P[:,2]<n0[2])]; hold=np.zeros(len(P)); g=Grid([-.72,.2,-.40],[.72,1.95,.42],.0085)
    if on=='hanger':
        c,m_,e=hanger(n0,k); bar=np.minimum.reduce([seg(g,c,m_[0],.011,.013),seg(g,c,m_[1],.011,.013),seg(g,m_[0],e[0],.013,.019),seg(g,m_[1],e[1],.013,.019)]); wall=c[2]-.085; at=c+[0,.075,0]
    else:
        at=np.array([0,back[:,1].max()-.030,back[:,2].min()+.003]); wall=at[2]-.030; hold=np.where((np.abs(P[:,0])<.030)&(np.abs(P[:,1]-at[1]+4*P[:,0]**2)<.010)&(P[:,2]<n0[2]),1.,0.); bar=np.full(g.n,1.,np.float32)
    f=np.minimum(np.broadcast_to(bar,g.n),np.broadcast_to(g.z-wall,g.n)).astype(np.float32); stiff=np.where(lab==3,kb*2,kb); x=drape(P,F,P.copy(),(g,f),lambda m,d:np.full(len(m),slack),hold,skin=skin,kb=stiff,kc=.7,steps=steps,self_=self_,mu=.45,press=press,seed=seed); return dict(P=x,F=F,lab=lab,R=P,W=np.zeros((len(P),1)),at=at,wall=wall,hem=P[:,1].min()/k,b=b)
def lumps(p,s,seed):
    """soft noise, bumps about s metres wide"""
    return paint.noise(p,s,seed)
class Bag:
    """a racer's pack: as it is sewn (flat faces, round edges, a big pocket in front), then filled with boots, a helmet and clothes, and set down"""
    def __init__(s,w=.36,h=.62,d=.27,full=.95,slack=1.012,seed=0,fine=.0095,steps=2600):
        s.w,s.h,s.d=w,h,d; g=Grid([-w/2-.07,-.06,-d/2-.07],[w/2+.07,h+.07,d/2+.13],.005); s.top=lambda y: np.clip(y/h,0,1)**2
        kx,kz=1-.12*s.top(g.y),1-.22*s.top(g.y); q=lambda r,c,b: np.sqrt(sum(np.maximum(np.abs(v-o)-(e-r),0)**2 for v,o,e in zip((g.x/kx,g.y,g.z/kz),c,b)))+np.minimum(np.maximum(np.maximum(np.abs(g.x/kx-c[0])-(b[0]-r),np.abs(g.y-c[1])-(b[1]-r)),np.abs(g.z/kz-c[2])-(b[2]-r)),0)-r
        body=q(.050,(0,h/2,0),(w/2,h/2,d/2)); s.pz=d/2+.012; pocket=q(.038,(0,h*.31,s.pz),(w*.39,h*.235,.055)); f=smooth(np.broadcast_to(union(body,pocket,.012),g.n).astype(np.float32),g.h,.003); G=Grid(g.lo,g.lo+(np.array(g.n)-1)*g.h,fine); P,Q=nets(G,g.at(f,G.points().reshape(-1,3)).reshape(G.n).astype(np.float32),8); F=tri(Q)
        # what is inside: smaller than the bag, uneven, and it does not reach the top
        X=g.points(); rng=np.random.default_rng(seed); o=rng.uniform(-9,9,3); n=lumps(X.reshape(-1,3)*[1,.8,1]+o,.17,seed).reshape(g.n); top=h*full; load=union(np.broadcast_to(q(.055,(0,top/2-.004,0),(w/2-.016,top/2,d/2-.016)),g.n),ball(g,[rng.uniform(-.03,.03),top-.105,rng.uniform(-.01,.02)],[.125,.135,.115]),.05)-.010*n; load=np.minimum(load,np.broadcast_to(q(.030,(0,h*.27,s.pz-.012),(w*.35,h*.18,.040)),g.n)-.006*n); f2=np.minimum(load,np.broadcast_to(g.y,g.n)).astype(np.float32)
        band=lambda y: np.minimum(np.abs(y-h*.30),np.abs(y-h*.66))
        def scale(m,u): flat=1-np.abs(u[:,1]); return slack*np.where((band(m[:,1])<.012)&(m[:,2]<d/2-.02),1-.10*flat,1.)
        s.P=drape(P,F,P+[0,.004,0],(g,f2),scale,np.zeros(len(P)),skin=.003,kb=.95,kc=.95,grav=3.,press=3.,steps=steps,self_=.010,mu=.6,seed=seed); s.F=F; s.R=P
    def coat(s,R,number=None,accent=(0,0,1)):
        """fabric, zips, straps and words at any place R of the sewn bag"""
        n=len(R); C=np.full((n,3),.80); T=np.tile([1.,0,0],(n,1)); z=np.zeros(n); r=np.full(n,.62); st=(C,T,z,r); w,h,d=s.w,s.h,s.d; k=s.top(R[:,1]); x,y,v=R[:,0]/(1-.12*k),R[:,1],R[:,2]/(1-.22*k); lay,line,step=paint.lay,paint.line,paint.step; DARK=(.040,.042,.048); OWN=(0,0,0)
        side=np.abs(x)/(w/2)>np.abs(v)/(d/2)*1.02; pocket=(v>d/2+.012)|((v>d/2-.004)&(np.abs(x)<w*.40)&(y<h*.56)&(y>h*.06)); front=(v>0)&~side; back=(v<0)&~side
        lay(st,side*1.,color=DARK,tint=OWN,rough=.8); lay(st,back*1.,color=DARK,tint=OWN,rough=.85); lay(st,step(.075-y),color=(.030,.031,.035),tint=OWN,rough=.85); lay(st,line(y-.075,.0016),color=(.2,.2,.2),h=-.0012)
        # piping where the panels meet
        e=(np.abs(x)/(w/2)-np.abs(v)/(d/2)*1.02)*w*.35; lay(st,line(e,.0040)*(y>.075)*(y<h-.03)*~pocket,color=(.62,.62,.62),tint=OWN,h=.0020); lay(st,line(np.abs(e)-.0065,.0010)*(y>.075)*~pocket,h=-.0010)
        # the zip that opens the bag: up one side, over the top, down the other
        u=np.maximum(np.abs(x)-(w/2-.050),0); a=np.maximum(np.abs(x)-(w/2-.095),0); b_=np.maximum(y-(h-.135),0); ring=np.hypot(a,b_)-.045; ring=np.where((y>h-.135)|(np.abs(x)>w/2-.095),ring,-1.); m=front&~pocket&(y>h*.50); lay(st,line(ring,.011,.004)*m,color=DARK,tint=OWN,h=.0012); lay(st,line(ring,.0032)*m,color=(.34,.34,.35),tint=OWN,h=-.0010,rough=.35)
        # the pocket: a zip along its top, a band of the second colour, the words
        py=h*.485; q=pocket&(np.abs(x)<w*.35); lay(st,line(y-py,.010,.004)*q,color=DARK,tint=OWN,h=.0012); lay(st,line(y-py,.0030)*q,color=(.34,.34,.35),tint=OWN,h=-.0010,rough=.35); lay(st,line(y-h*.150,.014)*pocket,color=(.82,.82,.82),tint=accent); [lay(st,line(y-h*.150-i*.0185,.0022)*pocket,color=(.80,.80,.80),tint=OWN) for i in (1,-1)]
        def words(t,cx,cy,hh,where,wide,face='700-normal'):
            im=paint.words(t,face); f=min(hh/120.,wide/im.shape[1]); lay(st,paint.nd_.map_coordinates(im,[(cy-y)/f+im.shape[0]/2,(x-cx)/f+im.shape[1]/2],order=1,mode='constant')*where,color=(.84,.84,.84),tint=OWN,h=.0004,rough=.5)
        words('ALPINE SKI PRO',0,h*.325,.034,pocket*1.,w*.62); number and words(str(number),0,(h*.56+h-.101)/2,.066,(front&~pocket)*1.,.12)
        # webbing around it, with its buckles
        for yy in (h*.30,h*.66): m=line(y-yy,.0100)*(v<d/2-.012)*~pocket; lay(st,m,color=(.028,.029,.032),tint=OWN,h=.0022,rough=.75); lay(st,line(y-yy,.019)*(np.abs(v-.045)<.021)*side,color=(.022,.022,.024),tint=OWN,h=.0055,rough=.35)
        return st
def cover(w=1.29,d=.70,h=1.005,low=.30,fine=.017,steps=4200,seed=0):
    """the cloth of a table: a rectangle that falls around it nearly down to the ground"""
    a,b=w/2+h-low,d/2+h-low; nx,nz=int(2*a/fine)+1,int(2*b/fine)+1; X,Z=np.meshgrid(np.linspace(-a,a,nx),np.linspace(-b,b,nz),indexing='ij'); R=np.stack([X.ravel(),np.zeros(X.size),Z.ravel()],1); i=np.arange(X.size).reshape(nx,nz); Q=np.stack([i[:-1,:-1],i[:-1,1:],i[1:,1:],i[1:,:-1]],-1).reshape(-1,4); F=np.where(((np.arange(len(Q))%(nz-1)+np.arange(len(Q))//(nz-1))%2==0)[:,None,None],np.stack([Q[:,[0,1,2]],Q[:,[0,2,3]]],1),np.stack([Q[:,[0,1,3]],Q[:,[1,2,3]]],1)).reshape(-1,3)
    g=Grid([-a-.02,-.06,-b-.02],[a+.02,h+.10,b+.02],.014); f=np.minimum(box(g,[0,h/2-.1,0],[w/2,h/2+.1,d/2],.012),np.broadcast_to(g.y,g.n)).astype(np.float32); x0=R+[0,h+.008,0]; rng=np.random.default_rng(seed); out=np.maximum(np.abs(R[:,0])-w/2,np.abs(R[:,2])-d/2); x0[:,1]-=np.maximum(out,0)*.25; hold=np.where(out<-.03,1.,0.); x=drape(R,F,x0,(g,f),lambda m,u:np.ones(len(m)),hold,skin=.004,kb=.12,kc=.6,steps=steps,self_=.013,mu=.35,seed=seed); return dict(P=x,F=F,R=R,size=(w,d,h,a,b))
def garment(q,look,tints,second=(0,0,1),levels=2,text='TEAM'):
    """a hung jacket in full detail: seams, zips and quilting follow the cloth as it was cut (as finish.fine does for the people)"""
    from finish import painted; b,F0=q['b'],q['F']; P0=paint.even(q['P'],F0,2 if look=='quilt' else 1,.4); lab=np.eye(4)[np.minimum(q['lab'],3)]; P,F,(R,L,D,N)=paint.dense(P0,F0,[q['R'],lab,inward(P0,F0),paint.vn(paint.even(P0,F0,6,.5),F0)],levels); N=unit(N); paint.PX[0]=.0045; hem=q['hem']; (C,T,z,r),c=painted('jacket',b,look,text,second,hem,R,L); t=np.array(tints,float)
    dye=lambda C,T: C*(1-T.sum(1,keepdims=True)+T@t); P2=P+N*z[:,None]; N2=paint.vn(P2,F); P3,F3,src=rims(P2,F,N2,D); S3=rims(P+N*float(np.median(z)),F,N2,D)[0]; from scipy.spatial import cKDTree; ring=np.concatenate(loops(F)); edge=np.clip(cKDTree(S3[ring]).query(S3)[0]/.022,0,1); inner=np.arange(len(P3))>=len(P2); [q.__setitem__(inner,(q-N2[src]*.0045)[inner]) for q in (S3,P3)]; C=dye(C,T)[src].copy(); C[inner]*=.55
    def again(R,L): a=painted('jacket',b,look,text,second,hem,R,L,c)[0]; return dye(a[0],a[1]),np.zeros_like(a[1]),a[2],a[3]
    out=dict(P=P3,F=F3,C=C,T=np.zeros_like(C),Ro=r[src],R=R[src]+P3-P2[src],S=S3,edge=edge,X0=P[src],Rr=R[src],L=L[src],N0=N[src],inner=inner.astype(float),again=again); return out
def lining(jacket,color,opened,seed=0):
    """the other side of a jacket, seen where it hangs open: a smooth lining, quilted at its edges by the zip"""
    from coat import Coat
    def keep(R,L): body=L[:,0]+L[:,3]>.5; return body if opened else body&(R[:,1]>R[:,1].max()-.16)
    return dict(kind='back',of=jacket,off=.0065,dens=.36,keep=keep,coat=lambda at: Coat(at,color,.50).grain(.05,.08,.05,seed,.0004).done())
def fabric(P0,F0,R0,coat,levels=2,smooth_=1):
    """any other cloth in full detail. coat(R) answers colour, tints, relief and roughness"""
    q=paint.even(P0,F0,smooth_,.4); P,F,(R,N)=paint.dense(q,F0,[R0,paint.vn(paint.even(q,F0,4,.5),F0)],levels); N=unit(N); paint.PX[0]=.0045; C,T,z,r=coat(R); P2=P+N*z[:,None]
    def again(R,L): return coat(R)
    return dict(P=P2,F=F,C=C,T=T,Ro=r,R=R,S=P+N*float(np.median(z)),edge=np.ones(len(P)),X0=P,Rr=R,L=np.zeros((len(P),1)),N0=N,inner=np.zeros(len(P)),again=again)
