"""cabins.py : the cabin of the timekeepers, the tower of the cameras, the stage of the best time, and the posts of the finish line.
Own axes: the origin on the ground (the floor, for the cabin and the stage), the front toward +z; metres."""
from shapes import *; import coat,webs,hut,paint; from coat import Coat,grit,steel,powder,plastic,rubber,wood,line,step,noise
from stands import hard,also,by,cloth_,printed,trodden,railing,GALV,ALU,NAVY,SNOW,TURN
from field import Grid,box as fbox,seg,union,nets,tri,smooth
LONG,TALL,DEEP=6.06,2.60,2.44; PALE=(.60,.62,.64)
# --- the cabin ----------------------------------------------------------------------------------------------------------
def paintwork(color,seed=0,rough=.42):
    """painted steel sheet: runs of dirt, chips to the primer along its edges, snow blown against its foot"""
    def f(a,edge=None):
        X=a[2]; c=Coat(a,color,rough).grain(.3,.02,.05,seed); c.lay(np.clip(grit(X*[3.,.22,3.],.10,seed+1)-.35,0,1)*.40,tuple(.55*v+.02 for v in color)); c.lay(np.clip(1-X[:,1]/.7,0,1)**2*np.clip(.5+.8*grit(X,.12,seed+2),0,1)*.45,(.30,.29,.27))
        if edge is not None: n=grit(X,.03,seed+3)+.7*grit(X,.25,seed+4); c.lay(step(n-.95-.5*step(edge-.02),.08),(.20,.10,.06),-.0002,.7)
        return c
    return f
def cabin():
    """an office container: frame of steel sections, ribbed panels, a wide window, a door with its steps"""
    L={}; w,h,d=LONG/2,TALL,DEEP/2; q=.15; navy=paintwork((.016,.040,.140),1)
    hid=lambda v,mid: (1,-1) if v<mid else (1,1); bars=[slab(LONG-.3,q,q,(0,y,z),[(0,1),(0,-1),hid(y,1.),(2,-1 if z>0 else 1)]) for y in (q/2,h-q/2) for z in (-d+q/2,d-q/2)]+[slab(q,q,DEEP-.3,(x,y,0),[(2,1),(2,-1),hid(y,1.),(0,-1 if x>0 else 1)]) for y in (q/2,h-q/2) for x in (-w+q/2,w-q/2)]+[box(q,h-.24,q,.012,(x,h/2,z)) for x in (-w+q/2,w-q/2) for z in (-d+q/2,d-q/2)]
    corners=[slab(.172,.122,.166,(x,y,z)) for x in (-w+.084,w-.084) for y in (.06,h-.06) for z in (-d+.081,d-.081)]
    def frame(a):
        R,N,X=a; c=navy(a); u=np.where(np.abs(N[:,0])>.6,np.abs(R[:,2])-(d-.081),np.abs(R[:,0])-(w-.084)); v=np.minimum(np.abs(R[:,1]-.06),np.abs(R[:,1]-h+.06)); on=np.abs(N[:,1])<.5; c.lay(step(1-np.hypot(u/.038,v/.026),.10)*on,(.004,.004,.005),-.012,.8); return c.icing(.9,3).rim(.06,1.,4).done()
    L['cabin frame']=hard(join(*bars,*corners),frame,.62)
    pw,ph=1.148,h-2*q; y0=h/2; inset=.030
    def panel(a):
        R=a[0]; c=paintwork(PALE,6)(a); t=np.mod(R[:,0]+pw/2,.164)-.082; m=step(ph/2-.075-np.abs(R[:,1])); c.lay(np.clip((.030-np.abs(t))/.010,0,1)*m,None,-.012); c.lay(line(np.abs(R[:,0])-pw/2+.004,.004),(.20,.21,.22),-.002); return c.lay(np.clip(1-np.abs(np.abs(t)-.026)/.008,0,1)*m*.35,(.36,.37,.38)).done()
    face=lambda: slab(pw,ph,.02,(0,0,-.01),[(0,1),(0,-1),(1,1),(1,-1),(2,-1)]); spots=[((-2.5+k)*pw+pw/2-pw/2,y0,d-inset,0) for k in (0,)]; spots=[((k-2)*pw,y0,d-inset,0.) for k in (0,)]+[((k-2)*pw,y0,-d+inset,180.) for k in range(5)]+[(s*(w-inset),y0,(k-.5)*pw*.93,s*90.) for s in (-1,1) for k in range(2)]
    first=spots[0]; L['cabin panel']=also(hard(put(face(),first[:3],first[3]),panel,.80),*[(TURN(np.radians(t)),np.array([x,y,z])-TURN(np.radians(t))@np.array(first[:3])) for x,y,z,t in spots[1:]])
    # the front beside the first panel: the door, then the wide window
    dx,dw,dh=-pw,.92,2.02; low=q; L['door']=hard(join(slab(pw,ph,.02,(dx,y0,d-inset-.01),[(0,1),(0,-1),(1,1),(1,-1),(2,-1)]),slab(dw,dh,.05,(dx,low+.06+dh/2,d-inset+.010),[(2,-1)]),box(.16,.030,.05,.010,(dx+.34,1.18,d+.040)),slab(.04,.05,.05,(dx+.40,1.18,d+.015))),lambda a:(lambda R,c:(c.lay(line(np.maximum(np.abs(R[:,0]-dx)-dw/2,np.abs(R[:,1]-low-.06-dh/2)-dh/2),.007),(.03,.03,.035),-.004),c.lay((R[:,2]>d+.012)*(np.abs(R[:,1]-1.18)<.06),(.55,.56,.57),0,.3,1.),c.words('TIMING',R[:,0],R[:,1],dx,1.72,.105,(np.abs(R[:,2]-d+inset-.035)<.004)*1.,(.016,.040,.140)),c.words('OFFICIALS ONLY',R[:,0],R[:,1],dx,1.60,.045,(np.abs(R[:,2]-d+inset-.035)<.004)*1.,(.42,.03,.02)))[-1].done())(a[0],paintwork((.50,.52,.54),9)(a)),.85)
    x0,x1=-pw/2,2.5*pw; a0,a1,b0,b1=x0+.18,x1-.14,1.00,2.14; z=d-inset; no=[(0,1),(0,-1),(1,1),(1,-1),(2,-1)]; yl,yh=q,h-q
    L['front']=hard(join(slab(x1-x0,b0-yl,.02,((x0+x1)/2,(b0+yl)/2,z-.01),no),slab(x1-x0,yh-b1,.02,((x0+x1)/2,(b1+yh)/2,z-.01),no),slab(a0-x0,b1-b0,.02,((x0+a0)/2,(b0+b1)/2,z-.01),no),slab(x1-a1,b1-b0,.02,((a1+x1)/2,(b0+b1)/2,z-.01),no)),lambda a:(lambda R,c:(c.lay(np.clip((.030-np.abs(np.mod(R[:,0]-x0,.164)-.082))/.010,0,1)*step(b0-.10-R[:,1])*step(R[:,1]-q-.075),None,-.012),c)[-1].done())(a[0],paintwork(PALE,11)(a)),.80)
    m=(a0+a1)/2; t=.055; sash=[slab(a1-a0+.06,t,.10,(m,y,z-.015)) for y in (b0,b1)]+[slab(t,b1-b0-t,.10,(x,(b0+b1)/2,z-.015),[(1,1),(1,-1)]) for x in (a0,a1)]+[slab(.05,b1-b0-t,.06,(m+s,(b0+b1)/2,z-.02),[(1,1),(1,-1)]) for s in (-.55,.55)]+[slab(a1-a0+.16,.022,.15,(m,b0-.035,z+.055))]
    L['window frame']=hard(join(*sash),lambda a:Coat(a,(.66,.67,.68),.38).grain(.2,.03,.05,13).icing(1.,14).done(),.7); L['cabin glass']=dict(hard(slab(a1-a0,b1-b0,.006,(m,(b0+b1)/2,z-.03),[(0,1),(0,-1),(1,1),(1,-1),(2,-1)]),lambda a:Coat(a,(.8,.8,.8),.05).done(),.05),mat='clear')
    # what is seen through the window: the back wall, the floor, the ceiling with its lamp
    inside=slab(LONG-.12,h-2*q+.10,DEEP-.14,(0,h/2,-.01),[(2,1)]); inside['F']=inside['F'][:,::-1]
    def room(a):
        R,N,X=a; c=Coat(a,(.56,.55,.52),.6).grain(.4,.03,.04,16); c.lay(N[:,1]>.5,(.10,.10,.11),0,.7); c.lay((N[:,1]<-.5)*step(.60-np.abs(R[:,0]-m))*step(.075-np.abs(R[:,2])),(.92,.92,.90)); c.lay((N[:,2]>.5)*line(np.mod(R[:,0],1.148)-.574,.004),(.30,.30,.29)); return c.lay((N[:,2]>.5)*step(.45-np.abs(R[:,0]-m-.6))*step(.32-np.abs(R[:,1]-1.62)),(.78,.78,.75)).lay((N[:,2]>.5)*step(.40-np.abs(R[:,0]-m-.6))*step(.27-np.abs(R[:,1]-1.62))*(np.sin(R[:,1]*140)>.3)*(np.sin(R[:,0]*61+np.floor(R[:,1]*22)*2.)>-.4),(.16,.18,.24)).done()
    L['room']=hard(inside,room,.20)
    keep=hut.DESK,hut.TOP; hut.DESK,hut.TOP=np.array([m+.15,.14,-.02+d-.62]),.86; D={}; hut.monitor(D,'screen a',-.62,np.pi+.16,.56); hut.monitor(D,'screen b',.10,np.pi-.10,.56); hut.monitor(D,'screen c',.80,np.pi-.30,.50); hut.DESK,hut.TOP=keep
    for n,o in D.items():
        if 'lead' not in n: L['cabin '+n]=dict(o,dens=o['dens']*.55)
    L['work top']=hard(slab(a1-a0+.2,.035,.62,(m,.982,d-.42)),lambda a:wood(a,(.36,.24,.13),18,.5,0),.45)
    # steps, handrail, mast, cables
    tread=lambda k: slab(.92,.035,.27,(dx,-.02-.20*k,d+.16+.27*k)); L['steps']=hard(join(*[tread(k) for k in range(2)],*[slab(.035,.05,.75,(dx+s*.46,-.10,d+.28)) for s in (-1,1)]),lambda a:(lambda c:trodden(c,.45*np.ones(len(c.R)),20).done())(Coat(a,(.40,.41,.42),.55,.9).grain(.1,.06,.07,19).lay(step(.010-np.minimum(np.abs(np.mod(a[0][:,0],.032)-.016),9))*(a[1][:,1]>.6),(.06,.06,.06),-.004)),.8)
    L['handrail']=railing([((dx-.50,-.42,d+.52),(dx-.50,1.02,d+.52),.019,7),((dx-.50,1.02,d+.52),(dx-.50,1.14,d+.02),.019,7),((dx-.50,.50,d+.52),(dx-.50,.62,d+.02),.014,6)],21)
    mast=(-w+.35,-d+.30); top=h+2.35; L['aerials']=railing([((mast[0],h-.02,mast[1]),(mast[0],top,mast[1]),.024,8),((mast[0]-.45,top-.25,mast[1]),(mast[0]+.45,top-.25,mast[1]),.012,6),((mast[0]-.45,top-.55,mast[1]),(mast[0]-.45,top+.55,mast[1]),.009,6),((mast[0]+.45,top-.45,mast[1]),(mast[0]+.45,top+.35,mast[1]),.007,5)]+[((mast[0]+dx_,h,mast[1]+dz_),(mast[0],h+1.45,mast[1]),.006,5) for dx_,dz_ in ((.55,0),(-.25,.5),(-.25,-.2))],22)
    L['dish']=hard(put(lathe([(.03,-.02),(.14,-.012),(.225,.03),(.245,.055),(.235,.050),(.12,.012),(.0,.004)],16),(mast[0],h+1.55,mast[1]+.12),M=np.array([[1,0,0],[0,.30,-.954],[0,.954,.30]])),lambda a:Coat(a,(.60,.61,.62),.4).grain(.1,.03,.05,23).icing(.4,24).done(),.8)
    L['cabin sign']=dict(hard(slab(3.10,.30,.02,(m,yh-.155,d+.004),[(2,-1)]),lambda a:Coat(a,(.92,.92,.92),.45).grain(.3,.02,.04,25).lay(line(np.maximum(np.abs(a[0][:,0]-m)-1.55,np.abs(a[0][:,1]-yh+.155)-.15),.004),(.5,.5,.5)).done(),.9),mat='print',print=(m-1.55,yh-.305,m+1.55,yh-.005))
    # snow that nobody took off the roof
    lines=lambda h_,n: np.r_[-h_,-h_+.02,-h_+.07,-h_+.16,np.linspace(-h_+.32,h_-.32,n),h_-.16,h_-.07,h_-.02,h_]; X,Z=np.meshgrid(lines(w+.03,9),lines(d+.03,4),indexing='ij'); e=np.minimum(w+.03-np.abs(X),d+.03-np.abs(Z)); y=h-.02+.21*np.sqrt(1-(1-np.clip(e/.34,0,1))**2)*(1+.25*noise(np.stack([X.ravel(),0*X.ravel(),Z.ravel()],1),1.3,4).reshape(X.shape)); top_=sheet(np.stack([X,y,Z],-1)); top_['F']=top_['F'] if np.cross(top_['P'][top_['F'][:,1]]-top_['P'][top_['F'][:,0]],top_['P'][top_['F'][:,2]]-top_['P'][top_['F'][:,0]])[:,1].sum()>0 else top_['F'][:,::-1]
    L['roof snow']=dict(hard(top_,lambda a:Coat(a,SNOW,.9).done(),.05,crease=180.),mat='snow'); return L
# --- the tower of the cameras -------------------------------------------------------------------------------------------
SIDE,DECK=2.2,3.6
def tower():
    """what the scaffolding carries: planks, a ladder, a printed net round the rail, the camera. The origin on the deck"""
    L={}; b=.268
    for k in (0,1): L[f'plank {k}']=also(hard(slab(b-.012,.045,SIDE+.10,(-SIDE/2+b*(k+.55),-.0225,0),),lambda a,k=k:(lambda q:q)(planked(a,k)),.8),*[by(2*b*j,0,0) for j in (1,2,3)])
    rungs=[bar((-.20,y,0),(.20,y,0),.012,5) for y in np.arange(.25,DECK+.9,.28)]; lean=np.array([[1,0,0],[0,.985,-.172],[0,.172,.985]]); L['ladder']=hard(put(join(slab(.028,DECK+1.1,.062,(-.21,(DECK+1.1)/2,0)),slab(.028,DECK+1.1,.062,(.21,(DECK+1.1)/2,0)),*rungs),(.55,-DECK-.02,-SIDE/2-.72),M=lean),lambda a:Coat(a,ALU,.38,1.).grain(.2,.05,.06,31).icing(.4,32).done(),.5)
    web=cloth_('tower',webs.laced,(6,3),(0,.56,SIDE/2+.035),dens=.80,w=2.16,h=1.0,step=.36,seed=21,wind=.35); L['tower web']=also(web,(TURN(np.pi/2),np.zeros(3)),(TURN(-np.pi/2),np.zeros(3)))
    return L
def roof_camera():
    """the one on the rail of the tower, which films by itself"""
    return {n:dict(m,P=m['P']+[0,0,.28],dens=m['dens']*.72) for n,m in hut.roofcam().items()}
# --- the camera of an operator -----------------------------------------------------------------------------------------
# What turns about the vertical through the origin, and what also nods about its x axis, 1.2 m over the planks. The lens is a
# field lens of 86 times: 251 x 256 x 637 mm (Canon UHD Digisuper 86); the rest is drawn to go with it.
HIGH=1.20
def film_legs():
    """a heavy tripod, its feet on the planks"""
    L={}; black=lambda k: lambda a: powder(a,(.030,.032,.036),.44,140+k); hub=-.200
    L['film bowl']=hard(join(lathe([(.060,hub-.075),(.088,hub-.060),(.094,hub-.020),(.094,hub+.012),(.080,hub+.020)],20),*[put(box(.050,.075,.055,.006,(0,hub-.035,.095)),yaw=np.degrees(t)) for t in np.radians((30,150,270))]),black(0),.9)
    for k,t in enumerate(np.radians((30,150,270))):
        u=np.array([np.sin(t),0,np.cos(t)]); v=np.array([np.cos(t),0,-np.sin(t)]); top,foot=u*.108+[0,hub-.045,0],u*.60+[0,-HIGH+.025,0]; d=foot-top; knee,mid=top+d*.52,top+d*.46
        L[f'film leg {k}']=hard(join(*[tube([top+v*s*.026,knee+v*s*.026],.0135,10) for s in (-1,1)],tube([top+d*.10,foot],.0150,10),*[put(box(.094,.036,.046,.005),top+d*q,M=np.stack([v,-unit(d),np.cross(v,-unit(d))],1)) for q in (.50,.08)],lathe([(.030,-.022),(.038,-.016),(.036,.004),(.020,.016)],14,foot)),lambda a,k=k:Coat((a[0],a[1],a[2]+[0,HIGH,0]),(.040,.042,.047),.38).grain(.02,.06,.05,143+k).rim(.05,.8,30+k).done(),.8)
        L[f'film spreader {k}']=hard(tube([mid-[0,.02,0],u*.045+[0,mid[1]-.10,0]],.0095,8),lambda a:steel(a,.42,GALV,147),.6)
    L['film spreader hub']=hard(lathe([(.030,mid[1]-.118),(.050,mid[1]-.112),(.050,mid[1]-.090),(.030,mid[1]-.084)],14),black(6),.7)
    return L
def film_head():
    """what turns with the operator: the head, its two bars with their handles, the cable"""
    L={}; dark=lambda k,r=.42: lambda a: Coat(a,(.034,.036,.041),r).grain(.01,.05,.05,150+k).dust(.5,40+k).done()
    L['film head']=hard(join(lathe([(.078,-.180),(.100,-.172),(.100,-.120),(.088,-.108)],22),box(.150,.150,.170,.016,(0,-.040,0)),*[put(lathe([(.060,0),(.066,.006),(.066,.026),(.050,.036),(.020,.040)],18),(s*.073,0,0),M=np.array([[0,s,0],[1,0,0],[0,0,-s]],float) if s>0 else np.array([[0,-1,0],[1,0,0],[0,0,1]],float)) for s in (-1,1)]),lambda a:(lambda c,R:(c.lay(line(R[:,1]+.146,.0035)*step(np.hypot(R[:,0],R[:,2])-.096),(.45,.45,.46)),c.dust(.4,41))[-1].done())(Coat(a,(.034,.036,.041),.42).grain(.01,.05,.05,151),a[0]),1.)
    for s in (-1,1):
        bar_=[(s*.118,0,-.005),(s*.150,-.010,-.090),(s*.215,-.050,-.300),(s*.250,-.085,-.520)]; end=np.array(bar_[-1]); way_=unit(end-np.array(bar_[-2]))
        L[f'film bar {s}']=hard(tube(bar_,.0095,9,.05),lambda a:steel(a,.34,(.42,.43,.44),153),.6)
        L[f'film grip {s}']=hard(join(tube([end-way_*.120,end+way_*.020],[.0155,.0165],12,0,'round'),box(.052,.074,.062,.012,end-way_*.155+[0,.012,0]),put(lathe([(.018,0),(.023,.004),(.023,.016),(.014,.022)],12),end-way_*.155+[-s*.020,.046,0])),lambda a:rubber(a,(.020,.020,.022),154),1.)
    L['film cable']=hard(tube([(-.040,.190,-.350),(-.075,.060,-.430),(-.095,-.240,-.330),(-.060,-.520,-.150),(-.070,-.900,-.060),(-.150,-1.150,-.120),(-.330,-1.190,-.260)],.0065,7,.10),lambda a:rubber(a,(.016,.016,.018),155),.5)
    return L
def film_camera():
    """what the operator points: lens, camera, viewfinder. +z looks at the racer"""
    L={}; y=.250; body=(.046,.048,.053); skin_=lambda a,k,c=body: Coat(a,c,.50).grain(.003,0,.05,160+k,.00004).grain(.25,.05,.04,170+k)
    L['film plate']=hard(join(box(.110,.030,.300,.005,(0,.088,-.030)),box(.200,.026,.560,.006,(0,.112,.190)),*[box(.016,.060,.060,.004,(s*.094,.140,z)) for s in (-1,1) for z in (.03,.40)]),lambda a:skin_(a,0,(.034,.035,.039)).done(),.7)
    def lens(a):
        R,N,X=a; c=skin_(a,1,(.060,.062,.066)); side=np.abs(N[:,0])>.7; c.lay(line(R[:,2]-.395,.0016)+line(R[:,2]-.118,.0016),(.010,.010,.011),-.0012); c.lay(side*line(np.mod(R[:,1]-y,.014)-.007,.0024)*step(.040-np.abs(R[:,2]-.075))*step(.070-np.abs(R[:,1]-y)),(.006,.006,.006),-.0018)
        for s in (-1,1): c.words('ALPINE SKI PRO TV',-s*R[:,2],R[:,1],-s*.255,y+.052,.026,N[:,0]*s>.7,(.70,.71,.73)); c.words('86x',-s*R[:,2],R[:,1],-s*.300,y-.045,.040,N[:,0]*s>.7,(.55,.56,.58))
        for z in (.045,.150,.370,.420):
            for dy in (-.112,.112): c.screw(R[:,2],R[:,1],z,y+dy,.0035,side)
        return c.dust(.5,42).done()
    L['film lens']=hard(box(.251,.256,.560,.012,(0,y,.300)),lens,1.)
    def front(a):
        R,N=a[0],a[1]; c=skin_(a,2,(.040,.041,.045)); f=N[:,2]>.6; q=np.maximum(np.abs(R[:,0]),np.abs(R[:,1]-y)); r=np.hypot(R[:,0],R[:,1]-y); c.lay(f*step(.120-q),(.005,.005,.006),-.006,.8); c.lay(f*step(.104-r),(.24,.25,.26),.002,.35,1.); c.lay(f*step(.097-r),(.006,.008,.020),-.001,.045,0.)
        return c.lay(f*step(.066-np.hypot(R[:,0]-.014,R[:,1]-y-.016))*.55,(.030,.016,.060),0,.045).lay(f*step(.030-np.hypot(R[:,0]+.020,R[:,1]-y+.024))*.5,(.010,.040,.050),0,.045).dust(.6,43).done()
    L['film hood']=hard(box(.268,.272,.110,.008,(0,y,.630)),front,1.2)
    def back(a):
        R,N=a[0],a[1]; c=skin_(a,3); b=N[:,2]<-.6; c.lay(line(np.abs(R[:,2]+.150)-.095,.0012),(.008,.008,.009),-.0010)
        for u,v,r in ((-.040,y-.060,.014),(.040,y-.060,.014),(-.040,y-.100,.011),(.040,y-.100,.011),(0,y+.060,.009)): c.disc(R[:,0],R[:,1],u,v,r,b,color=(.30,.30,.31),h=.001,rough=.35,metal=1.); c.disc(R[:,0],R[:,1],u,v,r*.6,b,color=(.01,.01,.01),h=-.002)
        for s in (-1,1): c.words('ALPINE SKI PRO',-s*R[:,2],R[:,1],s*.150,y+.085,.024,N[:,0]*s>.7,(.78,.79,.80)); c.words('27',-s*R[:,2],R[:,1],s*.150,y-.020,.085,N[:,0]*s>.7,(.72,.10,.08))
        return c.dust(.5,44).done()
    L['film body']=hard(join(box(.150,.262,.330,.012,(0,y,-.150)),box(.060,.040,.240,.008,(0,y+.148,-.130)),box(.118,.150,.060,.010,(0,y-.020,-.340))),back,1.)
    eye=y+.262
    def screen(a):
        R,N=a[0],a[1]; c=skin_(a,4,(.030,.031,.034)); b=N[:,2]<-.6; e=np.maximum(np.abs(R[:,0])-.088,np.abs(R[:,1]-eye)-.052); c.lay(b*step(-e),(.020,.030,.046),-.004,.12); c.lay(b*step(-e)*step(R[:,1]-eye+.018+.02*np.sin(R[:,0]*31)),(.100,.140,.200),0,.12); return c.dust(.5,45).done()
    L['film finder']=hard(join(box(.226,.158,.085,.010,(0,eye,-.190)),box(.050,.030,.030,.005,(0,eye+.092,-.165)),*[box(.014,.110,.050,.004,(s*.084,eye-.088,-.175)) for s in (-1,1)]),screen,1.1)
    L['film shade']=hard(join(*[slab(w,h,.110,c) for w,h,c in ((.246,.006,(0,eye+.085,-.287)),(.246,.006,(0,eye-.085,-.287)),(.006,.164,(.120,eye,-.287)),(.006,.164,(-.120,eye,-.287)))]),lambda a:rubber(a,(.017,.017,.018),165),.7)
    L['film lamp']=hard(box(.044,.018,.012,.004,(0,eye+.093,-.146)),lambda a:Coat(a,(.55,.020,.012),.25).done(),.8)
    return L
def planked(a,k):
    c,z,r,m=wood(a,(.42,.29,.17),33+k,1.3,2,0.); q=Coat(a,(0,0,0)); q.c,q.z,q.r,q.m=c,z,r,m; return trodden(q,.42*np.ones(len(c)),35+k).done()
# --- the stage of the best time ----------------------------------------------------------------------------------------
STAGE=(6.4,3.0,.30)
def stage():
    L={}; w,d,h=STAGE
    def carpet(a):
        R,N,X=a; c=Coat(a,(.010,.022,.075),.95).grain(.006,.12,.03,40,.0005); e=np.minimum(w/2-np.abs(R[:,0]),d/2-np.abs(R[:,2])); up=N[:,1]>.6; c.lay(up*step(.045-e),ALU,.001,.36,1.); c.lay(up*line(e-.045,.003),(.01,.01,.012),-.002); c.lay(~up,(.030,.032,.036),0,.6); c.lay(~up*step(R[:,1]+.055),ALU,.002,.36,1.); j=np.abs(np.mod(R[:,0]+w/2,w/3)-w/6); c.lay(~up*line(j-w/6,.004),(.004,.004,.005),-.003); return trodden(c,(np.clip((R[:,2]+.1)/1.6,0,1)*.62-.25)*up,41).rim((.05-h)/.55,1.,42).done()
    L['stage']=hard(slab(w,h,d,(0,-h/2,0),[(1,-1)]),carpet,.45); L['step']=hard(join(slab(1.1,h/2,.34,(w/2-.9,-h*.75,d/2+.17),[(1,-1),(2,-1)])),carpet_step,.7)
    W,H=6.0,2.62; z=-d/2+.62; hold=lambda x,y: (np.abs(np.abs(x)-W/2)<.02)|(np.abs(np.abs(y)-H/2)<.02); L['backdrop']=cloth_('backdrop',webs.hang,(10,5),(0,H/2+.10,z),coat_=printed(webs.sheet_(W,H,.04),holes=False),dens=.55,w=W,h=H,held=Edge(W,H),slack=(.0022,.0022),fine=.04,wind=.12,seed=9)
    p=[bar((x,-.02,z-.05),(x,H+.12,z-.05),.026,8) for x in (-W/2,-1,1,W/2)]+[bar((-W/2-.03,y,z-.05),(W/2+.03,y,z-.05),.026,8) for y in (.08,H+.12)]+[bar((x,1.9,z-.06),(x,.02,z-.52),.020,7) for x in (-W/2,-1,1,W/2)]+[bar((x,.03,z-.06),(x,.03,z-.55),.020,7) for x in (-W/2,-1,1,W/2)]
    L['backdrop frame']=hard(join(*p),lambda a:Coat(a,ALU,.36,1.).grain(.2,.05,.06,43).done(),.5); L['weights']=also(hard(box(.42,.13,.30,.02,(-W/2,.105,z-.42)),lambda a:Coat(a,(.030,.031,.034),.8).grain(.02,.05,.05,44,.0004).icing(.8,45).done(),.8),*[by(x+W/2,0,0) for x in (-1,1,W/2)]); return L
class Edge:
    """held all round, as a printed cloth is by the groove of its frame"""
    def __init__(s,w,h): s.w,s.h=w,h
    def __call__(s,x,y): return (np.abs(np.abs(x)-s.w/2)<.021)|(np.abs(np.abs(y)-s.h/2)<.021)
    def __repr__(s): return f'Edge({s.w},{s.h})'
def carpet_step(a): return trodden(Coat(a,(.010,.022,.075),.95).grain(.006,.12,.03,46,.0005).lay((a[1][:,1]>.6)*step(a[0][:,2]-STAGE[1]/2-.30),ALU,.001,.36,1.),.35*(a[1][:,1]>.6),47).done()
def armchair():
    """the seat of the leader: leather over deep cushions. Made from a field of distances, then painted where its parts meet"""
    g=Grid([-.60,-.02,-.56],[.60,1.02,.56],.0125); puff=lambda f,c,r,k: f-k*np.exp(-((g.x-c[0])/r[0])**2-((g.y-c[1])/r[1])**2-((g.z-c[2])/r[2])**2); t=np.radians(11); Rb=np.array([[1,0,0],[0,np.cos(t),np.sin(t)],[0,-np.sin(t),np.cos(t)]])
    base=fbox(g,[0,.23,.0],[.49,.13,.43],.035); seat=puff(fbox(g,[0,.405,.085],[.315,.075,.375],.050),[0,.48,.10],[.26,.10,.30],.022); back=puff(fbox(g,[0,.665,-.285],[.335,.255,.085],.060,Rb.T),[0,.70,-.18],[.24,.20,.12],.022); shell_=fbox(g,[0,.56,-.375],[.47,.40,.075],.055,Rb.T)
    arms=[union(fbox(g,[s*.405,.36,.0],[.082,.25,.425],.05),seg(g,(s*.412,.605,-.33),(s*.412,.595,.36),.098,.104),.03) for s in (-1,1)]
    # buttons draw the back in
    for i in range(3):
        for j in range(2): c=np.array([(i-1)*.19+(.0 if j else 0),.60+j*.17,0]); back=back+.020*np.exp(-((g.x-c[0])**2+(g.y-c[1])**2)/.040**2)*(g.z>-.33)
    S=[base,seat,back,shell_,*arms]; f=S[0]
    for q in S[1:]: f=np.minimum(f,q)
    P,Q=nets(g,smooth(f,g.h,.007),3); F=tri(Q); order=np.argsort(np.stack([g.at(q,P) for q in S],1),1); near=np.sort(np.stack([g.at(q,P) for q in S],1),1); part=order[:,0]; gap=near[:,1]-near[:,0]; n=grit(P,.05,50); C=np.tile(np.array([.30,.018,.020]),(len(P),1))*(1+.10*n+.08*grit(P,.35,51))[:,None]; C*=(1-.62*np.clip(1-gap/.012,0,1))[:,None]
    worn=np.clip(P[:,1]*0+grit(P,.10,52)-.35,0,1)*np.clip(near[:,0]*0+(P[:,1]>.45),0,1); C=C*(1-.35*worn[:,None])+np.array([.40,.07,.06])*.35*worn[:,None]; Ro=.34+.06*n+.10*worn
    if (P[F[:,0]]*np.cross(P[F[:,1]],P[F[:,2]])).sum()<0: F=F[:,::-1]
    # nobody sees it from below
    F=F[P[F][:,:,1].max(1)>.112]; u,i=np.unique(F,return_inverse=True); P,C,Ro,F=P[u],C[u],Ro[u],i.reshape(-1,3)
    L={'armchair':dict(kind='carved',P=P+[0,.03,0],F=F,R=P.copy(),C=np.clip(C,.004,.9),Ro=np.clip(Ro,.15,.9),dens=.85,budget=1100,reach=.03)}
    L['feet']=hard(join(*[put(lathe([(.020,0),(.030,.10)],8),(x,0,z)) for x in (-.40,.40) for z in (-.36,.36)]),lambda a:wood(a,(.16,.08,.04),53,.3,1),.8); return L
def ski_stand():
    """the skis of the leader, shown to the cameras"""
    import tents; q=tents.ski(paint_=0); t=np.radians(9); M=np.array([[1,0,0],[0,np.cos(t),-np.sin(t)],[0,np.sin(t),np.cos(t)]]); L={'leader skis':dict(q,P=q['P']@M.T+[0,.05,.10])}
    L['ski stand']=hard(join(box(.50,.045,.46,.010,(0,.0225,0)),bar((-.17,.04,-.12),(-.12,1.22,-.15),.016,7),bar((.17,.04,-.12),(.12,1.22,-.15),.016,7),bar((-.13,1.20,-.15),(.13,1.20,-.15),.016,7),box(.24,.05,.05,.012,(0,1.20,-.115))),lambda a:powder(a,(.022,.024,.027),.44,54),.7); return L
# --- the posts of the finish line -----------------------------------------------------------------------------------------
def post():
    """the padding of a post of the line. The origin on the snow, +x to the other post"""
    h,r=1.30,.235; n,m=56,40; a=np.linspace(0,2*np.pi,n+1); y=np.linspace(0,h,m+1); A,Y=np.meshgrid(a,y,indexing='ij'); k=np.clip(np.minimum(Y+.03,h-Y)/.09,0,1); rr=r*(1-.16*(1-k)**2)
    for t in (.30,.98): rr=rr-.014*np.exp(-((Y-t)/.040)**2)
    rr=rr+.0085*noise(np.c_[np.cos(A.ravel())*r,Y.ravel()*.8,np.sin(A.ravel())*r],.22,6).reshape(A.shape); rr[-1]=rr[0]; P=np.stack([rr*np.sin(A),Y,rr*np.cos(A)],-1); R=np.stack([(A-np.pi)*r,Y,np.zeros_like(A)],-1); w=np.pi*r
    def cover(q):
        x,y=q[0][:,0],q[0][:,1]; X=q[2]; c=Coat(q,(.50,.020,.018),.44).grain(.12,.05,.05,60); c.lay(step(.17-np.abs(y-.64)),(.80,.81,.82)); c.lay(line(np.abs(y-.64)-.17,.003),(.30,.03,.03),-.0006)
        for s in (-1,0,1): c.words('FINISH',x,y,s*w,.64,.135,1.,(.42,.015,.015),wide=.52)
        [c.lay(line(y-t,.022),(.035,.036,.040),.0022,.8) for t in (.30,.98)]; [c.lay(step(.030-np.abs(x-s*w))*step(.030-np.abs(y-t)),(.22,.22,.23),.004,.4) for t in (.30,.98) for s in (-.02,)]; c.lay(line(np.mod(x+w,w)-w/2,.003),(.20,.012,.012),-.0008); g=grit(np.c_[x*.4,y*2,0*x],.05,61)+.5*grit(X,.2,62); c.lay(np.clip(g-.55,0,1)*.7,(.40,.22,.22)); return c.rim(.10,1.,63).done()
    L={'pad':hung(P,R,(20,[0,.05,.20,.23,.27,.50,.72,.755,.79,.95,1]),cover,1.25,reach=.06)}; L['pad']['wrap']=True
    X=np.linspace(0,1,2); cap=lathe([(r*.84,h-.002),(r*.70,h+.010),(.05,h+.016),(0,h+.016)],20); cap['F']=cap['F'][cap['P'][cap['F']][:,:,1].min(1)>h-.003]; L['pad top']=hard(cap,lambda q:Coat(q,(.50,.020,.018),.44).grain(.12,.05,.05,64).lay(step(grit(q[2],.09,65)+.35,.2),SNOW,.004,.9).done(),1.2)
    return L
def cells():
    """the two photocells of a post, one for each timing system, on their bracket. The origin in the middle of the lower lens (A); B stands .12 m above it"""
    L={}; x=-.075
    def body(a):
        R,N,X=a; c=Coat(a,(.045,.048,.053),.45).grain(.004,.04,.05,70,.00004); f=N[:,0]>.7
        for y in (0,.12): q=np.hypot(R[:,1]-y,R[:,2]); c.lay(f*line(q-.026,.004),(.45,.46,.47),.001,.35,1.); c.lay(f*step(.022-q),(.10,.006,.008),-.004,.06); c.lay(f*step(.009-np.hypot(R[:,1]-y-.004,R[:,2]-.006)),(.45,.10,.08),0,.05); c.disc(R[:,1],R[:,2],y+.036,.024,.0035,f,color=(.06,.80,.12),rough=.2)
        side=np.abs(N[:,2])>.7; c.words('A',R[:,0]*np.sign(-N[:,2]),R[:,1],x*np.sign(-1)*np.sign(N[:,2]),0,.045,side,(.75,.75,.76)); c.words('B',R[:,0]*np.sign(-N[:,2]),R[:,1],-x*np.sign(N[:,2]),.12,.045,side,(.75,.75,.76)); return c.icing(.4,71).done()
    L['cells']=hard(join(*[box(.13,.096,.082,.010,(x,y,0)) for y in (0,.12)],*[tube([(-.012,y,0),(.012,y,0)],[.031,.029],14) for y in (0,.12)]),body,2.4)
    L['bracket']=hard(join(slab(.012,.42,.090,(-.146,.03,0)),bar((-.17,-.42,0),(-.17,.52,0),.022,9),slab(.030,.028,.11,(-.155,.19,0)),slab(.030,.028,.11,(-.155,-.06,0))),lambda a:steel(a,.40,GALV,72),1.1)
    L['lead']=hard(tube([(-.13,-.035,.02),(-.16,-.10,.05),(-.17,-.24,.045),(-.20,-.36,.07),(-.30,-.40,.12)],.0055,6,.04),lambda a:rubber(a,(.016,.016,.017),73),1.); return L
