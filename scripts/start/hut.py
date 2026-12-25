"""hut.py : what stands in the start house, and the start gate. Places are those of the start frame: x across (the racer's left is +x), z down the piste, y from the floor; metres."""
import numpy as np; from solid import *; import coat; from coat import Coat,steel,powder,plastic,rubber,wood,paper,line,step,noise
WALL,REAR=4.0,-1.07; TOP=1.0095; DESK=np.array([-3.05,0,1.36]); BLACK=(.022,.024,.027)
def hard(m,paint_,dens=1.,**k): return dict(m,kind='solid',coat=paint_,dens=dens,**k)
def frame(o,yaw=0.):
    """a small group with its own axes"""
    return lambda m,at=(0,0,0),turn=0.: put(put(m,at,turn),o,yaw)
# --- the start gate -------------------------------------------------------------------------------------------------
HINGE,ARM=.43,.70
def gate():
    """origin on the snow under the hinge. The post stands beside it, away from the racer"""
    L={}; px=.088
    L['post']=hard(put(join(box(.050,.70,.050,.0045,(0,.037,0))),(px,0,0)),lambda a:(lambda c:(c.lay(line(np.abs(a[0][:,0])-.0125,.0022)*step(np.abs(a[0][:,2])-.02),(.05,.05,.05),-.0016,.6,.2),c.lay(line(np.abs(a[0][:,2])-.0125,.0022)*step(np.abs(a[0][:,0])-.02),(.05,.05,.05),-.0016,.6,.2),c.snow(.035,seed=2))[-1].done())(Coat(a,(.58,.59,.60),.38,1.).grain(.08,.05,.07,1)),2.4)
    L['foot']=hard(put(plate(rounded(.17,.17,.03),.010,.003,(0,.004,0)),(px,0,0)),lambda a:(lambda c:([c.screw(a[0][:,0],a[0][:,2],x,z,.008) for x in (-.062,.062) for z in (-.062,.062)],c.snow(.012,.9,3))[-1].done())(Coat(a,(.30,.31,.32),.5,1.).grain(.05,.1,.1,4)),1.6)
    L['collar']=hard(put(box(.072,.034,.072,.005,(0,.338,0)),(px,0,0)),lambda a:(lambda c:(c.screw(a[0][:,1],a[0][:,2],.338,0,.0075,np.abs(a[0][:,0])>.03),c.lay(line(a[0][:,0],.0012)*step(np.abs(a[0][:,2])-.03),(.01,.01,.01),-.001))[-1].done())(Coat(a,BLACK,.45).grain(.004,0,.05,5,.00003)),2.4)
    def body(a):
        R,N,X=a; c=Coat(a,(.050,.053,.058),.50).grain(.0028,.05,.05,6,.00007); front=N[:,2]>.7; back=N[:,2]<-.7; lid=R[:,1]>.026; c.lay(line(R[:,1]-.026,.0010),(.006,.006,.006),-.0012,.8); c.lay(lid,(.74,.13,.012),0,.42)
        for u in (-.050,.050): [c.screw(R[:,0],R[:,2],u,v,.0042,N[:,1]>.7) for v in (-.036,.036)]
        c.words('START',R[:,0],R[:,1],-.004,-.002,.026,front,(.80,.80,.80)); c.words('ALPINE SKI PRO',R[:,0],R[:,1],-.004,-.026,.0095,front,(.55,.56,.58)); c.disc(R[:,0],R[:,1],.049,-.002,.0036,front,color=(.03,.03,.03),h=-.0004); c.disc(R[:,0],R[:,1],.049,-.002,.0026,front,color=(.10,.80,.16),h=.0006,rough=.15)
        [c.disc(R[:,0],R[:,1],u,-.014,.0085,back,color=k,h=.0008,rough=.35) for u,k in ((-.030,(.45,.02,.02)),(.0,(.012,.012,.012)),(.030,(.02,.10,.42)))]; [c.disc(R[:,0],R[:,1],u,-.014,.0034,back,color=(.6,.5,.2),h=-.0010,metal=1.,rough=.3) for u in (-.030,0,.030)]
        c.words('A    B    C',R[:,0]*-1,R[:,1],0,.004,.0085,back,(.6,.6,.6)); return c.dust(.18,3).done()
    L['head']=hard(put(box(.128,.100,.096,.0075),(.100,HINGE,0)),body,4.)
    lug=plate(np.vstack([[(.040+.0*k,.026*k) for k in (-1,1)],[(-.024*np.cos(t),-.026*np.sin(t)) if False else (.026*np.cos(t),.026*np.sin(t)) for t in np.linspace(np.pi/2,3*np.pi/2,9)]]),.012,.0025)
    L['lug above']=hard(put(lug,(0,HINGE+.036,0)),lambda a:(lambda c:c.screw(a[0][:,0],a[0][:,2],0,0,.0085,a[1][:,1]>.7).done())(Coat(a,(.52,.53,.54),.34,1.).grain(.02,.05,.08,7)),3.)
    L['lug below']=hard(put(lug,(0,HINGE-.036,0)),lambda a:(lambda c:c.screw(a[0][:,0],a[0][:,2],0,0,.0085,a[1][:,1]<-.7).done())(Coat(a,(.52,.53,.54),.34,1.).grain(.02,.05,.08,8)),2.)
    for k,(u,col) in enumerate(((-.030,(.42,.02,.02)),(0,(.012,.012,.012)))):
        L[f'plug {k}']=hard(tube([(.100+u,HINGE-.014,-.048),(.100+u,HINGE-.014,-.082)],[.0080,.0062],10),lambda a,col=col:Coat(a,col,.45).grain(.004,.05,.05,9,.0001).done(),2.)
        L[f'lead {k}']=hard(tube([(.100+u,HINGE-.014,-.078),(.100+u*.7,HINGE-.030,-.118),(.108+u*.4,.20,-.105),(.118+.010*k,.02,-.096),(.150+.012*k,-.03,-.150)],.0036,7,.05),lambda a,k=k:rubber(a,((.10,.012,.012) if k==0 else (.016,.016,.017)),10+k),1.2)
    for k,y in enumerate((.255,.12)): L[f'tie {k}']=hard(put(box(.0535,.0045,.0535,.0012),(px,y,0)),lambda a:rubber(a,(.012,.012,.012),12),1.5)
    return L
def wand():
    """origin at the hinge; the arm points to the racer (-x) and turns with the hub"""
    L={}
    L['hub']=hard(lathe([(.0165,-.029),(.0205,-.027),(.0215,-.024),(.0215,-.012),(.0185,-.010),(.0185,.010),(.0215,.012),(.0215,.024),(.0205,.027),(.0165,.029)],20),lambda a:Coat(a,(.50,.51,.52),.32,1.).grain(.02,.05,.07,13).done(),3.)
    L['clamp']=hard(put(tube([(0,0,0),(.050,0,0)],.0125,12),(-.014,0,0),180),lambda a:(lambda c:(c.lay(line(np.mod(a[0][:,1],.0060)-.0030,.0009),(.01,.01,.01),-.0008))[-1].done() if False else c.lay(line(np.mod(a[0][:,1],.0060)-.0030,.0009),(.01,.01,.01),-.0008).done())(Coat(a,(.045,.047,.050),.42).grain(.006,.05,.05,14)),2.6)
    L['arm']=hard(tube([(-.050,0,0),(-.375,0,0)],[.0062,.0056],10),lambda a:Coat(a,(.030,.032,.036),.30).grain(.003,.12,.05,15).lay(line(a[0][:,1]-.010,.004),(.62,.62,.62)).done(),2.6)
    L['sleeve']=hard(tube([(-.345,0,0),(-.38,0,0),(-ARM+.011,0,0),(-ARM,0,0)],[.0090,.0112,.0112,.0112],14,0,'round'),lambda a:(lambda c,s:(c.lay(np.maximum(line(s-.085,.022),line(s-.235,.022)),(.80,.80,.78)),c.lay(line(np.mod(s,.019)-.0095,.0006),(.25,.04,.01),-.0005))[-1].grain(.012,.10,.06,16,.00025).done())(Coat(a,(.80,.115,.010),.62),a[0][:,1]),2.6)
    return L
# --- the timing desk ------------------------------------------------------------------------------------------------
SCREENS=((-.30,.20,.60),(.36,-.22,.50)); LID=18.
def monitor(L,name,x,turn,wide):
    g=frame(DESK+[x,1.16+wide*.3,-.10],np.degrees(turn)); h=wide*.6; low=1.16+h/2-TOP
    def shell(a): c=Coat(a,(.020,.021,.023),.50).grain(.0016,0,.04,20,.00003); R=a[0]; c.lay(line(np.abs(R[:,0])-wide*.30,.0016)*step(-R[:,2]-.02)*step(h*.30-np.abs(R[:,1])),(.004,.004,.004),-.0012); c.lay(np.maximum(0,line(np.mod(R[:,1],.010)-.005,.0018))*step(-R[:,2]-.027)*step(wide*.24-np.abs(R[:,0]))*step(R[:,1]-h*.10)*step(h*.30-R[:,1]),(.003,.003,.003),-.0016); return c.words('ALPINE TIMING',-R[:,0],R[:,1],0,-h*.12,.013,R[:,2]<-.02,(.22,.22,.23)).done()
    L[name+' shell']=hard(g(join(box(wide+.024,h+.034,.015,.0035,(0,-.005,.0085)),box(wide*.90,h*.86,.030,.012,(0,-.006,-.010)),box(wide*.62,h*.60,.022,.009,(0,-.010,-.030)))),shell,.9); L[name+' neck']=hard(g(join(box(.058,low-.02,.015,.004,(0,-(low+.02)/2,-.047)),box(.09,.09,.014,.004,(0,-.01,-.045)))),lambda a:Coat(a,(.34,.35,.36),.36,1.).grain(.03,.04,.05,21).done(),1.); L[name+' foot']=hard(g(plate(rounded(.245,.185,.022,3),.009,.0025),(0,-low+.0050,-.025)),lambda a:plastic(a,(.024,.025,.027),.42,22),.9)
    for k,u in enumerate((-.035,.030)): L[f'{name} lead {k}']=hard(g(tube([(u,-.05,-.040),(u,-.10,-.062),(u*1.6,-low+.09,-.075),(u*2.2,-low+.006,-.105),(u*3,-low+.005,-.215-.02*k)],.0032,6,.05)),lambda a:rubber(a,(.014,.014,.015),23),.6)
def laptop(L):
    g=frame(DESK+[.02,TOP,.20]); w,d=.345,.235; t=np.radians(LID)
    def base(a):
        R,N,X=a; c=Coat(a,(.40,.41,.43),.36,.9).grain(.0012,0,.05,24,.00002); up=N[:,1]>.7; u,v=R[:,0],-R[:,2]; k=up*step(.150-np.abs(u))*step(v+.012)*step(.098-v); c.lay(k,(.030,.031,.034),-.0008,.6,0.); row=np.floor((v+.012)/.0183); s=u+.0045*row; f=np.abs(np.mod(s,.0200)-.0100); q=np.abs(np.mod(v+.012,.0183)-.00915); key=k*step(.0086-f)*step(.0078-q)*np.where((row==0)&(np.abs(u)<.058),0,1); c.lay(key,(.020,.021,.023),.0014,.48); c.lay(k*(row==0)*step(.055-np.abs(u))*step(.0078-q),(.020,.021,.023),.0014,.48); c.lay(key*step(.0022-np.abs(f-.0005))*step(.0024-q),(.50,.50,.52),0); c.lay(up*step(.052-np.abs(u))*step(.034-np.abs(v+.062)),None,-.0004,.22); return c.lay(line(R[:,1]-.0005,.0007),(.05,.05,.05),-.0005).done()
    L['laptop base']=hard(g(box(w,.014,d,.0028),(0,.0095,0)),base,1.5)
    def lid(a): R=a[0]; c=Coat(a,(.40,.41,.43),.34,.9).grain(.0012,0,.05,25,.00002); c.lay(a[1][:,2]>.5,(.008,.008,.009),0,.12,0.); return c.words('ALPINE SKI PRO',-R[:,0],R[:,1],0,.0,.022,a[1][:,2]<-.5,(.10,.10,.11)).done()
    m=box(w,.222,.0062,.0022,(0,.111,0)); M=np.array([[1,0,0],[0,np.cos(t),np.sin(t)],[0,-np.sin(t),np.cos(t)]]); L['laptop lid']=hard(put(m,DESK+[.02,TOP+.0150,.20-d/2+.004],M=M),lid,1.); L['laptop hinge']=hard(g(put(tube([(-.12,0,0),(.12,0,0)],.0046,8),(0,.0150,-d/2+.003))),lambda a:plastic(a),.6)
def console(L):
    """the clock that prints the times"""
    g=frame(DESK+[-.46,TOP,.17],8.); m=box(.255,.075,.215,.007,(0,.0385,0)); up=m['P'][:,1]>.05; slope=lambda z: .5-z/.215; m['P'][up,1]+=.030*slope(m['P'][up,2])
    def face(a):
        R,N,X=a; c=Coat(a,(.088,.094,.104),.52).grain(.0022,.04,.04,26,.00005); t=N[:,1]>.6; u,v=R[:,0],-R[:,2]; c.lay(t*step(.118-np.abs(u))*step(.098-np.abs(v)),(.040,.043,.048),-.0006); l=t*step(.050-np.abs(u+.058))*step(.0165-np.abs(v-.052)); c.lay(t*step(.055-np.abs(u+.058))*step(.0215-np.abs(v-.052)),(.008,.008,.009),0,.2); c.lay(l,(.30,.37,.20),-.0010,.15); c.words('27  1:21.48',u,v,-.058,.052,.017,l,(.03,.045,.02),wide=.09)
        fx,fy=np.mod(u+.108,.0205)-.01025,np.mod(v+.086,.0215)-.01075; pad=t*step(.0512-np.abs(u+.0568))*step(.0430-np.abs(v+.043)); ky=pad*step(.0078-np.abs(fx))*step(.0072-np.abs(fy)); c.lay(ky,(.30,.31,.33),.0022,.5); c.lay(ky*step(.0026-np.hypot(fx,fy)),(.03,.03,.03)); p2=t*step(.030-np.abs(u-.068))*step(.045-np.abs(v+.040)); fx2,fy2=np.mod(u-.038,.030)-.015,np.mod(v+.085,.030)-.015; k2=p2*step(.0115-np.hypot(fx2,fy2)); c.lay(k2,np.where((np.floor((v[:,None]+.085)/.030)%2)>0,(.02,.30,.08),(.45,.03,.02)),.0024,.42); slot=t*step(.036-np.abs(u-.068))*step(.004-np.abs(v-.062)); c.lay(t*step(.042-np.abs(u-.068))*step(.020-np.abs(v-.060)),(.020,.021,.023),.0010); c.lay(slot,(.002,.002,.002),-.003); return c.words('ALPINE TIMING',u,R[:,1],0,.030,.013,N[:,2]>.7,(.62,.63,.65)).done()
    L['console']=hard(g(m),face,1.9); n=18; s=np.linspace(0,1,n); ang=np.interp(s,[0,.35,1],[1.45,1.1,-1.9]); y=np.r_[0,np.cumsum(np.sin(ang[:-1]))]*.0112; z=-np.r_[0,np.cumsum(np.cos(ang[:-1]))]*.0112; P=np.stack([np.stack([np.full(n,x),.090+y,-.062+z*.8],1) for x in np.linspace(.040,.096,3)],1)
    def strip(a): u,v=a[0][:,1],a[0][:,0]; c=Coat(a,(.80,.80,.77),.8); r=np.floor(v*15); q=np.mod(v*15,1.); return c.lay(step(.30-np.abs(q-.5),.02)*(np.sin(u*47+r*2.3)>-.35)*step(.40-np.abs(u-.5),.02),(.10,.10,.13)).done()
    L['strip of times']=hard(g(sheet(P)),strip,2.)
def small(L):
    """what the timekeepers use and drink"""
    g=frame(DESK+[.42,TOP,.17],-14.); L['board']=hard(g(box(.228,.0042,.312,.0015,(0,.0022,0))),lambda a:wood(a,(.20,.115,.055),27,.3),.9)
    def page(a): R=a[0]; u,v=R[:,0],-R[:,2]; c=Coat(a,(.80,.80,.78),.86); r=np.floor((v+.14)/.0115); q=np.mod(v+.14,.0115); on=step(.092-np.abs(u))*step(.095-v)*step(v+.128); c.lay(on*line(q-.0002,.00035),(.35,.36,.40)); c.lay(on*step(.0028-np.abs(q-.0056))*(np.sin(u*260+r*2.1)>-.45)*(np.sin(u*37+r*1.3)>-.55),(.14,.15,.19)); return c.words('START LIST',u,v,-.030,.118,.017,1.,(.05,.06,.10)).lay(step(.004-np.abs(v-.101))*step(.092-np.abs(u)),(.03,.09,.33)).done()
    L['page']=hard(g(box(.206,.0010,.285,.0004,(0,.0050,.006))),page,1.7); L['clip']=hard(g(join(box(.090,.010,.020,.003,(0,.0085,-.140)),put(tube([(-.030,0,0),(-.030,.012,-.008),(.030,.012,-.008),(.030,0,0)],.0022,8,.008),(0,.010,-.146)))),lambda a:steel(a,.25,seed=28),1.); L['pen']=hard(g(put(tube([(-.068,0,0),(.058,0,0),(.068,0,0)],[.0042,.0042,.0014],8),(.030,.0098,.050),35)),lambda a:Coat(a,(.02,.07,.36),.3).lay(step(a[0][:,1]-.10),(.75,.75,.75)).done(),1.2)
    r=frame(DESK+[.262,TOP,.02],25.)
    def talk(a): R,N=a[0],a[1]; c=Coat(a,(.022,.023,.025),.55).grain(.0016,0,.04,29,.00005); f=N[:,2]>.6; q=np.hypot(np.mod(R[:,0]+.0025,.005)-.0025,np.mod(R[:,1]+.0025,.005)-.0025); c.lay(f*step(.0013-q)*step(.018-np.abs(R[:,0]))*step(.017-np.abs(R[:,1]-.030)),(.002,.002,.002),-.0012); c.lay(f*step(.018-np.abs(R[:,0]))*step(.011-np.abs(R[:,1]-.082)),(.10,.13,.09),-.0005,.15); return c.lay(f*line(R[:,1]-.105,.0012),(.40,.05,.02)).done()
    L['radio']=hard(r(box(.056,.118,.034,.005,(0,.059,0))),talk,2.); L['aerial']=hard(r(tube([(-.016,.112,0),(-.016,.128,0),(-.0165,.255,-.004)],[.0072,.0062,.0042],8,0,'round')),lambda a:rubber(a,(.014,.014,.015),30),1.); L['radio knob']=hard(r(tube([(.012,.114,0),(.012,.130,0)],.0068,12)),lambda a:Coat(a,(.02,.02,.022),.5).lay(line(np.mod(np.arctan2(a[0][:,2],a[0][:,0]),.523)-.26,.09),(.006,.006,.006),-.0006).done(),1.4)
    L['flask']=hard(put(lathe([(.0345,.0),(.0370,.004),(.0370,.176),(.0350,.186),(.0285,.198),(.0285,.204),(.0315,.206),(.0315,.262),(.0290,.267)],22),DESK+[-.50,TOP,-.24]),lambda a:(lambda c:c.lay(step(a[0][:,1]-.202),(.020,.021,.023),0,.45,0.).lay(line(a[0][:,1]-.202,.0012),(.01,.01,.01),-.001,.8,0.).done())(Coat(a,(.55,.56,.57),.28,1.).grain(.05,.04,.06,31)),.8)
    for k,(x,z) in enumerate(((-.375,-.255),(.085,-.235),(.565,-.02))): L[f'cup {k}']=hard(put(lathe([(.0265,0),(.0275,.002),(.0375,.094),(.0400,.097),(.0400,.101),(.0365,.103),(.0350,.110),(.0320,.111)],20),DESK+[x,TOP,z],k*70),lambda a:Coat(a,(.74,.74,.72),.6).lay(step(.030-np.abs(a[0][:,1]-.050)),(.42,.045,.03)).words('ALPINE SKI PRO',np.arctan2(a[0][:,0],a[0][:,2])*.034,a[0][:,1],0,.050,.0125,1.,(.80,.80,.78)).lay(step(a[0][:,1]-.0945),(.022,.022,.023),0,.42).done(),1.1)
def desk():
    L={}; [monitor(L,f'screen {k}',*q) for k,q in enumerate(SCREENS)]; laptop(L); console(L); small(L)
    for k,(x,z) in enumerate(((-.57,-.28),(.57,-.28),(.57,.28),(-.57,.28))): L[f'desk leg {k}']=hard(put(tube([(0,.0,0),(0,.96,0)],.017,10),DESK+[x,0,z]),lambda a,k=k:powder(a,seed=32+k,snow=.03),.45); L[f'desk foot {k}']=hard(put(lathe([(.019,-.004),(.024,0),(.024,.022),(.019,.028)],12),DESK+[x,0,z]),lambda a:rubber(a),.5)
    return L
# --- skis -----------------------------------------------------------------------------------------------------------
LEAN=.17; SKI_X=-3.43; behind=lambda y: SKI_X-LEAN*y; SLOTS=[-.76+.17*k for k in range(6)]; RAIL_Y=1.455
def rack():
    L={}; rail=lambda y: behind(y)-.036; z0,z1=-.93,.27
    for k,z in enumerate((z0,z1)):
        L[f'rack side {k}']=hard(tube([(rail(0),0,z),(rail(1.50),1.50,z)],.019,10),lambda a,k=k:powder(a,(.030,.075,.23),.42,40+k,.04),.8); L[f'rack back leg {k}']=hard(tube([(rail(1.44)-.012,1.44,z),(-3.925,.0,z)],.016,10),lambda a,k=k:powder(a,(.030,.075,.23),.42,42+k,.04),.6); L[f'rack tie {k}']=hard(tube([(rail(.36),.36,z),(-3.87,.36,z)],.011,8),lambda a:powder(a,(.030,.075,.23),.42,44),.5)
        for j,(x) in enumerate((rail(0),-3.925)): L[f'rack foot {k}{j}']=hard(put(lathe([(.021,-.004),(.027,0),(.027,.020),(.021,.028)],12),(x,0,z)),lambda a:rubber(a),.5)
    for k,y in enumerate((.36,RAIL_Y)): L[f'rack rail {k}']=hard(tube([(rail(y),y,z0-.03),(rail(y),y,z1+.03)],.0165,10),lambda a,k=k:powder(a,(.030,.075,.23),.42,45+k),.8)
    for k in range(7): z=SLOTS[0]-.085+.17*k; y=RAIL_Y; L[f'peg {k}']=hard(tube([(rail(y)+.010,y,z),(rail(y)+.040,y,z),(rail(y)+.160,y+.012,z)],[.0085,.0125,.0125],10,0,'round'),lambda a,k=k:rubber(a,(.020,.020,.021),47+k),.9)
    L['sill']=hard(put(box(.155,.036,1.26,.004),(SKI_X+.005,.016,(z0+z1)/2)),lambda a:wood(a,(.36,.23,.12),55,1.2,2,.010),.8); L['sill rubber']=hard(put(box(.095,.008,1.20,.0025),(SKI_X+.005,.037,(z0+z1)/2)),lambda a:Coat(a,(.020,.020,.021),.85).lay(line(np.mod(a[0][:,2],.020)-.010,.0030),(.008,.008,.008),-.0022).snow(.024,.55,9).done(),.8); return L
# --- the bench, the rail of clothes, the extinguisher ----------------------------------------------------------------
BENCH_X,BENCH_TOP=3.69,.479; RAIL_X,RAIL_H=3.895,1.985
def bench():
    L={}
    for k,x in enumerate((-.132,0,.132)): L[f'slat {k}']=hard(put(box(.120,.036,2.50,.006),(BENCH_X+x,BENCH_TOP-.018,1.15)),lambda a,k=k:(lambda q:q)(slat(a,60+k)),1.25)
    for k,z in enumerate((.10,1.15,2.20)):
        L[f'trestle {k}']=hard(tube([(BENCH_X-.165,.0,z),(BENCH_X-.150,.426,z),(BENCH_X+.150,.426,z),(BENCH_X+.165,.0,z)],.0150,10,.05),lambda a,k=k:powder(a,seed=64+k,snow=.035),.7); L[f'cross {k}']=hard(tube([(BENCH_X-.158,.14,z),(BENCH_X+.158,.14,z)],.0105,8),lambda a:powder(a,seed=67),.5)
        for x in (-.165,.165): L[f'bench foot {k}{x}']=hard(put(lathe([(.017,-.004),(.0215,0),(.0215,.018),(.017,.024)],10),(BENCH_X+x,0,z)),lambda a:rubber(a),.4)
    L['bench brace']=hard(tube([(BENCH_X,.14,.10),(BENCH_X,.14,2.20)],.0105,8),lambda a:powder(a,seed=68),.4); return L
def slat(a,seed):
    c,z,r,m=wood(a,(.43,.27,.135),seed,1.1,2,0.); R=a[0]
    for v in (-1.05,0.,1.05):
        for u in (-.030,.030): q=Coat(a,(0,0,0)); q.c,q.z,q.r,q.m=c,z,r,m; q.screw(R[:,0],R[:,2],u,v,.0052,a[1][:,1]>.6); c,z,r,m=q.c,q.z,q.r,q.m
    return c,z,r,m
def clothes_rail(hooks):
    L={}; za,zb=-.20,2.52
    L['clothes rail']=hard(tube([(RAIL_X,RAIL_H,za-.04),(RAIL_X,RAIL_H,zb+.04)],.0165,10),lambda a:steel(a,.30,seed=70),.8)
    for k,z in enumerate((za,zb)):
        L[f'rail post {k}']=hard(tube([(RAIL_X,.03,z),(RAIL_X,RAIL_H-.004,z)],.0165,10),lambda a,k=k:steel(a,.34,seed=71+k,snow=.02),.6); L[f'rail foot {k}']=hard(tube([(3.52,.022,z),(3.985,.022,z)],.0165,10),lambda a,k=k:steel(a,.34,seed=73+k,snow=.02),.6); L[f'rail joint {k}']=hard(put(box(.046,.052,.050,.007),(RAIL_X,RAIL_H-.004,z)),lambda a:(lambda c:c.screw(a[0][:,1],a[0][:,2],0,0,.008,a[1][:,0]<-.6).done())(Coat(a,(.030,.031,.034),.5).grain(.004,0,.05,75,.00005)),1.2); L[f'rail brace {k}']=hard(tube([(RAIL_X-.27,.030,z),(RAIL_X-.005,.36,z)],.009,8),lambda a:steel(a,.36,seed=76),.5)
    for k,(at,on) in enumerate(hooks):
        # the point that holds the cloth hangs from the rail by a bent steel wire
        x,y,z=at; r=.0215; a=np.radians(np.linspace(-150,40,8)[::-1]); top=[(RAIL_X+r*np.sin(t)*-1 if False else RAIL_X-r*np.sin(np.pi/2-t+0),RAIL_H+r*np.cos(np.pi/2-t),z) for t in a]
        arc=[(RAIL_X+r*np.cos(t),RAIL_H+r*np.sin(t),z) for t in np.radians(np.linspace(-20,180,9))]; low=[(RAIL_X-r,RAIL_H-.012,z),(x,y+.030,z),(x,y-.004,z)] if on=='hanger' else [(RAIL_X-r,RAIL_H-.014,z),(x-.002,y+.012,z),(x-.004,y-.010,z),(x-.018,y-.018,z),(x-.028,y-.004,z)]
        L[f'hook {k}']=hard(tube(np.array(arc+low),.0024,7,.0),lambda a,k=k:steel(a,.22,seed=80+k),1.1)
    return L
def extinguisher():
    o=(3.72,0,2.95); L={}
    def bottle(a): R=a[0]; t=np.arctan2(R[:,0],R[:,2])*.076; y=R[:,1]; c=Coat(a,(.50,.012,.012),.24).grain(.05,.04,.05,90); c.lay(step(.018-y),(.02,.02,.02),0,.7); q=step(.062-np.abs(t))*step(.095-np.abs(y-.235)); c.lay(q,(.78,.78,.75),.0002,.4); c.lay(q*step(y-.300),(.02,.05,.22)); c.words('CO2',t,y,0,.314,.022,q,(.80,.80,.78)); c.words('5 KG',t,y,0,.275,.024,q,(.45,.012,.012)); r=np.mod(y,.0135); c.lay(q*step(.262-y)*step(.0030-np.abs(r-.0067))*(np.sin(t*230+np.floor(y/.0135)*2)>-.5)*step(.052-np.abs(t)),(.12,.12,.14)); return c.snow(.02,.8,12).done()
    L['bottle']=hard(put(lathe([(.068,-.004),(.0745,.003),(.0760,.010),(.0760,.395),(.0735,.425),(.064,.455),(.047,.480),(.028,.494),(.0195,.500),(.0195,.520)],28),o,-90.),bottle,1.4)
    L['valve']=hard(put(join(lathe([(.0180,.516),(.0215,.520),(.0215,.548),(.0160,.556)],14),box(.030,.030,.060,.005,(0,.560,.006))),o,-120.),lambda a:Coat(a,(.50,.42,.20),.3,1.).grain(.01,.05,.08,91).done(),1.); M=lambda t:np.array([[1,0,0],[0,np.cos(np.radians(t)),-np.sin(np.radians(t))],[0,np.sin(np.radians(t)),np.cos(np.radians(t))]])
    for k,(y,t) in enumerate(((.580,-13.),(.563,7.))): L[f'lever {k}']=hard(put(put(box(.022,.0065,.140,.002,(0,0,.050)),(0,y,-.004),M=M(t)),o,-120.),lambda a:powder(a,(.022,.022,.023),.4,92),1.)
    L['hose']=hard(put(tube([(0,.545,-.022),(0,.548,-.075),(0,.500,-.112),(0,.30,-.098),(0,.16,-.095)],.0095,9,.05),o,-120.),lambda a:Coat(a,(.016,.016,.017),.7).lay(line(np.mod(a[0][:,1],.008)-.004,.0010),(.006,.006,.006),-.0007).done(),.9); L['horn']=hard(put(tube([(0,.165,-.095),(0,.130,-.095),(0,.020,-.100)],[.011,.014,.027],12),o,-120.),lambda a:Coat(a,(.018,.018,.019),.55).grain(.01,.05,.05,93).done(),.9); return L
# --- the camera on the roof -----------------------------------------------------------------------------------------
def roofcam():
    """origin on the snow of the roof, looking down the piste (+z)"""
    L={}; y=.60; g=lambda m: put(put(m,(0,0,0),M=np.array([[1,0,0],[0,np.cos(.12),-np.sin(.12)],[0,np.sin(.12),np.cos(.12)]])),(0,y+.10,0))
    body=lambda a:(lambda c,R:(c.lay(line(np.abs(R[:,2]+.02)-.075,.0010),(.006,.006,.007),-.001),c.lay(line(np.mod(R[:,1],.012)-.006,.0022)*step(-R[:,2]-.10)*step(.05-np.abs(R[:,1])),(.004,.004,.004),-.0016),c.words('ALPINE SKI PRO',R[:,2],R[:,1],-.030,.045,.0165,a[1][:,0]<-.7,(.6,.6,.62)),c.dust(.75,20))[-1].done())(Coat(a,(.028,.029,.032),.5).grain(.003,0,.05,100,.00004),a[0])
    L['camera body']=hard(g(join(box(.150,.200,.330,.012,(0,0,-.060)),box(.05,.05,.20,.008,(0,.125,-.05)))),body,1.); L['camera lens']=hard(g(join(box(.205,.215,.360,.016,(0,.004,.270)),box(.120,.030,.18,.008,(0,.118,.25)))),body,1.)
    hood=box(.235,.240,.085,.006,(0,.004,.485))
    def glass(a): R=a[0]; c=Coat(a,(.018,.019,.021),.6).grain(.004,0,.05,101,.00004); f=a[1][:,2]>.6; r=np.hypot(R[:,0],R[:,1]-.004); c.lay(f*step(.108-np.maximum(np.abs(R[:,0]),np.abs(R[:,1]-.004))),(.004,.004,.005),-.004,.7); c.lay(f*step(.082-r),(.30,.31,.32),.002,.35,1.); c.lay(f*step(.074-r),(.006,.009,.020),-.001,.05,0.); return c.lay(f*step(.052-r)*.6,(.020,.012,.050),0,.05).dust(.75,21).done()
    L['camera hood']=hard(g(hood),glass,1.3); L['camera head']=hard(join(put(lathe([(.050,0),(.062,.006),(.062,.055),(.048,.066),(.040,.085),(.040,.100)],18),(0,y-.115,0)),put(box(.13,.030,.16,.006),(0,y-.012,0))),lambda a:Coat(a,(.040,.042,.046),.42).grain(.01,.05,.05,102).dust(.5,22).done(),.9); L['camera handle']=hard(tube([(.05,y-.02,-.08),(.10,y-.05,-.20),(.13,y-.13,-.46)],[.008,.008,.0125],9,0,'round'),lambda a:Coat(a,(.05,.052,.056),.4).lay(step(a[0][:,1]-.28),(.016,.016,.017),0,.8).done(),.7)
    for k,t in enumerate(np.radians((90,210,330))): u=np.array([np.cos(t),0,np.sin(t)]); f=u*.40+[0,-.06,0]; h=u*.045+[0,y-.095,0]; m=f+(h-f)*.52; L[f'camera leg {k}']=hard(join(tube([f,m+(h-f)*.05],.0125,9),tube([m,h],.0175,10),put(lathe([(.017,-.02),(.023,-.018),(.023,.018),(.017,.02)],12),m)),lambda a,k=k:Coat(a,(.045,.047,.050),.36).grain(.02,.05,.05,103+k).snow(.05,1.,23).done(),.7); L[f'spreader {k}']=hard(tube([(0,.16,0),f*.62+h*.38],.006,7),lambda a:powder(a,seed=106),.5)
    return L
# --- ski poles planted in the snow between the rack and the desk ------------------------------------------------------
# middle of the shaft (y, how far it bends), its radius from the grip down: those of the racer's poles (scripts/racer/gear.py)
SHAFT=[(-.065,0),(-.15,.016),(-.25,.052),(-.36,.086),(-.50,.108),(-.66,.112),(-.82,.098),(-.98,.070),(-1.11,.036),(-1.138,.028)]
THICK=[(0,.0102),(.12,.0095),(.30,.0092),(.50,.0086),(.70,.0078),(.85,.0070)]
def pole(L,name,at,yaw,lean,bent,color,seed):
    """origin in the middle of the fist, y up the pole, z towards the knuckles; at: the tip"""
    import os; from scipy.interpolate import CubicSpline; side=np.array([np.sin(np.radians(-73)),0,np.cos(np.radians(-73))]); C=np.array([side*(o if bent else 0)+[0,y,0] for y,o in SHAFT]); k=np.r_[0,np.cumsum(np.linalg.norm(np.diff(C,axis=0),axis=1))]; cs=CubicSpline(k,C); E=k[-1]
    up=np.array([lean[0],1,lean[1]]); up/=np.linalg.norm(up); x=np.array([np.cos(np.radians(yaw)),0,-np.sin(np.radians(yaw))]); z=np.cross(x,up); z/=np.linalg.norm(z); M=np.stack([np.cross(up,z),up,z],1); o=np.array(at,float)-M@C[-1]; to=lambda m: put(m,o,M=M)
    m=np.r_[np.linspace(0,E-.092,11 if bent else 6)]; r=np.interp(m,*np.array(THICK).T)
    def shaft(a):
        R=a[0]; y=R[:,1]; c=Coat(a,(.022,.023,.026),.30).grain(.0035,.06,.05,seed,.00002); c.lay(step(.245-np.abs(y-.295),.004),color,0,.28); [c.lay(line(y-v,.0035),(.80,.82,.84)) for v in (.044,.546,.558)]
        # words down the shaft, read from both sides
        for w in (1,-1): c.words('ALPINE SKI PRO',y,-R[:,2]*w,.295,0.,.0125,R[:,0]*w>0,(.86,.87,.88))
        return c.done()
    L[name+' shaft']=hard(to(tube([cs(v) for v in m],list(r),8)),shaft,1.1)
    e=[(E-.092,.0062),(E-.090,.0085),(E-.086,.0100),(E-.067,.0105),(E-.063,.0275),(E-.057,.0290),(E-.054,.0255),(E-.052,.0085),(E-.032,.0072)]; L[name+' basket']=hard(to(tube([cs(v) for v,_ in e],[r_ for _,r_ in e],12)),lambda a:(lambda c:c.snow(.09,.8,seed).done())(Coat(a,(.020,.021,.023),.55).grain(.004,.05,.05,seed+1,.00003)),.9)
    L[name+' tip']=hard(to(tube([cs(E-.034),cs(E-.008),cs(E)],[.0050,.0042,.0018],8)),lambda a:steel(a,.32,seed=seed+2),.8)
    import open3d as o3d; g=np.load(os.environ['RACER_WORK']+'/grip_hi.npz'); V,F=g['V'].astype(float)/100.,g['F']; F=F if (V[F[:,0]]*np.cross(V[F[:,1]],V[F[:,2]])).sum()>0 else F[:,::-1]; q=o3d.geometry.TriangleMesh(o3d.utility.Vector3dVector(V),o3d.utility.Vector3iVector(F.astype(np.int32))).simplify_quadric_decimation(520)
    def grip(a):
        R=a[0]; y=R[:,1]; c=Coat(a,(.026,.027,.030),.74).grain(.0030,.10,.05,seed+4,.00005); c.lay(line(np.mod(y+.002,.0072)-.0036,.0010)*step(.050-np.abs(y+.002)),(.014,.014,.015),-.0006); return c.lay(step(y-.0545,.001),color,0,.40).lay(line(y-.0540,.0010),(.010,.010,.011),-.0004).done()
    L[name+' grip']=hard(to(solid(np.asarray(q.vertices),np.asarray(q.triangles))),grip,1.5,crease=62.)
    # its strap hangs from the slot under the cap
    path=np.array([(.0535,-.010),(.0560,-.026),(.0440,-.040),(.010,-.046),(-.045,-.047),(-.088,-.043),(-.104,-.034),(-.094,-.026),(-.050,-.0245),(.005,-.0235),(.040,-.0225),(.0520,-.013)]); q=np.r_[0,np.cumsum(np.linalg.norm(np.diff(path,axis=0),axis=1))]; ps=CubicSpline(q,path)(np.linspace(0,q[-1],26)); w=np.linspace(-1,1,3)*.0098; twist=.35*np.sin(np.linspace(0,np.pi,26)); G=np.stack([np.stack([w*np.cos(t),np.full(3,a_),w*np.sin(t)-b_],1) for (a_,b_),t in zip(ps,twist)]); L[name+' strap']=hard(to(sheet(G)),lambda a:(lambda c:c.lay(line(np.abs(a[0][:,0])-.0070,.0010),color,0).done())(Coat(a,(.026,.027,.030),.85).grain(.0025,.12,.05,seed+3,.00008)),1.1)
def poles(bent):
    L={}; pole(L,'pole 0',(-3.49,-.055,.41),28.,(.045,-.02),bent,(.012,.250,.330),130); pole(L,'pole 1',(-3.40,-.055,.57),118.,(-.05,.03),bent,(.012,.250,.330),140); return L
def around():
    """floor and walls: they shade, they are not drawn"""
    q=lambda a,b,c,d: (np.array([a,b,c,d],float),np.array([(0,1,2),(0,2,3)])); S=[q((-9,0,-9),(-9,0,12),(9,0,12),(9,0,-9)),q((-WALL,0,-2),(-WALL,3.2,-2),(-WALL,3.2,3.33),(-WALL,0,3.33)),q((WALL,0,-2),(WALL,3.2,-2),(WALL,3.2,3.33),(WALL,0,3.33)),q((-WALL,0,REAR),(WALL,0,REAR),(WALL,3.2,REAR),(-WALL,3.2,REAR))]; n=0; P=[]; F=[]
    for p,f in S: P.append(p); F.append(f+n); n+=4
    return np.vstack(P),np.vstack(F)
if __name__=='__main__':
    tot=0
    for name,f in (('gate',gate),('wand',wand),('poles',lambda:poles(True)),('desk',desk),('rack',rack),('bench',bench),('rail',lambda:clothes_rail([((3.87,1.94,.35),'hook'),((3.89,1.96,1.4),'hanger')])),('extinguisher',extinguisher),('roof camera',roofcam)):
        L=f(); bad={n:closed(m) for n,m in L.items() if n not in ('strip of times',) and 'strap' not in n and 'grip' not in n and (closed(m)[1]>0 or closed(m)[0]<=0)}; t=sum(len(m['F']) for m in L.values()); tot+=t; print(name,len(L),'objects',t,'triangles',bad or 'all closed')
    print(tot)
