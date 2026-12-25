"""stands.py : the terrace of the public, its scaffolding, lattice girders, the wall of light and the arch of the finish.
Own axes of each object: x to the right of who looks at its front, y up, z toward them; metres. The terrace has its origin on the floor of its first row, in front, in the middle."""
from shapes import *; import coat,webs; import scipy.ndimage as nd; from coat import Coat,grit,steel,powder,plastic,rubber,line,step,noise
Coat.SOFT=.40
WIDTH,ROWS,DEEP,RISE=13.4,9,.82,.42; AISLE=1.2; HALF=(WIDTH-AISLE)/2; RAIL=1.10
GALV,ALU,NAVY,SNOW=(.50,.51,.52),(.60,.61,.62),(.012,.030,.115),(.80,.84,.88); TURN=lambda t: np.array([[np.cos(t),0,np.sin(t)],[0,1,0],[-np.sin(t),0,np.cos(t)]])
def hard(m,paint_,dens=1.,**k): return dict(m,kind='solid',coat=paint_,dens=dens,**k)
def also(q,*ways): return dict(q,copies=list(ways))
def by(*t): return np.eye(3),np.array(t,float)
def cloth_(name,make,low,at=(0,0,0),M=np.eye(3),coat_=None,dens=1.,mat='print',keep=None,**k):
    """a simulated sheet in its place. It is printed for each race by the game: here it has the colour of unprinted fabric"""
    P,R=webs.once(name,make,**k)[:2]; M=np.asarray(M,float); q=hung(P@M.T+np.asarray(at,float),R,low,coat_ or printed(R),dens,keep=keep); w,h=[float(np.ptp(R[...,a])) for a in (0,1)]; return dict(q,mat=mat,**(dict(print=(-w/2,-h/2,w/2,h/2)) if mat=='print' else {}))
def printed(R,step_=.5,hem=.035,holes=True):
    """banner fabric: a welded hem with its eyelets, the weave, the marks of folding. White: the print goes on it"""
    w,h=[float(np.ptp(R[...,a]))/2 for a in (0,1)]
    def paint_(a):
        x,y=a[0][:,0],a[0][:,1]; c=Coat(a,(.92,.92,.92),.60); e=np.minimum(w-np.abs(x),h-np.abs(y)); c.lay(line(e-hem,.0030),(.70,.70,.71),-.0007); c.lay(step(hem-e),None,.0008); u=np.mod(x+w+step_/2,step_)-step_/2; d=np.hypot(u,h-np.abs(y)-hem*.5)
        if holes: c.lay(line(d-.010,.005),(.55,.56,.57),.0014,.35); c.lay(step(.0065-d),(.05,.05,.06),-.001)
        for k in (-1,1): c.lay(line(x-k*w/3+.003*np.sin(y*9),.0035,.01),(.86,.86,.87),.0007*k)
        c.lay(line(y-.02+.003*np.sin(x*5),.0035,.01),(.86,.86,.87),-.0007); g=grit(np.c_[x,y*.6,x*0],.45,3); c.lay(np.clip(g-.25,0,1)*.35,(.66,.67,.68)); c.lay(np.clip(1-(y+h)/.35,0,1)**2*np.clip(.4+grit(np.c_[x*2,y,x*0],.10,5),0,1)*.45,(.62,.62,.62)); return c.done()
    return paint_
# --- the terrace ----------------------------------------------------------------------------------------------------
_TILT=np.linalg.qr(np.array([[.9,.3,-.2],[-.4,.8,.5],[.3,-.4,.9]]))[0]; _wild={}
def drift(X,s,seed=0):
    """rounded patches about s metres wide, that follow no axis: -1 to 1"""
    g=_wild.setdefault(seed%17,np.random.default_rng(seed%17+400).uniform(-1,1,(32,32,32)).astype(np.float32)); return 1.5*nd.map_coordinates(g,(X@_TILT/(s*.6)+.37*seed).T,order=3,mode='grid-wrap')
_soles={}
def soles(seed=0,n=512):
    """what boots drop on a floor, on a square of n centimetres that repeats itself: pieces of the snow packed under a sole, and crumbs of it. The number says how soon a piece is there as the snow grows: 1 the first one, 0 never"""
    if seed%5 in _soles: return _soles[seed%5]
    r=np.random.default_rng(seed%5+900); a=np.zeros((n,n),np.float32); w=np.arange(-18,19); V,U=np.meshgrid(w,w,indexing='ij'); rough=nd.gaussian_filter(r.standard_normal((n,n)),2.2,mode='wrap'); rough/=rough.std()
    def drop(shape,i,j,w,rank): k=np.ix_((i+w)%n,(j+w)%n); a[k]=np.maximum(a[k],rank*shape)
    for _ in range(620):
        t=r.uniform(0,2*np.pi); i,j=r.integers(0,n,2); u,v=U*np.cos(t)+V*np.sin(t),-U*np.sin(t)+V*np.cos(t); wide=4.6-1.3*np.exp(-((u/15+.18)/.22)**2)
        sole=np.clip((wide*np.sqrt(np.clip(1-(u/15)**4,0,1))-np.abs(v))/1.1+.5,0,1)*np.clip(.80+1.5*np.sin(2*np.pi*(u+.35*np.abs(v))/4.4),0,1)*np.clip((np.abs(v)-.5)/.8,0,1)
        k=np.ix_((i+w)%n,(j+w)%n); drop(sole*np.clip(.9+1.6*(rough[k]-r.uniform(-.7,.9)),0,1),i,j,w,r.uniform()**.7)
    w=np.arange(-4,5); V,U=np.meshgrid(w,w,indexing='ij')
    for _ in range(13000):
        q=.55+1.7*r.uniform()**3; e=r.uniform(.6,1.); t=r.uniform(0,np.pi); u,v=(U*np.cos(t)+V*np.sin(t))*e,(-U*np.sin(t)+V*np.cos(t))/e; drop(np.clip((q-np.hypot(u,v))/.9+.5,0,1),*r.integers(0,n,2),w,r.uniform()**.6)
    return _soles.setdefault(seed%5,a)
def trodden(c,back,seed=0):
    """snow that boots brought up and that nobody swept: crumbs and pieces of prints where people walk, a wet floor under them, a whole layer in the places where nobody does. back: how much of it, from -.35 (none) to 1"""
    X=c.X; up=np.clip(c.N[:,1]*2-1,0,1); p=nd.map_coordinates(soles(seed),[X[:,2]*100+137.*seed,X[:,0]*100+61.*seed],order=1,mode='grid-wrap'); n=.62*drift(X,.70,seed)+.35*drift(X,.19,seed+1); m=np.clip((back+.35)/1.35,0,1)
    some=np.clip(m*(1+.55*n),0,1); crumbs=np.clip((p-1+.95*some)/.10,0,1)*(m>0); layer=1-np.exp(-(.05*m+2.6*m**6)*np.clip(1+.75*n,.12,None)); a=1-(1-crumbs*.92)*(1-layer)
    c.c=c.c*(1-.34*np.clip(m*3*(1+.8*n),0,1)*(1-a)*up)[:,None]; c.r=c.r*(1-.30*np.clip(m*2*(1+n),0,1)*(1-a)*up); return c.lay(a*up*.94,SNOW,.006,.85,0.)
def deck(a,seed=0,nosing=False):
    """steel planks with punched holes, two to a row; behind them the plate that closes the step"""
    R,N,X=a; c=Coat(a,GALV,.50,.85).grain(.30,.06,.06,seed).grain(.02,.04,.05,seed+1); x,z=R[:,0],R[:,2]; up=N[:,1]>.7; rise=(N[:,2]>.7)&(z<-.5); j=np.minimum(np.abs(np.mod(x+HALF/2,HALF/3)),np.abs(HALF/3-np.mod(x+HALF/2,HALF/3)))
    c.lay(line(j,.004),(.02,.02,.02),-.003,.8,0.); c.lay(up*line(z+.41,.005),(.02,.02,.02),-.004,.8,0.); c.lay(up*step(.012-np.hypot(np.mod(x,.09)-.045,np.mod(z,.06)-.03)),(.12,.12,.12),-.002,.7); c.lay(up*line(np.mod(z,.205)-.1025,.006),None,-.003); c.lay(rise*np.clip(grit(X*[1,.25,1],.09,seed+2)-.2,0,1)*.5,(.33,.33,.33),0,.62)
    if nosing: c.lay(up*step(z+.055)+(N[:,2]>.7)*(z>-.1),(.72,.44,.015),.001,.7,0.)
    return trodden(c,np.clip((-z-.45)/.35,0,1)*.9+.18*up,seed).done()
def beneath(a,seed=0):
    """the same planks from under the stand: bare steel, its folds, and the day that comes through the holes"""
    R,N,X=a; c=Coat(a,GALV,.55,.85).grain(.32,.07,.07,seed).grain(.02,.04,.05,seed+1); x,z=R[:,0],R[:,2]; down=N[:,1]<-.7
    c.lay(down*line(z+.41,.006),(.02,.02,.02),-.004,.8,0.); c.lay(down*line(np.mod(z,.205)-.1025,.010),(.16,.16,.17),-.005); return c.lay(down*step(.011-np.hypot(np.mod(x,.09)-.045,np.mod(z,.06)-.03)),(.62,.66,.72),-.002,.8,0.).done()
def plank(a,seed=0):
    """an extruded bench: ribs along it"""
    R=a[0]; c=Coat(a,ALU,.42,.9).grain(.25,.05,.06,seed); c.lay(line(np.mod(R[:,2],.029)-.0145,.0035)*(a[1][:,1]>.5),(.30,.30,.31),-.0015); return trodden(c,.10*np.ones(len(R)),seed+3).done()
def railing(spans,seed=0): return hard(join(*[bar(a,b,r,n) for a,b,r,n in spans]),lambda a: steel(a,.42,GALV,seed),.55)
def terrace():
    L={}; at=lambda r: np.array([0,r*RISE,-r*DEEP]); half=[(k*(AISLE+HALF)/2,r) for r in range(ROWS) for k in (-1,1)]; o=((AISLE+HALF)/2,4); rest=[by(*(at(r)-at(o[1])+[x-o[0],0,0])) for x,r in half if (x,r)!=o]; here=at(o[1])+[o[0],0,0]
    L['row']=also(hard(put(strip([(-.055,0),(0,0),(0,-DEEP),(RISE-.055,-DEEP)],HALF),here),lambda a:deck(a,3)),*rest)
    under=lambda w: strip([(RISE-.055,-DEEP-.012),(-.045,-DEEP-.012),(-.045,-.004)],w); L['row under']=also(hard(put(under(HALF),here),lambda a:beneath(a,21),.55),*rest)
    L['bench']=also(hard(put(strip([(.392,-.42),(.425,-.405),(.435,-.42),(.435,-.70),(.392,-.71)],HALF-.06,True,True),here),lambda a:plank(a,9)),*rest)
    L['bench legs']=also(hard(put(join(*[slab(.045,h,d,(x,y,z)) for x in (-2.03,0,2.03) for h,d,y,z in ((.36,.045,.18,-.60),(.030,.26,.376,-.56))]),here),lambda a:steel(a,.45,GALV,11),.6),*rest)
    L['aisle']=also(hard(put(strip([(-.055,0),(0,0),(0,-DEEP),(RISE-.055,-DEEP)],AISLE),at(4)),lambda a:deck(a,5,True)),*[by(*(at(r)-at(4))) for r in range(ROWS) if r!=4])
    L['aisle under']=also(hard(put(under(AISLE),at(4)),lambda a:beneath(a,23),.55),*[by(*(at(r)-at(4))) for r in range(ROWS) if r!=4])
    L['half step']=also(hard(put(slab(AISLE-.04,.205,.38,(0,.1025,-.63),[(1,-1),(2,-1)]),at(4)),lambda a:(lambda c:trodden(c,.18*np.ones(len(c.R)),7).done())(Coat(a,GALV,.5,.85).grain(.2,.06,.06,6).lay((a[0][:,2]>-.495),(.72,.44,.015),0,.7,0.))),*[by(*(at(r)-at(4))) for r in range(ROWS-1) if r!=4])
    e=WIDTH/2+.02; z=.035; back=-ROWS*DEEP-.03; top=(ROWS-1)*RISE; xs=np.linspace(-e,e,8)
    # rails are made of one length with its post, seven times over; the last post closes them
    b=xs[1]-xs[0]; L['front rail']=also(railing([((xs[3],y,z),(xs[4],y,z),.0213,7) for y in (.52,RAIL)],13),*[by(k*b,0,0) for k in range(-3,4) if k]); L['front posts']=also(railing([((xs[3],-.35,z),(xs[3],RAIL,z),.0213,7)],13),*[by(k*b,0,0) for k in range(-3,5) if k])
    slope=lambda z_: max(0,-z_)/DEEP*RISE; zs=np.linspace(-.02,back+.02,6); c=zs[1]-zs[0]; step_=lambda k: np.array([0,(slope(zs[1])-slope(zs[0]))*k,c*k]); y0=slope(zs[0])
    L['side rail']=also(railing([((e,y0+h,zs[0]),(e,slope(zs[1])+h,zs[1]),.0213,7) for h in (.52,RAIL)],14),*[(np.eye(3),step_(k)+[-2*e*s,0,0]) for s in (0,1) for k in range(5) if (s,k)!=(0,0)]); L['side posts']=also(railing([((e,y0-.30,zs[0]),(e,y0+RAIL,zs[0]),.0213,7)],14),*[(np.eye(3),step_(k)+[-2*e*s,0,0]) for s in (0,1) for k in range(6) if (s,k)!=(0,0)])
    L['back rail']=also(railing([((xs[3],top+h,back),(xs[4],top+h,back),.0213,7) for h in (.55,RAIL,1.65)],15),*[by(k*b,0,0) for k in range(-3,4) if k]); L['back posts']=also(railing([((xs[3],top-.35,back),(xs[3],top+1.65,back),.0213,7)],15),*[by(k*b,0,0) for k in range(-3,5) if k])
    # what is printed: three banners in front, one along each flank
    w=2*e/3; q=cloth_('front',webs.laced,(10,3),((0,RAIL/2-.035,z+.030)),dens=.80,w=w,h=1.17,step=w/9,seed=4,wind=.30); s=(q['print'][2]-q['print'][0]); L['front web']=dict(q,print=(-1.5*s,q['print'][1],1.5*s,q['print'][3]),copies=[dict(way=by(k*w,0,0),print=k*s) for k in (-1,1)])
    long_=np.hypot(back,slope(back)); lift=RISE/DEEP
    def flank(P,R,sg): u=-(P[...,0]/7.4)*sg*(-back)+back/2; return np.stack([sg*(e+.028+P[...,2]),slope_(u)+P[...,1]+RAIL/2+.02,u],-1)
    slope_=lambda u: -u*lift; X,R=webs.once('flank',webs.laced,w=7.4,h=1.02,step=.74/2,seed=6,wind=.30); q=hung(flank(X,R,1),R,(12,3),printed(R,.37),.65); L['side web']=dict(q,mat='print',print=(-3.7,-.51,3.7,.51),copies=[dict(shape=hung(flank(X,R,-1),R,(12,3),None)['low'])]); return L
# --- scaffolding: the game puts it together, for the ground is never the same ----------------------------------------
def scaffold():
    """a metre of tube, a rosette where tubes meet, and what stands on the snow: a jack on its board"""
    L={}; L['pipe']=hard(put(bar((0,0,0),(0,1,0),.0242,8)),lambda a:steel(a,.42,GALV,20),1.2)
    L['rosette']=hard(join(lathe([(.030,-.007),(.062,-.006),(.062,.006),(.030,.007)],8),slab(.19,.050,.026),slab(.026,.050,.19)),lambda a:steel(a,.45,(.44,.45,.46),21),1.4)
    def board(a): from coat import wood; return wood(a,(.40,.27,.15),22,1.2,0,.06)
    L['jack']=hard(join(bar((0,.05,0),(0,.42,0),.018,6),slab(.15,.010,.15,(0,.050,0),[(1,-1)]),slab(.10,.020,.050,(0,.282,0))),lambda a:(lambda c:c.lay(line(np.mod(a[0][:,1],.018)-.009,.004)*(np.hypot(a[0][:,0],a[0][:,2])<.03),(.20,.20,.20),-.001).done())(Coat(a,(.42,.43,.44),.5,1.).grain(.05,.08,.08,23)),1.2)
    L['board']=hard(slab(.60,.045,.24,(0,.022,0)),board,1.2); L['cable']=hard(bar((0,0,0),(0,1,0),.0085,5),lambda a:rubber(a,(.016,.016,.017),24),.8); return L
# --- girders ----------------------------------------------------------------------------------------------------------
def lattice():
    """one metre of aluminium girder; the game sets as many end to end as it needs"""
    def alu(a): R=a[0]; c=Coat(a,ALU,.38,1.).grain(.05,.05,.07,30).grain(.4,.05,.05,31); c.lay(line(np.abs(a[2][:,0])-.5,.016),(.36,.36,.37),-.001,.5); return c.done()
    L={'girder':hard(girder(),alu,1.)}; h=.31
    # the block that rides up the tower, with the hoist that lifted the arch
    e=[(a,b) for i,a in enumerate(h*np.array([(x,y,z) for x in (-1,1) for y in (-1,1) for z in (-1,1)])) for b in h*np.array([(x,y,z) for x in (-1,1) for y in (-1,1) for z in (-1,1)])[i+1:] if (np.abs(a-b)>1e-6).sum()==1]
    L['block']=hard(join(*[bar(a,b,.030,7) for a,b in e],*[slab(.16,.16,.012,(s*.20,t*.20,h+.02)) for s in (-1,1) for t in (-1,1)]),alu,.9)
    def hoist(a): R=a[0]; c=Coat(a,(.022,.024,.027),.5).grain(.004,0,.05,33,.00005); c.lay(line(np.mod(R[:,1],.03)-.015,.004)*step(.10-np.abs(R[:,0])),(.006,.006,.007),-.002); c.words('500 KG',R[:,0],R[:,1],0,.10,.05,np.abs(a[1][:,2])>.7,(.66,.50,.03)); return c.icing(.5,34).done()
    L['hoist']=hard(join(box(.26,.30,.24,.02,(0,.17,0)),bar((0,.32,0),(0,.42,0),.012,6),box(.16,.12,.12,.015,(.18,.16,0))),hoist,1.); return L
def tower_pad(h=2.7,r=.60):
    """the foam round the foot of a tower: four staves in one cover, closed by straps"""
    n,m=64,40; a=np.linspace(0,2*np.pi,n+1); y=np.linspace(0,h,m+1); A,Y=np.meshgrid(a,y,indexing='ij'); stave=np.abs(np.sin(2*A)); k=np.clip(np.minimum(Y,h-Y)/.10,0,1); rr=(r-.045*(1-stave)**6)*(1-.10*(1-k)**2)
    for t in (.45,1.35,2.25): rr=rr-.020*np.exp(-((Y-t)/.045)**2)
    rr=rr+.010*noise(np.c_[np.cos(A.ravel())*r,Y.ravel(),np.sin(A.ravel())*r],.5,3).reshape(A.shape); P=np.stack([rr*np.sin(A),Y,rr*np.cos(A)],-1); R=np.stack([(A-np.pi)*r,Y-h/2,np.zeros_like(A)],-1); w=np.pi*r
    def cover(a):
        x,y=a[0][:,0],a[0][:,1]+h/2; c=Coat(a,(.92,.92,.92),.45); [c.lay(line(y-t,.024),(.30,.31,.33),.002,.8) for t in (.45,1.35,2.25)]; c.lay(line(np.mod(x+w,w)-w/2,.004),(.6,.6,.62),-.001); c.lay(np.clip(1-y/.5,0,1)**1.5*np.clip(.5+.8*grit(np.c_[x,y,0*x],.15,4),0,1)*.6,(.72,.72,.70)); c.lay(np.clip(grit(np.c_[x*.3,y*2,0*x],.06,6)-.7,0,1)*.7,(.70,.71,.74)); return c.done()
    return dict(hung(P,R,(20,5),cover,.68,reach=.08),mat='print',print=(-w,-h/2,w,h/2))
def arch():
    """what hangs on the girder of the finish: banners laced above and below, and the clock"""
    L={'arch web':cloth_('arch',webs.laced,(11,4),(0,0,0),dens=.72,w=5.5,h=1.75,step=.5,seed=11,wind=.40),'tower pad':tower_pad()}
    def case(a): R=a[0]; c=Coat(a,(.016,.017,.019),.5).grain(.004,0,.05,36,.00004); c.lay(line(np.mod(R[:,0],.80)-.40,.003),(.005,.005,.006),-.002); return c.icing(.7,37).done()
    f=lambda w,h,d,z: [slab(w+.1,.05,d,(0,s*(h/2+.025),z)) for s in (-1,1)]+[slab(.05,h,d,(s*(w/2+.025),0,z),[(1,1),(1,-1)]) for s in (-1,1)]
    L['clock case']=hard(join(slab(3.2,.60,.12,(0,0,-.075),[(2,1),(0,1),(0,-1),(1,1),(1,-1)]),*f(3.2,.60,.16,-.06),*[bar((s*1.2,.33,-.08),(s*1.2,.80,-.08),.012,6) for s in (-1,1)]),case,.62); return L
# --- the wall of light -----------------------------------------------------------------------------------------------
SCREEN=(10.4,5.85)
def wall_of_light():
    """origin in the middle of the picture. Its face is drawn by the game"""
    w,h=SCREEN; L={}; dark=lambda s: (lambda a: Coat(a,(.016,.017,.019),.55).grain(.004,0,.05,s,.00004).icing(.5,s+1).done()); q=1.3; d=.13
    L['bezel']=hard(join(*[box(w+.20,.10,.20,.012,(0,s*(h/2+.05),-.04)) for s in (-1,1)],*[box(.10,h,.20,.012,(s*(w/2+.05),0,-.04)) for s in (-1,1)]),dark(40),.36)
    def cabinet(a): R=a[0]; x,y=np.mod(R[:,0],.65)-.325,np.mod(R[:,1]+.975,.65)-.325; c=Coat(a,(.030,.031,.034),.5).grain(.01,.05,.05,42); c.lay(line(.325-np.maximum(np.abs(x),np.abs(y)),.006),(.004,.004,.005),-.004); c.lay(step(.10-np.abs(x))*step(.07-np.abs(y-.10)),(.010,.010,.011),.012,.6); c.lay(line(np.hypot(x,y+.17)-.06,.010)*(y>-.17),(.20,.20,.21),.012,.4,1.); return c.done()
    L['cabinets']=also(hard(put(slab(q,1.5*q,d,(0,0,0),[(2,1),(0,1),(0,-1),(1,1),(1,-1)]),(q/2,0,-.12)),cabinet,.9),*[by((i-4)*q,(j-1)*1.5*q,0) for i in range(8) for j in range(3) if (i,j)!=(4,1)])
    def cab(a): R=a[0]; x,y=R[:,0],R[:,1]; c=Coat(a,(.020,.021,.023),.6).grain(.003,0,.06,44,.0001); f=a[1][:,2]>.7; dot=np.hypot(np.mod(x,.016)-.008,np.mod(y+.008*(np.floor(x/.016)%2),.016)-.008); c.lay(f*step(.0045-dot)*step(.35-np.abs(x))*step(.11-np.abs(y)),(.004,.004,.004),-.002); return c.icing(.5,45).done()
    L['picture']=dict(hard(slab(w,h,.002,(0,0,-.046),[(0,1),(0,-1),(1,1),(1,-1),(2,-1)]),lambda a:Coat(a,(.01,.01,.01),.2).done(),.012),mat='led',print=(-w/2,-h/2,w/2,h/2))
    L['speaker']=hard(box(.76,.27,.44,.014,(0,0,-.22)),cab,1.1)
    def concrete(a): c=Coat(a,(.34,.34,.33),.88).grain(.05,.06,.04,46,.0008).grain(.4,.10,.03,47); g=grit(a[0],.012,48); c.lay(step(g-.95,.1),(.16,.16,.16),-.003); c.words('1 T',a[0][:,0],a[0][:,1],0,.34,.16,a[1][:,2]>.7,(.52,.36,.02)); return c.rim(.05,1.,49).icing(1.2,49).done()
    L['ballast']=hard(join(box(1.20,.60,.60,.02,(0,.30,0)),tube([(-.25,.60,0),(-.25,.68,0),(.25,.68,0),(.25,.60,0)],.010,6,.05)),concrete,.8); L['screen web']=cloth_('sign',webs.laced,(12,3),(0,0,0),dens=.6,w=5.2,h=.80,step=.52,seed=15,wind=.25); return L
