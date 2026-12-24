"""glove.py : padded race glove over the closed hand, with its cuff. Writes glove_hi.npz."""
import sys,time; sys.path.insert(0,'.'); from vox import *; from rigdef import *
t0=time.time(); d=np.load('fist.npz'); V,F,S_=d['V'],d['F'],d['S']; at=lambda n: S_[JI['l_'+n],:3].astype(float); W,E,a,c=d['wrist'].astype(float),d['elbow'].astype(float),d['axis'],d['centre']
fore=(E-W)/np.linalg.norm(E-W); keep=(np.linalg.norm(V-W,axis=1)<27)&(V[:,0]>30); f=F[keep[F].all(1)]
u,i=np.unique(f,return_inverse=True); V,F=V[u].astype(float),i.reshape(-1,3)
lo=np.minimum(V[np.linalg.norm(V-W,axis=1)<16].min(0),W)-2.2; hi=np.maximum(V[np.linalg.norm(V-W,axis=1)<16].max(0),W)+2.2; g=Grid(lo,hi,.1); print(g.n)
raw=mesh_sdf(g,V,F,2); t=((g.x-W[0])*fore[0]+(g.y-W[1])*fore[1]+(g.z-W[2])*fore[2])   # along the forearm, from the wrist
row=at('index1')-at('pinky1'); row/=np.linalg.norm(row); pal=at('middle1')-W; pal/=np.linalg.norm(pal); dor=np.cross(pal,row); dor/=np.linalg.norm(dor); dor*=-np.sign(dor@(c-W))   # back of the hand
hand=blur(g,raw-.40,.16)
G=hand
# padding of the back of the hand and of the fingers, knuckle shield
back=capsule(g,W+pal*1.6+dor*.55,W+pal*6.0+dor*.75,2.35,2.5); back=smax(back,-((g.x-W[0])*dor[0]+(g.y-W[1])*dor[1]+(g.z-W[2])*dor[2])+.2,.5); G=smin(G,smax(back,np.abs((g.x-W[0]-pal[0]*4)*row[0]+(g.y-W[1]-pal[1]*4)*row[1]+(g.z-W[2]-pal[2]*4)*row[2])-3.6,.5),.6)
fingers=['index','middle','ring','pinky']; pads=g.full(9)
for n,r in zip(fingers,(1.03,1.06,1.03,.93)):
    p=[at(n+str(k)) for k in (1,2,3)]; o=[]
    for q0,q1 in ((p[0],p[1]),(p[1],p[2])):
        m=(q0+q1)/2; away=m-c; away-=(away@a)*a; away/=np.linalg.norm(away); s=(q1-q0)*.30; pads=np.minimum(pads,capsule(g,m-s+away*.70,m+s+away*.70,r*.80))
G=smin(G,pads,.18)
up_=(dor+pal*.75); up_/=np.linalg.norm(up_); k0,k1=at('index1')+up_*.95-row*.2,at('pinky1')+up_*.80+row*.2; plate=smax(capsule(g,k0,k1,1.42,1.26),-(raw-.55),.10); G2=smin(G,plate,.05)
# cuff over the sleeve, strap round the wrist
cuff=smax(raw-(.62+.055*np.clip(t,0,9)),smax(-(t+.6),t-7.6,.3),.35); G2=smin(G2,cuff,.25)
strap=smax(raw-(.90+.03*np.clip(t,0,9)),np.abs(t-1.7)-1.25,.22); tab=smax(raw-1.06,smax(np.abs(t-1.7)-1.0,-(((g.x-W[0])*row[0]+(g.y-W[1])*row[1]+(g.z-W[2])*row[2])*1.0-.4),.2),.2); G2=smin(G2,smin(strap,tab,.05),.06)
A_,B_,C_=c+a*6.3-dor*.2,W+dor*2.4+pal*1.2,W-dor*2.2+pal*2.2; pn=np.cross(B_-A_,C_-A_); pn/=np.linalg.norm(pn); band=smax(raw-.86,np.abs((g.x-A_[0])*pn[0]+(g.y-A_[1])*pn[1]+(g.z-A_[2])*pn[2])-.95,.12); G2=smin(G2,band,.05)
G2=smax(G2,t-7.55,.12); solid=G2; hollow=smax(raw-.30,-(t-5.2),.1); solid=smax(solid,-hollow,.08)
grip=capsule(g,c-a*14,c+a*14,1.62); solid=smax(solid,-grip,.1); solid=np.maximum(solid,t-7.6)
v,f=surface(g,solid); v,f=pieces(v,f,2000); print('dense',len(v),len(f),round(time.time()-t0,1))
lab=np.zeros(len(v),np.uint8); q=lambda h: g.at(np.asarray(h*np.ones(g.n),np.float32),v)
lab[q(pads)<.03]=1; lab[q(plate)<.03]=2; lab[(q(cuff)<.05)&(q(t)>0)]=3; lab[(q(strap)<.05)]=4; lab[(q(tab)<.05)]=5; lab[(q(band)<.05)&(lab<3)]=6
dors=(v-W)@dor; np.savez('glove_hi.npz',V=v,F=f,lab=lab,t=q(t),dors=dors,raw=q(raw),W=W,fore=fore,axis=a,centre=c,row=row,pal=pal,dor=dor)
S0=np.load('samples.npz'); s=S0['S'][0]; print('asym cm',{n:np.round(s[JI['l_'+n],:3]*[1,1,1]-s[JI['r_'+n],:3]*[-1,1,1],3).tolist() for n in('uparm','lowarm','wrist','upleg','lowleg','foot')})
from scipy.spatial import cKDTree
R=S0['rest']; dd=cKDTree(R).query(R*[-1,1,1])[0]; print('mirror distance cm mean/max',dd.mean().round(3),dd.max().round(2))
