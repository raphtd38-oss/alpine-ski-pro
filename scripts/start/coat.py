"""coat.py : what the hard objects of the start house are made of. A coat gets, for each texel, its place on the object (R, metres), the way it faces and its place in the house (N, X), and answers colour (linear), relief (m), roughness, share of metal."""
import os,sys; sys.path.insert(0,os.path.join(os.path.dirname(os.path.abspath(__file__)),'../people'))
import numpy as np, paint; from paint import line,step,noise
from scipy import ndimage as nd
_grid={}
def grit(p,s,seed=0,octaves=3):
    """uneven patches about s metres wide, with smaller ones on them: -1 to 1, most of it near 0"""
    o=np.zeros(len(p)); w=0
    for k in range(octaves):
        g=_grid.setdefault((seed+7*k)%23,np.random.default_rng((seed+7*k)%23+100).uniform(-1,1,(32,32,32)).astype(np.float32)); q=np.asarray(p,float)/(s*.6*.5**k)+5.3*k+.37*seed; o+=nd.map_coordinates(g,q.T,order=1,mode='grid-wrap')*.62**k; w+=.62**k
    return o/w*1.9
class Coat:
    SOFT=0.   # small letters on a coarse sheet: how much of a texel their edges are spread over
    def __init__(s,at,color,rough=.5,metal=0.):
        s.R,s.N,s.X=at; n=len(s.R); s.c=np.tile(np.array(color,float),(n,1)); s.z=np.zeros(n); s.r=np.full(n,float(rough)); s.m=np.full(n,float(metal))
    def lay(s,m,color=None,h=0.,rough=None,metal=None):
        m=np.clip(np.broadcast_to(m,(len(s.R),)).astype(float),0,1)
        if color is not None: s.c=s.c*(1-m[:,None])+np.asarray(color,float)*m[:,None]
        if rough is not None: s.r=s.r*(1-m)+rough*m
        if metal is not None: s.m=s.m*(1-m)+metal*m
        s.z=s.z+h*m; return s
    def grain(s,size,k=.06,rough=.06,seed=0,h=0.,way=(1,1,1)):
        """nothing real is of one even colour"""
        n=noise(s.R/np.array(way,float)+seed*3.1,size,seed); s.c=s.c*(1+k*n[:,None]); s.r=np.clip(s.r+rough*n,.05,1); s.z=s.z+h*n; return s
    def words(s,text,u,v,cu,cv,height,where=1.,color=(.84,.84,.84),face='700-normal',wide=9.,h=.0002,rough=None):
        """letters printed at (cu, cv); u grows to the right of the reader, v upward"""
        im=paint.words(text,face); f=min(height/120.,wide/im.shape[1]); b=s.SOFT*paint.PX[0]/f; im=nd.gaussian_filter(np.pad(im.astype(float),int(3*b)+1),b) if b>.5 else im; return s.lay(nd.map_coordinates(im,[(cv-v)/f+im.shape[0]/2,(u-cu)/f+im.shape[1]/2],order=1,mode='constant')*where,color,h,rough)
    def disc(s,u,v,cu,cv,r,where=1.,**k): return s.lay(step(r-np.hypot(u-cu,v-cv))*where,**k)
    def screw(s,u,v,cu,cv,r=.004,where=1.):
        """a countersunk screw with its cross"""
        d=np.hypot(u-cu,v-cv); a=line(u-cu,r*.14)*step(r*.62-np.abs(v-cv)); b=line(v-cv,r*.14)*step(r*.62-np.abs(u-cu)); s.lay(line(d-r*1.1,r*.12)*where,(.01,.01,.01),-.0004); return s.lay(step(r-d)*where,(.42,.42,.43),.0,.35,1.).lay(np.maximum(a,b)*step(r-d)*where,(.02,.02,.02),-.0006)
    def snow(s,low=.05,k=1.,seed=0):
        """what boots and wind bring in: snow on the feet of things"""
        n=grit(s.X,.05,seed+5); f=grit(s.X,.010,seed+7); m=step(low*.55+.018*n+.012*f-s.X[:,1],.016)*k; up=np.clip(s.N[:,1],0,1)*step(low*1.6+.03*n+.02*f-s.X[:,1],.03)*step(n+.7*f+.25,.5)*k; return s.lay(np.maximum(m,up),(.80,.84,.88),.0006,.85,0.)
    def dust(s,k=.25,seed=0):
        """a little rime on what faces the sky"""
        n=grit(s.X,.07,seed+11)+.5*grit(s.X,.011,seed+13); return s.lay(np.clip(s.N[:,1]*1.3-.3,0,1)*step(n-.9+1.3*k,.45)*(.35+.65*k),(.78,.82,.87),.0005,.85,0.)
    def icing(s,k=.25,seed=0):
        """a thin fall of fresh snow on what faces the sky: it greys a surface before it whitens it, and hands and wind have thinned it here and there"""
        t=k*np.clip(1+.55*grit(s.X,.30,seed+11)+.35*grit(s.X,.045,seed+13)+.55*grit(s.X,.014,seed+15),.05,None); return s.lay(np.clip(s.N[:,1]*1.3-.3,0,1)*(1-np.exp(-1.9*t)),(.78,.82,.87),.0006,.85,0.)
    def rim(s,low=.05,k=1.,seed=0):
        """snow blown or kicked against the foot of things: thick at the bottom, thinner and thinner upward"""
        t=2.2*k*np.exp(-np.clip(s.X[:,1],0,None)/(.42*low))*np.clip(1+.9*grit(s.X,.09,seed+5)+.6*grit(s.X,.02,seed+7),.03,None); return s.lay((1-np.exp(-t))*(s.X[:,1]<low*3),(.80,.84,.88),.0012,.85,0.)
    def done(s): return np.clip(s.c,.004,.92),s.z,np.clip(s.r,.06,1),np.clip(s.m,0,1)
def steel(at,rough=.36,color=(.56,.57,.58),seed=0,snow=0.):
    """galvanised or stainless tube, handled for years"""
    c=Coat(at,color,rough,1.); c.grain(.09,.05,.07,seed); n=grit(at[2],.03,seed+2); c.lay(np.clip(n-.35,0,1)*.45,(.36,.36,.37),0,.50); return (c.snow(snow) if snow else c).done()
def powder(at,color=(.022,.024,.027),rough=.46,seed=0,snow=0.):
    """powder-coated tube, chipped to the metal here and there"""
    c=Coat(at,color,rough); c.grain(.006,.0,.05,seed,.00004).grain(.2,.10,.05,seed+1); n=grit(at[2],.012,seed+3); w=grit(at[2],.22,seed+5); c.lay(step(n+.7*w-1.12,.10),(.26,.26,.265),-.0001,.42,1.); return (c.snow(snow) if snow else c).done()
def plastic(at,color=(.030,.031,.034),rough=.52,seed=0): return Coat(at,color,rough).grain(.0022,.0,.03,seed,.00003).grain(.12,.06,.03,seed+1).done()
def rubber(at,color=(.018,.018,.019),seed=0): return Coat(at,color,.82).grain(.01,.10,.05,seed,.0001).done()
def wood(at,color=(.40,.25,.125),seed=0,wear=1.,axis=2,snow=0.):
    """sawn pine under old varnish: rings cut lengthwise, knots, dents, grey where people sit"""
    R=at[0]; o=[a for a in (0,1,2) if a!=axis]; L=R[:,axis]; x,y=R[:,o[0]],R[:,o[1]]; q=np.stack([L*.05,x,y],1)+seed*1.7; w=noise(np.stack([L*.6,x*2,y*2],1)+seed,.5,seed)*.010; k=np.random.default_rng(seed); ring=np.zeros(len(R)); bend=w.copy(); knot=np.zeros(len(R))
    for _ in range(4): a,b=k.uniform(R[:,axis].min(),R[:,axis].max()),k.uniform(-.045,.045); d2=((L-a)/.055)**2+((x-b)/.016)**2; bend+=.012*np.exp(-d2)*np.sign(x-b+1e-9); knot=np.maximum(knot,np.exp(-(((L-a)/.013)**2+((x-b)/.009)**2)**1.5))
    r=np.hypot(x+bend+.02*(k.uniform()-.5),y+.055); t=(r/.0062+k.uniform())%1.; late=np.clip((t-.45)/.45,0,1)**2*(t<.93); fibre=noise(q*[1,1,1],.0022,seed+4); c=Coat(at,color,.50); c.c=c.c*(1+.10*noise(q,.05,seed+1)[:,None]); c.lay(late*.62,(color[0]*.52,color[1]*.42,color[2]*.34),-.00006); c.lay(np.clip(fibre-.2,0,1)*.35,(color[0]*.6,color[1]*.5,color[2]*.42),-.00005); c.lay(knot*.9,(.10,.045,.018),-.0001,.42)
    g=np.clip(noise(at[2]+seed,.16,seed+6)*.6+.35,0,1)*np.clip(at[1][:,1],0,1)*wear; c.lay(g*.45,(.33,.28,.22),0,.72); dent=step(grit(np.stack([L*.4,x,y],1),.009,seed+8)+.6*grit(at[2],.3,seed+9)-1.18,.12)*wear*.8; c.lay(dent,(color[0]*.45,color[1]*.4,color[2]*.36),-.0005,.8); return (c.snow(snow) if snow else c).done()
def paper(at): return Coat(at,(.80,.80,.78),.85).done()
