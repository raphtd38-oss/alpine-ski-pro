"""tents.py : a pagoda tent of the finish, and what stands in it.
Own axes of the tent: the origin on its floor, in the middle, the open side toward +z. Own axes of the furniture: the origin on the floor; metres."""
from shapes import *; import coat,webs,hut,paint; from coat import Coat,grit,steel,powder,plastic,rubber,wood,line,step,noise
from stands import hard,also,by,cloth_,printed,trodden,GALV,ALU,NAVY,SNOW,TURN
HALF,EAVE,RISE=2.6,2.45,2.60; WALL=2.42
around=[(TURN(k*np.pi/2),np.zeros(3)) for k in (1,2,3)]
alu=lambda seed=0: (lambda a: Coat(a,ALU,.36,1.).grain(.25,.05,.06,seed).grain(.03,.03,.04,seed+1).done())
def skin(a,seed=0,rough=.44):
    """coated fabric of a tent that has seen a few winters: white, a little grey where water ran down"""
    X=a[2]; c=Coat(a,(.80,.81,.82),rough).grain(.35,.02,.04,seed); c.lay(np.clip(grit(X*[2.2,.30,2.2],.22,seed+1)-.10,0,1)*.34,(.58,.60,.62)); return c.lay(np.clip(grit(X,.55,seed+2)-.2,0,1)*.22,(.66,.67,.68))
# --- the tent -------------------------------------------------------------------------------------------------------
def roof():
    P,R,_=webs.once('roof',webs.roof,half=HALF+.12,rise=RISE,ring=.17)
    def paint_(a):
        # three widths of fabric welded side by side, a pocket along each ridge, snow that did not slide off
        x,y,s=a[0].T; c=skin(a,1); q=np.maximum(np.abs(s),1e-3); c.lay(line(np.abs(x)*(1-1/(3*q)),.014),(.72,.73,.75),.0010); c.lay(line(np.abs(x)*(1/q-1)-.040,.004),(.60,.61,.63),-.0012); c.lay(step(.040-np.abs(x)*(1/q-1)),(.74,.75,.76),.0030)
        n=grit(a[2],.42,5)+.55*grit(a[2],.10,6); flat=np.clip((a[1][:,1]-.55)/.35,0,1); return c.lay(step(n+1.5*flat-1.30,.16),SNOW,.006,.9).done()
    L={'roof':dict(also(hung(P+[0,EAVE,0],R,(6,[0,.07,.15,.24,.34,.45,.57,.70,.84,1]),paint_,.62,reach=.10,unfold='P'),*around),mat='skin')}
    L['cap']=hard(lathe([(.200,EAVE+RISE-.075),(.205,EAVE+RISE-.06),(.190,EAVE+RISE+.03),(.075,EAVE+RISE+.12),(.050,EAVE+RISE+.20),(.018,EAVE+RISE+.25),(.013,EAVE+RISE+.42),(.0,EAVE+RISE+.44)],16),lambda a:skin(a,3).icing(.8,4).done(),.7)
    L['valance']=also(cloth_('valance',webs.valance,(18,2),(0,EAVE-.19,HALF+.135),coat_=printed(webs.sheet_(5.48,.42,.02),holes=False),dens=.90,w=5.48),*around); return L
def frame():
    L={}; e=HALF-.03
    L['post']=also(hard(put(join(slab(.10,EAVE,.10,(0,EAVE/2,0),[(1,1),(1,-1)]),slab(.27,.012,.27,(0,.006,0),[(1,-1)])),(e,0,e)),lambda a:(lambda c:c.lay(line(np.abs(a[0][:,0])-.022,.0028)*(np.abs(a[0][:,2])>.045)+line(np.abs(a[0][:,2])-.022,.0028)*(np.abs(a[0][:,0])>.045),(.10,.10,.11),-.002).rim(.05,1.,3).done())(Coat(a,ALU,.36,1.).grain(.3,.05,.06,10)),.7),*around)
    L['beam']=also(hard(put(slab(2*HALF-.16,.11,.055,(0,0,0),[(0,1),(0,-1)]),(0,EAVE-.065,e)),alu(12),.5),*around)
    L['half post']=also(hard(put(slab(.055,EAVE-.12,.055,(0,EAVE/2-.06,0),[(1,1),(1,-1)]),(0,0,-e)),alu(13),.6),(TURN(np.pi/2),np.zeros(3)),(TURN(-np.pi/2),np.zeros(3)))
    L['stay']=also(hard(bar((e-.05,EAVE-.08,e-.05),(.03,EAVE+.32,.03),.007,5),alu(14),.5),*around); L['mast']=hard(bar((0,EAVE+.28,0),(0,EAVE+RISE,0),.034,8),alu(15),.5)
    # white cloth all round throws light into the corners
    for n,k in (('post',.55),('beam',.40),('half post',.45),('stay',.40),('mast',.40)): L[n]['light']=k
    L['lamp']=hard(join(lathe([(.02,EAVE+.10),(.155,EAVE+.09),(.17,EAVE+.115),(.17,EAVE+.15),(.09,EAVE+.19),(.03,EAVE+.21)],14),bar((0,EAVE+.20,0),(0,EAVE+.30,0),.006,5)),lambda a:Coat(a,(.05,.052,.056),.5).lay(a[1][:,1]<-.6,(.90,.90,.86),0,.3).done(),.8); return L
WINDOW=(.93,-.14,.74)
def walls():
    """two widths of fabric to a side, laced to the posts. Those of the flanks have a window of clear plastic"""
    P,R=webs.once('wall',webs.wall,seed=2)[:2]; w,h=[float(np.ptp(R[...,k])) for k in (0,1)]; a,b0,b1=WINDOW; xs=np.r_[0,(np.linspace(-a,a,5)+w/2)/w,1]; ys=np.r_[0,.22,(np.linspace(b0,b1,3)+h/2)/h,1]; hole=lambda x,y: (np.abs(x)<a)&(y>b0)&(y<b1); at=np.array([w/2,WALL/2,HALF+.045])
    def paint_(window):
        def f(q):
            x,y=q[0][:,0],q[0][:,1]; c=skin(q,20); e=np.minimum(w/2-np.abs(x),h/2-np.abs(y)); c.lay(line(e-.05,.003),(.62,.63,.65),-.0012); c.lay(line(x,.012),(.72,.73,.74),.0010)
            if window: d=np.maximum(np.abs(x)-a,np.maximum(b0-y,y-b1)); c.lay(line(d-.022,.022),(.72,.73,.74),.0014); c.lay(line(d-.044,.0025),(.55,.56,.58),-.0010)
            c.lay(np.clip(1-(y+h/2)/.40,0,1)**1.5*np.clip(.5+.8*grit(q[2],.13,24),0,1)*.6,(.50,.50,.49)); return c.lay(step(.10+.06*grit(q[2],.16,25)-(y+h/2),.05),SNOW,.004,.9).done()
        return f
    turn=lambda k: (TURN(k*np.pi/2),np.zeros(3)); shifted=lambda k: (TURN(k*np.pi/2),TURN(k*np.pi/2)@np.array([-w,0,0]))
    # built on the open side, then turned to the three others: the flanks, and the back
    plain=hung(P+at,R,(5,[0,.12,.45,.80,1]),paint_(False),.55); glazed=hung(P+at,R,(xs,ys),paint_(True),.62,keep=lambda x,y: ~hole(x,y)); clear=hung(P+at,R,(xs,ys),lambda q: Coat(q,(.8,.8,.8),.1).done(),.08,keep=hole)
    home=lambda q,k: dict(q,home=[turn(k)[0],np.zeros(3)]); first=lambda q,way: dict(q,P=q['P']@way[0].T+way[1],N=q['N']@way[0].T,low=dict(q['low'],P=q['low']['P']@way[0].T+way[1],N=q['low']['N']@way[0].T))
    rel=lambda a_,b_: (b_[0]@a_[0].T,b_[1]-b_[0]@a_[0].T@a_[1]); w1=[turn(1),shifted(1),turn(3),shifted(3)]; w2=[turn(2),shifted(2)]
    return {'wall':dict(also(first(plain,w2[0]),*[rel(w2[0],q) for q in w2[1:]]),mat='skin'),'wall with a window':dict(also(first(glazed,w1[0]),*[rel(w1[0],q) for q in w1[1:]]),mat='skin'),'window':dict(also(first(clear,w1[0]),*[rel(w1[0],q) for q in w1[1:]]),mat='clear')}
def curtains():
    P,R=webs.bundle(h=2.34); q=hung(P+[HALF-.16,1.19,HALF-.06],R,(12,[0,.18,.36,.46,.50,.54,.64,.82,1]),lambda a:(lambda c:c.lay(line(a[0][:,1]-.01,.022),(.06,.07,.10),.002).done())(skin(a,30)),.55,reach=.10); return {'curtain':dict(also(q,(np.eye(3),np.array([-2*(HALF-.16),0,0]))),mat='skin')}
def floor():
    def felt(a):
        """panels under a felt that boots wetted"""
        R,N,X=a; c=Coat(a,(.085,.090,.100),.93).grain(.010,.10,.03,40,.0004).grain(.5,.10,.03,41); j=np.minimum(np.abs(np.mod(R[:,0]+.52,1.04)-.52),np.abs(np.mod(R[:,2]+.52,1.04)-.52)); c.lay(line(j,.004),(.03,.03,.035),-.002); near=np.clip((R[:,2]+.6)/3.2,0,1); c.lay(np.clip(grit(X,.45,42)+near-.5,0,1)*.6,(.035,.037,.042),0,.55)
        c.lay(np.maximum(np.abs(R[:,0]),np.abs(R[:,2]))>HALF-.045,ALU,.001,.4,1.); return trodden(c,.50*near**1.5,43).done()
    return {'floor':hard(slab(2*HALF,.09,2*HALF,(0,-.045,0),[(1,-1)]),felt,.36)}
def tent(): return {**roof(),**frame(),**walls(),**curtains(),**floor()}
# --- what stands in it ------------------------------------------------------------------------------------------------
def heater():
    iron=lambda a:(lambda c:c.lay(line(a[0][:,1]-.44,.004),(.03,.03,.03),-.002).lay((np.abs(a[0][:,1]-1.98)<.13)*(np.hypot(a[0][:,0],a[0][:,2])<.12)*step(.0045-np.abs(np.mod(a[0][:,1],.02)-.01)),(.05,.045,.04),-.003).rim(.03,1.,51).done())(Coat(a,(.55,.55,.54),.30,1.).grain(.2,.06,.07,50))
    return {'heater':hard(join(lathe([(.225,0),(.235,.012),(.235,.42),(.215,.445),(.05,.47),(.034,.50),(.032,1.82),(.085,1.85),(.092,1.87),(.092,2.08),(.06,2.10),(.05,2.14)],14),lathe([(.05,2.13),(.40,2.115),(.415,2.125),(.36,2.17),(.12,2.24),(.0,2.26)],18)),iron,.8)}
def cup(at,seed): return hard(put(lathe([(.027,0),(.0375,.094),(.0400,.097),(.0365,.104),(.033,.110)],10),at,seed*50.),lambda a:Coat(a,(.74,.74,.72),.6).lay(step(.030-np.abs(a[0][:,1]-.050)),(.42,.045,.03)).lay(step(a[0][:,1]-.0945),(.022,.022,.023),0,.42).done(),1.)
def high_table():
    """a standing table in its stretched cover"""
    def cover(a):
        R,N,X=a; t=np.arctan2(R[:,0],R[:,2]); y=R[:,1]; c=Coat(a,NAVY,.62).grain(.25,.10,.05,60); c.lay(np.clip(np.sin(8*t+3*np.sin(y*4)),0,1)*step(1.05-y,.1)*.35,(.008,.018,.07),.004); c.lay(line(y-1.092,.004),(.006,.012,.05),-.001)
        for s in (0.,np.pi): u=(np.mod(t-s+np.pi,2*np.pi)-np.pi)*.30; c.words('ALPINE SKI PRO',u,y,0,.955,.060,y<1.05,(.78,.80,.82),wide=.62)
        return c.rim(.03,.8,61).done()
    L={'cover':hard(lathe([(.330,0),(.315,.03),(.215,.32),(.165,.60),(.215,.86),(.375,1.055),(.400,1.085),(.400,1.105),(.390,1.112)],16),cover,1.)}
    for k,(x,z) in enumerate(((.17,.10),(-.09,.21),(-.20,-.12))): L[f'cup {k}']=cup((x,1.112,z),k)
    L['flask']=hard(put(lathe([(.045,0),(.048,.004),(.048,.205),(.036,.235),(.036,.275),(.030,.285)],12),(.03,1.112,-.10)),lambda a:Coat(a,(.55,.56,.57),.26,1.).grain(.05,.04,.06,62).lay(step(a[0][:,1]-.232),(.020,.021,.023),0,.45,0.).done(),.9); return L
def tv(w=1.22,h=.69,y=1.46):
    """a screen on its stand, for those who cannot see the big one"""
    L={}; dark=lambda s:(lambda a: Coat(a,(.017,.018,.020),.46).grain(.004,0,.05,s,.00003).icing(.25,s).done())
    L['tv']=hard(join(box(w+.03,h+.03,.045,.008,(0,y,-.026)),box(w*.55,h*.5,.05,.015,(0,y-.05,-.07)),slab(.07,y+.1,.05,(0,(y+.1)/2,-.105)),box(.72,.018,.50,.006,(0,.009,-.10)),slab(.42,.018,.30,(0,.72,.0))),dark(65),.7)
    L['tv picture']=dict(hard(shift(slab(w,h,.002,(0,0,0),[(0,1),(0,-1),(1,1),(1,-1),(2,-1)]),(0,0,0)),lambda a:Coat(a,(.01,.01,.01),.2).done(),.05),mat='led',print=(-w/2,-h/2,w/2,h/2)); L['tv picture']['P']=L['tv picture']['P']+[0,y,-.001]; return L
def case(w=.82,h=.66,d=.62):
    """a flight case on its wheels: black board, aluminium edges, ball corners, sunk handles"""
    def side(a):
        R,N,X=a; y0=.10+h/2; q=np.stack([w/2-np.abs(R[:,0]),h/2-np.abs(R[:,1]-y0),d/2-np.abs(R[:,2])],1); face=np.abs(N).argmax(1); q[np.arange(len(q)),face]=9; e=q.min(1); c=Coat(a,(.020,.021,.024),.55).grain(.004,.05,.05,70,.0002); low=R[:,1]<.095
        c.lay(step(.030-e)*~low,(.58,.59,.60),.001,.32,1.); c.lay(line(e-.030,.0015)*~low,(.01,.01,.01),-.001); c.lay(line(R[:,1]-y0-h*.18,.012)*(face!=1),(.52,.53,.54),.0008,.35,1.); c.lay(line(R[:,1]-y0-h*.18,.0014)*(face!=1),(.01,.01,.01),-.002)
        for u in (R[:,0]*np.sign(N[:,2]),):
            for k in (-.24,.24): c.lay(step(.055-np.abs(u-k))*step(.055-np.abs(R[:,1]-y0-h*.18))*(face==2),(.45,.46,.47),-.004,.35,1.); c.lay(step(.018-np.abs(u-k))*step(.030-np.abs(R[:,1]-y0-h*.18))*(face==2),(.60,.61,.62),.004,.3,1.)
            c.words('ALPINE SKI PRO',u,R[:,1],0,y0-h*.16,.070,face==2,(.74,.75,.76))
        c.lay(step(.075-np.abs(R[:,2]))*step(.050-np.abs(R[:,1]-y0+.02))*(face==0),(.010,.010,.011),-.006,.6); return c.icing(.45,71).rim(.03,1.,72).done()
    wheels=[join(lathe([(.012,-.018),(.048,-.018),(.050,-.012),(.050,.012),(.048,.018),(.012,.018)],10),) for _ in range(4)]; M=np.array([[0,1,0],[1,0,0],[0,0,-1]],float); out=[box(w,h,d,.010,(0,.10+h/2,0))]
    for m,(x,z) in zip(wheels,((-1,-1),(1,-1),(1,1),(-1,1))): p=(x*(w/2-.10),.05,z*(d/2-.09)); out.append(dict(m,P=m['P']@M.T+p,R=m['R']@M.T+p,F=m['F'][:,::-1])); out.append(slab(.06,.06,.05,(p[0],.082,p[2])))
    return {'case':hard(join(*out),side,.85)}
# skis: how wide, how thick and how high they are along their length, from the tail to the tip
SKI=np.array([(0,.066,.006,.012),(.012,.088,.008,.004),(.06,.0915,.009,.0),(.22,.078,.013,.004),(.42,.069,.021,.007),(.58,.068,.020,.007),(.76,.079,.013,.004),(.905,.0985,.008,.0),(.945,.094,.007,.010),(.975,.072,.006,.034),(.994,.034,.005,.058)])
def ski(long=2.02,paint_=0):
    """a pair held base to base, standing on its tails: up is y, wide is x"""
    s,w,t,z=SKI.T; y=s*long; P=[]; F=[]
    for q in range(len(s)): P+=[(-w[q]/2,y[q],z[q]),(w[q]/2,y[q],z[q]),(w[q]/2-.003,y[q],z[q]+t[q]),(-w[q]/2+.003,y[q],z[q]+t[q])]
    for q in range(len(s)-1):
        for i in range(4): a,b=q*4+i,q*4+(i+1)%4; F+=[(a,b,b+4),(a,b+4,a+4)]
    F+=[(0,2,1),(0,3,2)]; n=4*(len(s)-1); F+=[(n,n+1,n+2),(n,n+2,n+3)]; one=solid(P,F); v=(np.cross(one['P'][one['F'][:,1]]-one['P'][one['F'][:,0]],one['P'][one['F'][:,2]]-one['P'][one['F'][:,0]])*(one['P'][one['F']].mean(1)-one['P'].mean(0))).sum(); one['F']=one['F'] if v>0 else one['F'][:,::-1]
    fit=join(one,slab(.074,.070,.030,(0,long*.545,.052),[(2,-1)]),slab(.040,.050,.024,(0,long*.545+.055,.046),[(2,-1)]),slab(.052,.060,.050,(0,long*.545-.345,.058),[(2,-1)]),slab(.036,.075,.016,(0,long*.545-.395,.066),[(2,-1)]),slab(.054,.50,.016,(0,long*.545-.17,.028),[(2,-1)])); main,second=(((.52,.020,.022),(.80,.81,.82)),((.012,.045,.24),(.44,.66,.05)))[paint_]
    def top(a):
        R,N,X=a; x,y=R[:,0],R[:,1]/long; c=Coat(a,main,.24); up=N[:,2]>.5; base=(N[:,2]<-.5)&(R[:,2]<.07); c.lay(step(np.abs(x*3.2)+.62-y*1.9,.01)*up,second); c.lay(line(np.abs(x)-.026,.002)*up,(.03,.03,.035)); c.words('ALPINE',R[:,1],-x,long*.79,0,.040,up,(.86,.86,.86) if paint_ else (.03,.03,.035)); c.words('SKI PRO',R[:,1],-x,long*.20,0,.036,up,(.86,.86,.86))
        c.lay(base,(.022,.022,.025),0,.35); c.lay((np.abs(N[:,0])>.6)*(R[:,2]<.030),(.05,.05,.055),0,.4); hold=(R[:,2]>z.max()*0+.031)&(np.abs(R[:,1]-long*.545+.17)<.30); c.lay(hold,(.026,.027,.030),0,.42); c.lay(hold*step(R[:,2]-.0665)*step(.018-np.abs(x)),main,.0004,.3); c.lay(hold*line(R[:,2]-.0365,.0015),(.50,.51,.52),0,.35,1.); return c.icing(.3,74).done()
    M=np.diag([-1.,1.,-1.]); return hard(dict(join(fit,dict(fit,P=fit['P']@M.T,R=fit['R'])),),top,1.25)
def rack():
    """five pairs of racing skis on their stand; the skis lean toward -x"""
    L={}; lean=.17; high=1.455; z1=.62; slot=[-.44+.18*k for k in range(6)]; at=lambda y: -lean*y-.036; blue=lambda a:powder(a,(.030,.075,.23),.42,40,.04)
    L['rack']=hard(join(*[bar((at(0),0,s*z1),(at(1.5),1.5,s*z1),.019,7) for s in (-1,1)],*[bar((at(1.44)-.012,1.44,s*z1),(-.56,0,s*z1),.016,7) for s in (-1,1)],*[bar((at(.36),.36,s*z1),(-.50,.36,s*z1),.011,6) for s in (-1,1)],*[bar((at(y),y,-z1-.03),(at(y),y,z1+.03),.0165,7) for y in (.36,high)]),blue,.62)
    L['pegs']=hard(join(*[bar((at(high)+.01,high,z-.09),(at(high)+.16,high+.012,z-.09),.0125,6) for z in slot+[slot[-1]+.18]],slab(.095,.010,1.20,(.005,.037,0))),lambda a:rubber(a,(.020,.020,.021),47),.62)
    L['sill']=hard(slab(.155,.036,1.26,(.005,.016,0)),lambda a:wood(a,(.36,.23,.12),55,1.2,2,.010),.62); c=np.hypot(1,lean); up=np.array([-lean,1,0])/c; out=np.array([1,lean,0])/c; M=np.stack([out,up,np.cross(out,up)],1); foot=lambda k: np.array([-lean*.041,.043,slot[k]])
    # the pairs stand with their edges to the rack
    for p,slots in ((0,(0,2,5)),(1,(1,4))): q=ski(paint_=p); L[f'skis {p}']=also(dict(q,P=q['P']@M.T+foot(slots[0])),*[(np.eye(3),foot(k)-foot(slots[0])) for k in slots[1:]])
    return L
def bench():
    """a wooden bench on steel trestles, along x"""
    L={'slats':hard(join(*[slab(2.4,.036,.120,(0,.461,z)) for z in (-.132,0,.132)]),lambda a:wood(a,(.43,.27,.135),60,1.1,0,0.),.72)}; leg=lambda x: [bar((x,0,s*.165),(x,.43,s*.150),.015,6) for s in (-1,1)]+[bar((x,.428,-.16),(x,.428,.16),.015,6),bar((x,.14,-.158),(x,.14,.158),.0105,5)]
    L['trestles']=hard(join(*leg(-.95),*leg(.95),bar((-.95,.14,0),(.95,.14,0),.0105,5)),lambda a:powder(a,seed=64,snow=.035),.55); return L
def on_table(y):
    """what waits on the table of the organisers: hot drinks, lists, a radio, a box of bibs"""
    L={}; steel_=lambda seed:(lambda a: Coat(a,(.55,.56,.57),.28,1.).grain(.05,.04,.06,seed).lay(step(a[0][:,1]-.30),(.020,.021,.023),0,.45,0.).done())
    L['jug']=hard(put(lathe([(.105,0),(.112,.01),(.112,.30),(.095,.345),(.04,.37),(.04,.395)],12),(-.56,y,-.10)),steel_(80),.7); L['cup 0'],L['cup 1']=cup((-.34,y,.02),3),cup((-.39,y,.13),4)
    L['bibs']=hard(put(join(slab(.42,.24,.32,(0,.12,0),[(1,-1)]),slab(.36,.05,.26,(0,.255,0),[(1,-1)])),(.55,y,-.06),12.),lambda a:Coat(a,(.44,.33,.21),.85).grain(.2,.05,.03,81).lay(a[0][:,1]>.242,(.80,.81,.82)).lay((a[0][:,1]>.242)*line(np.mod(a[0][:,0],.09)-.045,.004),(.47,.02,.022)).words('BIBS 1-60',a[0][:,0],a[0][:,1],0,.13,.055,a[1][:,2]>.7,(.05,.05,.05)).done(),.7)
    def page(a): R=a[0]; u,v=R[:,0],-R[:,2]; c=Coat(a,(.80,.80,.78),.86); c.words('START LIST',u,v,-.01,.115,.016,1.,(.05,.06,.10)); return c.lay(step(.0030-np.abs(np.mod(v+.14,.0115)-.0056))*step(.088-np.abs(u))*step(.095-v)*step(v+.128)*(np.sin(u*260+np.floor((v+.14)/.0115)*2.1)>-.45),(.14,.15,.19)).done()
    L['lists']=hard(join(*[put(slab(.21,.004+.004*k,.297,(0,.002+.002*k,0),[(1,-1)]),(x,y,z),t) for k,(x,z,t) in enumerate(((.02,.06,8.),(.24,.02,-12.)))]),page,.9)
    L['radio']=hard(put(join(slab(.058,.12,.036,(0,.06,0),[(1,-1)]),bar((-.018,.12,0),(-.020,.25,-.003),.006,5)),(-.17,y,-.12),20.),lambda a:Coat(a,(.022,.023,.025),.55).lay((a[1][:,2]>.7)*step(.018-np.abs(a[0][:,0]))*step(.011-np.abs(a[0][:,1]-.082)),(.10,.13,.09),0,.15).done(),.8); return L
def table():
    """a folding table under its fitted cloth, with what the organisers need"""
    from cloths import cover,fabric; w,d,h=1.60,.72,.755; low=.05
    r=webs.once('table',cover,w=w,d=d,h=h,low=low,fine=.021,steps=3600,seed=3)
    def dye(R):
        x,v=R[:,0],R[:,2]; n=len(R); C=np.tile(np.array([.010,.026,.100]),(n,1)); z=np.zeros(n); q=np.full(n,.74); st=(C,np.zeros((n,3)),z,q); e=np.minimum(w/2+h-low-np.abs(x),d/2+h-low-np.abs(v)); paint.lay(st,line(e-.028,.0010),(.006,.014,.055),h=-.0010); paint.lay(st,line(e-.075,.014),(.36,.53,.045)); im=paint.words('ALPINE SKI PRO','700-normal'); f=.120/120.
        for s in (1,-1): paint.lay(st,paint.nd_.map_coordinates(im,[(v*s-d/2-.27)/f+im.shape[0]/2,x*s/f+im.shape[1]/2],order=1,mode='constant')*(v*s>d/2),(.80,.82,.84),h=.0002)
        return st
    q=fabric(r['P'],r['F'],r['R'],dye,1); return {'cloth':dict(q,kind='woven',dens=.50,budget=900,reach=.025),**on_table(h+.010)}
