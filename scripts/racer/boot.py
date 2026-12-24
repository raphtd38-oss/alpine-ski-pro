"""Left race boot (+x outside) in the frame of its ski, cm: sole on the binding at y = 4.4, boot centre at z = 0, ankle joint at (0, 11.9, -4.8)."""
import sys,time; sys.path.insert(0,'.'); from vox import *
t0=time.time(); SOLE=4.4; g=Grid((-7.6,3.2,-17.2),(8.2,38.2,17.2),.115); x,y,z=g.x,g.y-SOLE,g.z
I=lambda q,a,b: np.interp(q.ravel(),a,b).reshape(q.shape).astype(np.float32)
def spl(q,a,b):
    from scipy.interpolate import PchipInterpolator; return PchipInterpolator(a,b,extrapolate=False)(np.clip(q.ravel(),a[0],a[-1])).reshape(q.shape).astype(np.float32)
# --- lower shell: superelliptic sections along the foot
zz=[-15.6,-15.0,-13.5,-10,-6,-2,2,6,9,12,14,15.1,15.6]
w =spl(z,zz,[.6,2.3,3.55,3.95,4.2,4.5,4.85,5.05,4.85,4.15,3.05,1.6,.5]); x0=spl(z,zz,[0,0,0,0,.05,.1,.2,.15,-.1,-.35,-.45,-.5,-.5])
top=spl(z,[-15.6,-15.2,-14.4,-13.4,-12.4,-10,-6,-2,2,6,9,12,14,15.1,15.6],[2.9,4.2,7.2,10.2,12.4,15.2,16,14.6,11.3,8.9,7.6,6.5,5.2,3.9,3.2]); bot=I(z,[-15.6,-9.6,-8.8,10.8,11.6,15.6],[0,0,1.0,1.0,0,0])
ym=(top+bot)/2; hh=(top-bot)/2
n1=np.where(y<ym,4.2,2.5); f=(np.abs((x-x0)/w)**n1+np.abs((y-ym)/hh)**n1)**(1/n1)-1; shell=blur(g,np.nan_to_num(dist(g,(f*3).astype(np.float32)),nan=9.),.2)
# malleoli, metatarsal and heel forms
shell=smin(shell,capsule(g,(3.1,SOLE+8.3,-5.0),(3.1,SOLE+8.3,-4.6),1.75),1.2); shell=smin(shell,capsule(g,(-2.9,SOLE+8.8,-4.4),(-2.9,SOLE+8.8,-4.0),1.75),1.2)
# lugs of the sole: 6.9 cm wide, straight sides
lug=np.minimum(np.maximum(np.maximum(np.abs(x)-3.45,np.abs(y-.95)-.95),np.maximum(-(z-11.4),np.hypot(x*.98,np.maximum(z-12.1,0))-3.5)),np.maximum(np.maximum(np.abs(x)-3.45,np.abs(y-1.5)-1.5),np.maximum(z+10.2,np.hypot(x*.98,np.minimum(z+12.1,0))-3.5)))
shell=smin(shell,lug.astype(np.float32),.25)
# --- cuff round the shin, 15 degrees forward
la=np.radians(15); B=np.array([0,8.6,-4.9]); s=((y-B[1])*np.cos(la)+(z-B[2])*np.sin(la)); q=(-(y-B[1])*np.sin(la)+(z-B[2])*np.cos(la)); u=s/19
a=spl(u,[-.25,0,.3,.6,1.,1.3],[4.6,4.85,4.75,5.05,5.75,6.0]); bf=spl(u,[-.25,0,.3,.6,1.,1.3],[5.6,5.6,5.5,5.95,6.6,6.7]); bb=spl(u,[-.25,0,.3,.6,1.,1.3],[7.2,7.1,6.4,6.5,7.1,7.3]); n2=2.35
f=(np.abs(x/a)**n2+np.abs(q/np.where(q>0,bf,bb))**n2)**(1/n2)-1; tube=blur(g,dist(g,(f*5).astype(np.float32)),.2); print('cuff',round(time.time()-t0,1),flush=True)
ytop=26.4-.23*(z-0)          # spoiler higher than the front
ylow=I(z,[-13,-9,-5,-1,3,6],[8.2,8.0,7.6,9.0,12.0,13.6])
cuff=smax(tube,smax(y-ytop,ylow-y,.4),.35)
outer=np.minimum(shell,cuff)
# overlap of the shell flaps, from the toe up the front, a little to the outside
side=x-(.9+.35*np.sin(y*.5)*.0); flap=lambda d,k: d-k*np.clip((side+.06)/.12,0,1)*np.clip((3.6-side)/.5,0,1)
front=(y>I(z,[-16,0,6,12,16],[40,9.5,6.6,5.0,40]))
fade=np.clip((12.6-z)/2.5,0,1); low=(shell-.30*fade*np.clip((side+.06)/.14,0,1)*np.clip((4.0-side)/1.6,0,1)*np.clip((y-I(z,[-16,0,6,12,16],[40,8.5,5.8,4.4,3.6]))/.8,0,1)).astype(np.float32); cuf=(cuff-.32-.28*np.clip(q/1.,0,1)*np.clip((side+.06)/.14,0,1)*np.clip((4.0-side)/1.6,0,1)).astype(np.float32); cuf=smax(cuf,smax(y-ytop,ylow-y,.25),.2)
body=np.minimum(low,cuf)
# grooves: rim lines of the shell, spine
body=body+.14*np.exp(-((y-(2.55+.02*z))/.13)**2)*(np.abs(z)<15)*(low<cuf)+.12*np.exp(-((np.abs(x)-1.25)/.12)**2)*(q<-3)*(y>9.5)*(y<24)*(cuf<=low)
# liner and tongue
lin=smax(tube+.62,smax(y-(ytop+I(q,[-7,-3,0,3,7],[2.2,2.4,2.6,4.2,5.0])),12-y,.5),.5); inner=smax(tube+1.55,-(y-15.),.4); lin=smax(lin,-inner,.25)
# --- buckles: a plane across the boot, a lever outside, a ladder inside, two wires between
P=[]; W=[]; Ld=[]
def buckle(on,c,nrm,axis_c,lev,wires,lad,k=1.25):
    nrm=np.array(nrm,float); nrm/=np.linalg.norm(nrm); v=(x-c[0])*nrm[0]+(y-c[1])*nrm[1]+(z-c[2])*nrm[2]
    e1=np.array([1.,0,0]); e2=np.cross(nrm,e1); e2*=np.sign(e2[1]+e2[2]); p1=(x-axis_c[0]); p2=(y-axis_c[1])*e2[1]+(z-axis_c[2])*e2[2]; th=np.degrees(np.arctan2(p1,p2)); r=np.hypot(p1,p2)
    d=on; arc=lambda a,b: np.maximum(a-th,th-b)*np.radians(1)*r
    taper=.88-.0035*np.clip(th-lev[0],0,90)
    lever=smax(smax(np.abs(d-.42-.0022*np.clip(th-lev[0]-20,0,60))-.24,np.abs(v)-taper*k,.12),arc(*lev),.15); base=smax(smax(np.abs(d-.10)-.14,np.abs(v)-.62*k,.05),arc(lev[0]+4,lev[1]-12),.1)
    wire=np.maximum(np.hypot(d-.32,np.abs(v)-.46*k)-.13,arc(*wires))
    teeth=.09*(np.abs(((th*np.radians(1)*r)/.55)%1-.5)*2-.5); ladder=smax(smax(np.abs(d-.16+teeth)-.17,np.abs(v)-.66*k,.06),arc(*lad),.1)
    P.append(np.minimum(lever,base)); W.append(wire); Ld.append(ladder)
buckle(low,(0,6.8,7.4),(0,-.28,1),(0,4.2,7.4),(16,86),(-22,20),(-66,-20),1.15)
buckle(low,(0,10.8,3.0),(0,-.62,1),(0,6.4,.6),(14,80),(-20,18),(-62,-18))
buckle(cuf,(0,16.6,2.4),(0,.94,.30),(0,15.2,-3.2),(14,76),(-20,18),(-62,-18))
buckle(cuf,(0,22.0,3.6),(0,.96,.26),(0,20.8,-1.7),(14,74),(-20,18),(-62,-18))
PL,WL,LL=[list(q) for q in (P,W,Ld)]; lev=np.minimum.reduce(P); wir=np.minimum.reduce(W); lad=np.minimum.reduce(Ld)
# pivot bolts, spine screws, power strap
bolt=g.full(9)
for sx,yy in ((1,9.6),(-1,10.2)):
    bolt=np.minimum(bolt,smax(np.hypot(y-yy,z+4.7)-1.0,np.abs(np.abs(x)*1.0-(np.abs(x)))-1,.05)*0+np.maximum(np.maximum(np.hypot(y-yy,z+4.7)-1.02,-(sx*x-2)),body-.17+.12*(np.hypot(y-yy,z+4.7)<.45)))
for yy in (12.6,15.4): bolt=np.minimum(bolt,np.maximum(np.maximum(np.hypot(y-yy,x)-.55,q+2),body-.12+.12*(np.hypot(y-yy,x)<.26)))
sv=(y-ytop+.6+.0*z); strap=smax(np.abs(np.minimum(tube,lin)-.30)-.24,np.abs(y-(ytop-.9))-2.1,.15)
solid=np.minimum.reduce([body,lin,lev,wir,lad,bolt.astype(np.float32),strap.astype(np.float32)]); solid=smax(solid,-inner,.15).astype(np.float32); print('nan',{n:int(np.isnan(np.asarray(k)).sum()) for n,k in dict(low=low,cuf=cuf,lin=lin,lev=lev,wir=wir,lad=lad,bolt=bolt,strap=strap,inner=inner).items()}); solid=np.nan_to_num(solid,nan=1.)
lab=np.argmin(np.stack(np.broadcast_arrays(low,cuf,lin,lev,wir,lad,bolt,strap)),0).astype(np.uint8); print('all',round(time.time()-t0,1),flush=True)
q1=lambda h: g.at(np.asarray(h*np.ones(g.n),np.float32),v); f32=lambda *a: [np.nan_to_num(np.asarray(q*np.ones(g.n),np.float32),nan=5.) for q in a]
def out(name,parts,ids,carve=None):
    parts=f32(*parts); sol=np.minimum.reduce(parts); lb=np.array(ids)[np.argmin(np.stack(parts),0)].astype(np.float32); sol=sol if carve is None else smax(sol,-carve,.15)
    global v
    v,f=surface(g,sol.astype(np.float32)); v,f=pieces(v,f,1500); np.savez(name,V=v,F=f,lab=np.rint(nd.map_coordinates(lb,((v-g.lo)/g.h).T,order=0)).astype(np.uint8),side=q1(side),low=q1(np.nan_to_num(low,nan=5.)),cuf=q1(cuf),q=q1(q),s=q1(s)); print(name,len(v),len(f))
out('bootlow_hi.npz',[low,PL[0],PL[1],WL[0],WL[1],LL[0],LL[1]],[0,3,3,4,4,5,5])
out('bootcuff_hi.npz',[cuf,lin,strap,PL[2],PL[3],WL[2],WL[3],LL[2],LL[3],bolt],[1,2,7,3,3,4,4,5,5,6],inner)
np.savez('cuff_sdf.npz',d=np.nan_to_num(np.minimum(np.minimum(cuf,lin),np.minimum(np.minimum(lev,lad),strap)),nan=5.).astype(np.float32),lo=g.lo,h=g.h)
