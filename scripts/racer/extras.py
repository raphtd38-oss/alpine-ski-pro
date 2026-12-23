"""Grip of the pole, slalom protections: hand guard on the pole, shin guard over the suit, chin bar on the helmet (cm)."""
import sys; sys.path.insert(0,'.'); from vox import *; from rigdef import *
def save(name,g,fields,ids,least=300,**extra):
    fs=[np.nan_to_num(np.asarray(q*np.ones(g.n),np.float32),nan=5.) for q in fields]; sol=np.minimum.reduce(fs); lb=np.array(ids)[np.argmin(np.stack(fs),0)].astype(np.float32); v,f=surface(g,sol); v,f=pieces(v,f,least); np.savez(name,V=v,F=f,lab=np.rint(nd.map_coordinates(lb,((v-g.lo)/g.h).T,order=0)).astype(np.uint8),**extra); print(name,len(v),len(f),v.min(0).round(1),v.max(0).round(1))
# --- grip: y up the pole, z towards the knuckles, origin in the middle of the fist
g=Grid((-3.4,-11.5,-3.4),(3.4,8.6,3.6),.05); x,y,z=g.x,g.y,g.z
gro=.10*np.cos((y-.2)*2*np.pi/2.15)*(z>0)*np.clip((4.6-np.abs(y))/1.,0,1); rad=np.hypot(x*1.06,z)
handle=smax(rad-(1.56+.02*y+gro*np.clip(z/1.2,0,1)),np.abs(y+.2)-5.8,.3); cap=smax(np.sqrt((x/1.0)**2+((z-.25)/1.12)**2+((y-6.0)*1.15)**2)-2.05,5.2-y,.35); cap=smax(cap,(y-7.2)+.28*(z-.2),.35); foot=smax(np.hypot(x,z*.94)-(2.35-.16*np.abs(y+6.4)),np.abs(y+6.4)-.62,.3); neck=smax(rad-np.interp(y.ravel(),[-10.4,-7],[1.0,1.42]).reshape(y.shape),np.maximum(-y-10.4,y+6),.15)
slot=smax(np.abs(x)-.95,smax(np.abs(y-5.35)-.35,-(z+.9),.1),.1); body=smin(smin(handle,cap,.5),smin(foot,neck,.4),.35); body=smax(body,-slot,.08)
save('grip_hi.npz',g,[body],[0])
# --- hand guard of the slalom pole
g=Grid((-5.2,-9.5,-2.2),(5.2,10,8.2),.09); x,y,z=g.x,g.y,g.z
e=2.5; zz=np.maximum(z+.35,0); f=((np.abs(y-.3)/8.1)**e+(zz/7.0)**e)**(1/e)-1; ring=blur(g,dist(g,np.broadcast_to((f*6),g.n).astype(np.float32)),.32); t=np.clip(zz/6.0,0,1); wid=1.05+2.95*t**.8; bend=.050*x*x*t; plate=smax(np.abs(ring+bend)-.17-.10*(np.abs(np.abs(x)-wid*.55)<.28),np.abs(x)-wid,.18); plate=smax(plate,-(z+.2),.2)
vent=np.minimum(smax(np.abs(np.abs(x)-1.25)-.34,np.abs(y-.3)-2.6,.2),9.); plate=smax(plate,-smax(vent,-(z-4.5),.1),.08)
c1=smax(np.hypot(x,z)-1.95,np.abs(y-7.7)-.55,.12); c2=smax(np.hypot(x,z)-1.75,np.abs(y+7.6)-.55,.12); hole=np.hypot(x,z)-1.0
save('guard_hi.npz',g,[plate,smax(np.minimum(c1,c2),-hole,.05)],[0,1])
# --- shin guard on the left leg, over the suit
d=np.load('folds.npz'); q=d['r0'].astype(float); k=np.load('suit_fit.npz'); J0={str(n):v for n,v in zip(k['names'],k['J0'])}; K_,A_=J0['shinL'],J0['footL']; u=(A_-K_)/np.linalg.norm(A_-K_); fr=np.array([0,0,1.])-u[2]*u; fr/=np.linalg.norm(fr); ou=np.cross(fr,u)*1.; ou*=np.sign(ou[0])
def polar(p): r=p-K_; s=r@u; a,b=r@fr,r@ou; return s,np.arctan2(b,a),np.hypot(a,b)
m=(q[:,0]>5)&(q[:,1]<48); s,ph,ra=polar(q[m]); S0=np.arange(0,42,.5); PH=np.radians(np.arange(-180,180,5)); T=np.zeros((len(S0),len(PH)))
from scipy.spatial import cKDTree
tr=cKDTree(np.c_[s,ph*6]); D,i=tr.query(np.stack(np.meshgrid(S0,PH*6,indexing='ij'),-1).reshape(-1,2),k=8); T=ra[i].mean(1).reshape(len(S0),len(PH)); T=nd.gaussian_filter(T,(1.2,1.2),mode=('nearest','wrap'))
g=Grid((5,12,-14),(31,42,14),.12); p=np.stack(np.broadcast_arrays(g.x,g.y,g.z),-1).reshape(-1,3).astype(float); s,ph,ra=polar(p); r0=nd.map_coordinates(np.hstack([T,T[:,:1]]),(np.clip(s/.5,0,len(S0)-1),(np.degrees(ph)%360-180+0)%360/5 if False else ((np.degrees(ph)+180)%360)/5),order=1); R=lambda a: a.reshape(g.n).astype(np.float32); s,ph,off=R(s),R(ph),R(ra-r0); a=ph*R(r0)
top,bot=6.4,27.5; mid=(top+bot)/2; w=np.interp(s.ravel(),[4,9,16,24,28],[4.6,6.2,6.4,5.9,5.2]).reshape(s.shape); edge=smax(np.abs(a)-w,np.abs(s-mid-.03*a*a*np.sign(s-mid)*-1)-(bot-top)/2,1.8)
ridge=.42*np.exp(-(a/1.0)**2)+.16*np.exp(-((np.abs(a)-3.6)/.5)**2)+.13*(np.abs((s/2.6)%1-.5)<.13)*(np.abs(a)<3.0)*(np.abs(a)>1.3)
shell=smax(np.abs(off-.62-ridge*.6)-.20-ridge*.25,edge,.18); foam=smax(np.abs(off-.27)-.22,edge-.45,.15); st=np.minimum.reduce([smax(np.abs(off-.42)-.13,np.abs(s-v)-1.35,.08) for v in (10.,22.5)]); buck=np.minimum.reduce([smax(smax(np.abs(off-.5)-.28,np.abs(s-v)-1.7,.15),np.abs(np.abs(a)-w-.6)-1.1,.15) for v in (10.,22.5)])
save('shin_hi.npz',g,[shell,foam,st,buck],[0,1,2,3],1500)
# --- chin bar
g=Grid((-12,146,2),(12,163,23),.09); pts=np.array([[10.2,158.6,6.8],[10.0,155.0,11.0],[8.6,152.0,15.6],[5.0,150.6,19.3],[0,150.3,20.5]]); from scipy.interpolate import CubicSpline
cs=CubicSpline(np.r_[0,np.cumsum(np.linalg.norm(np.diff(pts,axis=0),axis=1))],pts,bc_type=((1,[0,-.8,.6]),(1,[-1,0,0]))); L=cs.x[-1]; c=[cs(v) for v in np.linspace(0,L,26)]; hw=lambda v: np.interp(v,[0,.15,.5,1],[1.25,1.0,1.05,1.55]); bar=g.full(9)
X=np.abs(g.x); 
for n,(a_,b_) in enumerate(zip(c[:-1],c[1:])):
    ab=b_-a_; l2=ab@ab; t=np.clip(((X-a_[0])*ab[0]+(g.y-a_[1])*ab[1]+(g.z-a_[2])*ab[2])/l2,0,1); up=np.array([0,1.,0])-ab[1]/l2*ab; up/=np.linalg.norm(up); si=np.cross(ab/np.sqrt(l2),up); d0,d1,d2=X-a_[0]-t*ab[0],g.y-a_[1]-t*ab[1],g.z-a_[2]-t*ab[2]; h=hw((n+.5)/25); q1=d0*up[0]+d1*up[1]+d2*up[2]; q2=d0*si[0]+d1*si[1]+d2*si[2]; q3=(d0*ab[0]+d1*ab[1]+d2*ab[2])/np.sqrt(l2); bar=np.minimum(bar,(np.sqrt((np.sqrt((np.abs(q1)/h)**4+(np.abs(q2)/.42)**4+1e-9)*1.0)**1.0+0*q3)-1)*.42+np.maximum(np.abs(q3)-.02,0)*.9)
bar=blur(g,bar,.12); knob=np.hypot(g.y-158.6,g.z-6.8)-1.35; knob=smax(knob,np.abs(X-10.35)-.55,.15); slotk=np.maximum(np.maximum(np.abs(g.y-158.6)-.16,np.abs(g.z-6.8)-.7),10.6-X); knob=np.maximum(knob,-slotk)
save('chin_hi.npz',g,[bar,knob],[0,1])
gl=np.load('glove_hi.npz'); a=gl['axis']; f_=np.load('fist.npz'); at=lambda n: f_['S'][JI['l_'+n],:3].astype(float); kn=np.mean([at(n+'1') for n in ('index','middle','ring','pinky')],0)-gl['centre']; z_=kn-(kn@a)*a; z_/=np.linalg.norm(z_); np.savez('polefix.npz',R=np.stack([np.cross(a,z_),a,z_],1),c=gl['centre']); print('pole axes in the hand',np.stack([np.cross(a,z_),a,z_],1).round(3).tolist())
