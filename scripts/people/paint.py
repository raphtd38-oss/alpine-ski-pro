"""paint.py : cuts, seams, zips, quilting and knit of the clothes. Each function gets the places of the cloth as it was cut (metres, one size) and answers: colour, share of the tints, relief (m), roughness."""
import numpy as np; from wear import joint; from cloth import edges
def mids(F,n):
    e=np.sort(np.vstack([F[:,[0,1]],F[:,[1,2]],F[:,[2,0]]]),1); u,i=np.unique(e,axis=0,return_inverse=True); i=i.reshape(-1); m=n+i.reshape(3,-1).T; return u,np.vstack([np.c_[F[:,0],m[:,0],m[:,2]],np.c_[F[:,1],m[:,1],m[:,0]],np.c_[F[:,2],m[:,2],m[:,1]],m])
def vn(v,f):
    N=np.zeros_like(v); c=np.cross(v[f[:,1]]-v[f[:,0]],v[f[:,2]]-v[f[:,0]]); [np.add.at(N,f[:,q],c) for q in range(3)]; return N/np.maximum(np.linalg.norm(N,axis=1),1e-12)[:,None]
def even(P,F,n=2,a=.5):
    """smooths a surface; the edge of an opening is smoothed along itself, or it would be drawn in and frayed"""
    e=np.sort(np.vstack([F[:,[0,1]],F[:,[1,2]],F[:,[2,0]]]),1); E,times=np.unique(e,axis=0,return_counts=True); rim=np.zeros(len(P),bool); B=E[times==1]; rim[B.ravel()]=True; E=np.vstack([E[~rim[E].any(1)],B,E[rim[E].sum(1)==1]]); one=rim[E].sum(1)==1
    for _ in range(n):
        m=np.zeros_like(P); c=np.zeros(len(P))
        for i,j in ((0,1),(1,0)): ok=~(one&rim[E[:,i]]); np.add.at(m,E[ok,i],P[E[ok,j]]); np.add.at(c,E[ok,i],1)
        P=P+a*(m/np.maximum(c,1)[:,None]-P)*(c>0)[:,None]
    return P
def dense(P,F,attrs,levels,a=.75):
    """finer cloth: new points on the round that the coarse corners tell; attrs follow in a straight line"""
    n=vn(P,F)
    for _ in range(levels):
        u,F2=mids(F,len(P)); m=(P[u[:,0]]+P[u[:,1]])/2; q=[m-((m-P[u[:,c]])*n[u[:,c]]).sum(1)[:,None]*n[u[:,c]] for c in (0,1)]; x=m*(1-a)+a*(q[0]+q[1])/2; nn=n[u[:,0]]+n[u[:,1]]; nn/=np.maximum(np.linalg.norm(nn,axis=1),1e-9)[:,None]; P=np.vstack([P,x]); n=np.vstack([n,nn]); attrs=[np.concatenate([t,(t[u[:,0]]+t[u[:,1]])/2]) for t in attrs]; F=F2
    return P,F,attrs
def noise(p,s,seed=0):
    """soft noise, -1 to 1, bumps s metres wide"""
    r=np.random.default_rng(seed); o=np.zeros(len(p))
    for k in range(7): d=r.normal(size=3); d/=np.linalg.norm(d); f=r.uniform(.7,1.6); o+=np.sin(2*np.pi*f*(p@d)/s+r.uniform(0,6.28)+1.3*np.sin(2*np.pi*.6*(p@np.roll(d,1))/s+r.uniform(0,6.28)))
    return o/7*1.6
PX=[.0012]
def line(d,w,soft=.0012):
    """the share of a texel that a line w metres wide on each side covers"""
    q=max(soft,PX[0]); d=np.abs(d); return np.clip(np.minimum(d+q/2,w)-np.maximum(d-q/2,-w),0,q)/q
def step(d,soft=.0012): return np.clip(d/max(soft,PX[0])+.5,0,1)
def segment(x,y,a,b):
    a,b=np.array(a),np.array(b); u=b-a; L=np.hypot(*u); u=u/L; t=(x-a[0])*u[0]+(y-a[1])*u[1]; return np.where(t<0,np.hypot(x-a[0],y-a[1]),np.where(t>L,np.hypot(x-b[0],y-b[1]),np.abs((x-a[0])*u[1]-(y-a[1])*u[0]))),t/L
class Cloth:
    """places on a jacket: x, y, front or back, along and around the sleeves, all in one size"""
    def __init__(s,b,R,lab,hem,like=None):
        k=s.k=joint(b,'Head')[1]/1.587; s.n=len(R); s.x=R[:,0]/k; s.y=R[:,1]/k; s.hem=hem; s.lab=lab; z=R[:,2]/k; s.z=z; y0=np.linspace(.6,1.6,41)
        if like is None:
            cut=[z[(np.abs(s.y-q)<.03)&(np.abs(s.x)<.10)] for q in y0]; m=np.array([(c.min()+c.max())/2 if len(c) else np.nan for c in cut]); ok=np.isfinite(m); s.spine=(y0[ok],m[ok])
        else: s.spine=like.spine
        s.mid=np.interp(s.y,*s.spine); s.front=z>s.mid; s.t=np.full(s.n,-1.); s.a=np.zeros(s.n); s.arm=np.maximum(lab==1,lab==2) if lab.ndim==1 else lab[:,1]+lab[:,2]>.5
        for q,sg in (('L',1),('R',-1)):
            a,w=joint(b,q+' UpperArm')/k,joint(b,q+' Hand')/k; u=(w-a)/np.linalg.norm(w-a); s.len=np.linalg.norm(w-a); m=(R[:,0]*sg>0)&s.arm; p=R[m]/k-a; s.t[m]=p@u; up=np.array([sg*.5,1,0]); up=up-(up@u)*u; up/=np.linalg.norm(up); fr=np.cross(u,up)*sg; s.a[m]=np.arctan2(p@fr*np.sign(fr[2]),p@up)
    def out(s): return np.full((s.n,3),.80),np.tile([1.,0,0],(s.n,1)),np.zeros(s.n),np.full(s.n,.62)
def lay(st,m,color=None,tint=None,h=0.,rough=None):
    """one more layer where m: colour, tint, relief"""
    c,t,z,r=st; m=np.clip(m,0,1); 
    if color is not None: c[:]=c*(1-m[:,None])+np.asarray(color)*m[:,None]
    if tint is not None: t[:]=t*(1-m[:,None])+np.asarray(tint,float)*m[:,None]
    if rough is not None: r[:]=r*(1-m)+rough*m
    z+=h*m
DARK=(.045,.047,.052); OWN=(0,0,0); MAIN=(1,0,0); SECOND=(0,0,1)
def zipper(st,d,w=.0045,flap=.012):
    lay(st,line(d,flap,.004),h=.0016); lay(st,line(np.abs(d)-flap,.0010,.0008),color=(.45,.45,.45),h=-.0012); lay(st,line(d,w),color=DARK,tint=OWN,h=-.0022,rough=.4)
def shell(c,second=SECOND,yoke=True,stripe=True,seed=0):
    """a ski jacket: yoke, front zip, slanting pockets, chest pocket, cuffs and hem"""
    st=c.out(); T=~c.arm; f=c.front&T; b=~c.front&T; ax=np.abs(c.x)
    if yoke:
        yf=1.335-.30*np.clip(ax-.02,0,.3); m=np.where(c.front,step(c.y-yf),step(c.y-1.318-.12*np.clip(ax,0,.2)))*T; lay(st,m,tint=second); d=np.where(c.front,c.y-yf,c.y-1.318-.12*np.clip(ax,0,.2)); lay(st,line(d,.0012)*T,color=(.45,.45,.45),h=-.0016); lay(st,line(d+.007,.0009)*T,color=(.6,.6,.6),h=-.0006)
        m=step(.055-c.t)*c.arm; lay(st,m,tint=second); lay(st,line(c.t-.055,.0012)*c.arm,color=(.45,.45,.45),h=-.0016)
    for q in (1,-1):
        d,t=segment(c.x*q,c.y,(.105,1.115),(.150,.955)); lay(st,line(d,.013,.004)*f,h=.0018); lay(st,line(d,.0040)*f,color=DARK,tint=OWN,h=-.002); lay(st,(np.hypot(c.x*q-.108,c.y-1.100)<.006)*f*1.,color=(.5,.5,.5),tint=OWN,h=.002)
        lay(st,line(ax-.118+.10*np.clip(c.y-1.0,0,.4),.0011)*b,color=(.5,.5,.5),h=-.0014)
    d,t=segment(c.x,c.y,(.050,1.262),(.128,1.225)); lay(st,line(d,.010,.004)*f,h=.0014); lay(st,line(d,.0036)*f,color=DARK,tint=OWN,h=-.0018)
    if stripe: m=line(c.a-.15,.17,.04)*c.arm*step(c.t-.055); lay(st,m,tint=second); [lay(st,line(c.a-.15-q*.17,.012,.01)*c.arm*step(c.t-.055),color=(.5,.5,.5),h=-.0012) for q in (1,-1)]
    e=c.len-.052; lay(st,step(c.t-e)*c.arm,color=DARK,tint=OWN,h=.0014); lay(st,line(c.t-e,.0014)*c.arm,color=(.03,.03,.03),h=-.002); lay(st,line(c.t-e-.026,.014)*(np.abs(c.a-1.1)<.55)*c.arm,color=(.10,.10,.11),tint=OWN,h=.0022)
    lay(st,line(c.y-c.hem-.036,.0013)*T,color=(.45,.45,.45),h=-.0018); zipper(st,np.where(f|(c.lab_collar&(c.z>c.mid)),c.x,1.)); lay(st,line(np.abs(c.y-1.40)*0+1,0)*0)
    return st
def quilt(c,s=.078,deep=.0075,second=OWN,seed=1):
    """a down jacket: rows of down between seams"""
    st=c.out(); T=~c.arm; p=np.c_[c.x,c.y,c.z]; u=np.where(c.arm,(c.t+.02)/(s*.92),(c.y-c.hem-.045)/s+.10*np.sin(9*c.x+1.)*.2); w=np.abs(np.sin(np.pi*u)); on=np.where(c.arm,(c.t<c.len-.045)*1.,(c.y>c.hem+.045)*1.)*(~c.lab_collar); bulge=w**.55; st[2][:]+=on*deep*bulge; near=np.exp(-(w/.33)**2)*on; st[2][:]+=near*.0020*noise(p*[1,.32,1],.022,seed)+on*.0012*noise(p,.05,seed+3)*bulge; lay(st,np.clip(1-w/.10,0,1)*on*.55,color=(.34,.34,.34))
    e=c.len-.045; lay(st,step(c.t-e)*c.arm,color=(.55,.55,.55),h=-.002); lay(st,step(c.hem+.045-c.y)*T,color=(.62,.62,.62),h=-.001); r=np.where(c.arm,c.a*.05,np.arctan2(c.x,c.z-c.mid)*.16); rib=(step(c.t-e)*c.arm+step(c.hem+.045-c.y)*T); st[2][:]+=rib*.0011*np.sin(r*2*np.pi/.006)
    f=c.front&T
    for q in (1,-1): d,t=segment(c.x*q,c.y,(.112,1.09),(.150,.965)); lay(st,line(d,.0042)*f,color=DARK,tint=OWN,h=-.004)
    zipper(st,np.where(f|(c.lab_collar&(c.z>c.mid)),c.x,1.),flap=.015); return st
def breeches(b,R,lab,tint=(0,1,0),seed=0,low=.105):
    """ski trousers: side seam and zip, darts at the knee, a pocket on the thigh"""
    k=joint(b,'Head')[1]/1.587; n=len(R); st=(np.full((n,3),.80),np.tile(np.array(tint,float),(n,1)),np.zeros(n),np.full(n,.66)); y=R[:,1]/k
    for s,sg in (('L',1),('R',-1)):
        m=R[:,0]*sg>0; h,c,f=joint(b,s+' Thigh')/k,joint(b,s+' Calf')/k,joint(b,s+' Foot')/k; cx=np.interp(y,[f[1],c[1],h[1]],[f[0],c[0],h[0]]); cz=np.interp(y,[f[1],c[1],h[1]],[f[2],c[2],h[2]]); a=np.arctan2(R[:,2]/k-cz,(R[:,0]/k-cx)*sg); lay(st,line(a*.09,.0012)*m,color=(.4,.4,.4),h=-.0016); lay(st,line(a*.09,.0032)*m*(y<.36),color=DARK,tint=OWN,h=-.0010)
        for q in (.545,.455): lay(st,line(y-q-.012*np.cos(a-1.57),.0011)*m*(np.abs(a-1.57)<1.05),color=(.5,.5,.5),h=-.0016)
        x_=a*.095; box=(np.abs(x_-.035)<.045)*(np.abs(y-.66)<.075); edge=np.minimum(.045-np.abs(x_-.035),.075-np.abs(y-.66)); lay(st,(edge>0)*m*1.,h=.0026); lay(st,line(edge,.0012)*m,color=(.45,.45,.45),h=-.0012); lay(st,line(y-.700,.0013)*(np.abs(x_-.035)<.045)*m,color=(.4,.4,.4),h=-.0016)
        lay(st,step(low+.030-y)*m,color=(.35,.35,.35),h=.001); lay(st,(np.abs(a+2.6)<.8)*(y<low+.10)*m*1.,color=(.030,.030,.032),tint=OWN)
    return st
def knit(P,lab,c0,band=.0055,tint=(0,0,1)):
    """a knitted cap: ribs, turned-up edge, woollen ball"""
    n=len(P); st=(np.full((n,3),.80),np.tile(np.array(tint,float),(n,1)),np.zeros(n),np.full(n,.9)); a=np.arctan2(P[:,0]-c0[0],P[:,2]-c0[2]); r=np.hypot(P[:,0]-c0[0],P[:,2]-c0[2]); w=np.cos(a*84); on=np.clip(r/.05,0,1); m=lab!=2; st[2][:]+=m*on*.0011*w; c=.80*(1-.22*m*on*(.5-.5*w)); st[0][:]=c[:,None]; q=lab==2; st[2][:]+=q*.0055*noise(P,.010,5); st[0][q]*=(1+.10*noise(P[q],.008,7))[:,None]; return st
import os; from PIL import Image,ImageDraw,ImageFont; from scipy import ndimage as nd_
FONT=os.path.join(os.environ.get('RACER_FONTS') or os.path.join(os.path.dirname(os.path.abspath(__file__)),'../../node_modules/@fontsource/barlow-condensed/files'),'barlow-condensed-latin-%s.woff')
import functools
@functools.lru_cache(None)
def words(text,face='700-normal',h=120):
    f=ImageFont.truetype(FONT%face,int(h/.70)); b=f.getbbox(text); im=Image.new('L',(b[2]-b[0]+16,b[3]-b[1]+16)); ImageDraw.Draw(im).text((8-b[0],8-b[1]),text,font=f,fill=255); return np.asarray(im,float)/255
def stamp(c,st,text,cx,cy,h,front,color,tint=OWN,face='700-normal',relief=.0004,widest=None):
    """words printed on the torso, h the height of the capitals (m)"""
    im=words(text,face); s=h/120.; 
    if widest and im.shape[1]*s>widest: s=widest/im.shape[1]
    u=(c.x if front else -c.x); x=(u-cx)/s+im.shape[1]/2; y=(cy-c.y)/s+im.shape[0]/2; m=nd_.map_coordinates(im,[y,x],order=1,mode='constant')*((c.front if front else ~c.front)&~c.arm); lay(st,m,color=color,tint=tint,h=relief,rough=.5)
def team(c):
    """the jacket of a team: dark side panels, a band across the chest, the name of the event on the back"""
    st=shell(c,yoke=False,stripe=False); T=~c.arm; ax=np.abs(c.x); lay(st,step(ax-.128+.05*np.clip(1.2-c.y,-.1,.3))*T*(c.y<1.33),tint=SECOND); d=np.where(c.front,c.y-1.305+.10*ax,c.y-1.285); band=line(d,.030)*T*~c.lab_collar; lay(st,band,tint=SECOND); [lay(st,line(d-q*.034,.0026)*T*~c.lab_collar,color=(.82,.82,.82),tint=OWN) for q in (1,-1)]
    lay(st,line(c.t-.20,.045)*c.arm,tint=SECOND); [lay(st,line(c.t-.20-q*.049,.0026)*c.arm,color=(.82,.82,.82),tint=OWN) for q in (1,-1)]; zipper(st,np.where((c.front&T)|(c.lab_collar&(c.z>c.mid)),c.x,1.)); stamp(c,st,'ALPINE SKI PRO',0,1.222,.036,False,(.84,.84,.84),widest=.27); stamp(c,st,'TEAM',0,1.165,.030,False,(.84,.84,.84)); [stamp(c,st,w_,.078,y_,.019,True,(.84,.84,.84),widest=.092) for w_,y_ in (('ALPINE',1.383),('SKI PRO',1.357))]; return st
def vest(c,text):
    """a bib over the jacket, with the job of the one who wears it"""
    st=shell(c,yoke=False,stripe=False); T=~c.arm&~c.lab_collar; ax=np.abs(c.x); s=np.clip((c.y-1.30)/.14,0,1); wide=.172-.050*s; lo,hi=1.005,1.432; e=np.minimum(np.minimum(wide-ax,c.y-lo),hi-c.y); neck=np.hypot(c.x/.085,(c.y-1.47)/(.115 if True else .05))-1; e=np.minimum(e,np.where(c.front,neck*.07,1.)); m=step(e)*T; st[2][:]*=1-m*.8; lay(st,m,color=(.82,.82,.82),tint=SECOND,h=.0030,rough=.7); lay(st,line(e-.005,.0042)*m,color=(.06,.06,.065),tint=OWN,h=.0006); [stamp(c,st,text,0,y,h,f,(.045,.045,.05),widest=.25,face='800-normal') for f,y,h in ((True,1.245,.052),(False,1.262,.070))]
    [lay(st,line(c.y-1.115,.018)*m*(e>.012),color=(.80,.81,.80),tint=OWN,rough=.35,h=.0004)]; sd=np.minimum(np.abs(c.y-1.06),np.abs(c.y-1.20))-.011; lay(st,step(-sd)*(ax>wide-.004)*T*1.,color=(.06,.06,.065),tint=OWN,h=.0022); return st
