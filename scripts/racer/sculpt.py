"""sculpt.py : the build of a racer on the fitted body: thighs, buttocks, back, neck. Writes sculpt.npz."""
import sys; sys.path.insert(0,'.'); from lib import *
"""Racer's build: offsets (cm) added to the fitted body in its rest frame."""
r=np.load('rest.npz'); I=torch.as_tensor(r['I']); D=torch.as_tensor(r['D']).clone(); sc=torch.as_tensor(np.load('dims.npz')['sc'])
def ss(a,b,x): t=np.clip((x-a)/(b-a),0,1); return t*t*(3-2*t)
def measure(D,sc):
    v,s,_=body(sc,I,D,correct=False); return v[0].numpy(),s[0].numpy()[:,:3]
v,p=measure(D,sc); W=v.copy(); F=np.asarray(model().faces)
l=np.load(A+'/lod1.npz'); wi,ww=l['skin_indices'],l['skin_weights']
def part(keys): 
    k=np.array([any(q in n for q in keys) for n in J]); return (ww*k[wi]).sum(1)
armw=part(('uparm','lowarm','wrist','pinky','ring','middle','index','thumb'))
N=np.zeros_like(v)
def normals(v):
    n=np.zeros_like(v); f=np.cross(v[F[:,1]]-v[F[:,0]],v[F[:,2]]-v[F[:,0]]); [np.add.at(n,F[:,k],f) for k in range(3)]; return n/np.linalg.norm(n,axis=1)[:,None]
for sgn,s in ((1,'l'),(-1,'r')):
    h,k,a=p[JI[s+'_upleg']],p[JI[s+'_lowleg']],p[JI[s+'_foot']]
    ax=(k-h)/np.linalg.norm(k-h); L=np.linalg.norm(k-h); q=v-h; t=(q@ax)/L; rad=q-np.outer(q@ax,ax); ex=np.array([sgn,0,0.])-ax*sgn*ax[0]; ex/=np.linalg.norm(ex); ez=np.cross(ex,ax)*sgn; ez*=np.sign(ez[2])
    ang=np.arctan2(rad@ex,rad@ez)   # 0 = front, + = outside
    side=ss(-1.5,1.5,sgn*v[:,0])*(1-armw)
    w=side*ss(-.02,.16,t)*(1-ss(.80,1.0,t))
    # thigh: thicker, most at the front and the outside (vasti), hamstrings behind
    g=.085+.03*np.cos(ang-np.radians(35))+.02*np.cos(2*(ang-np.radians(180)))
    W+=(w*g)[:,None]*rad
    # teardrop of the vastus medialis and the lateralis above the knee
    def bump(t0,a0,st,sa,amp): return amp*np.exp(-((t-t0)/st)**2-(np.angle(np.exp(1j*(ang-np.radians(a0))))/np.radians(sa))**2)*side
    b=bump(.80,-38,.085,30,.95)+bump(.68,48,.16,28,.55)+bump(.45,5,.22,22,.35)
    W+=b[:,None]*rad/np.maximum(np.linalg.norm(rad,axis=1),1e-6)[:,None]
    # calf and shin
    q2=v-k; ax2=(a-k)/np.linalg.norm(a-k); t2=(q2@ax2)/np.linalg.norm(a-k); rad2=q2-np.outer(q2@ax2,ax2); W+=(side*ss(.02,.2,t2)*(1-ss(.5,.8,t2))*.05)[:,None]*rad2
# glutes and hips
hy=p[JI['l_upleg']][1]; back=ss(1,-8,v[:,2]) if False else ss(-1,-9,-np.abs(v[:,2]))*(v[:,2]<0)
g=np.exp(-((v[:,1]-(hy-1))/8.5)**2)*np.exp(-((np.abs(v[:,0])-7.5)/7)**2)*(v[:,2]<0)*(1-armw); W[:,2]-=1.5*g
# lower crotch and gluteal fold: the hip joints of the game sit higher over them
c=np.exp(-((v[:,1]-91.5)/9.)**2)*np.exp(-(v[:,0]/13.)**2)*(1-armw); W[:,1]-=2.6*c
# neck
n=part(('neck',))*(1-part(('head','jaw'))); ny=p[JI['c_neck']]; W[:,0]+=.06*n*(v[:,0]); W[:,2]+=.05*n*(v[:,2]-ny[2]-1)
# shoulders, back
sh=np.exp(-((v[:,1]-p[JI['c_spine3']][1]+4)/14)**2)*(1-armw)*(np.abs(v[:,0])<24); W[:,0]+=.025*sh*v[:,0]
wa=np.exp(-((v[:,1]-(p[JI['c_spine1']][1]))/9)**2)*(1-armw)*(np.abs(v[:,0])<22); W[:,0]-=.02*wa*v[:,0]; W[:,2]-=.03*wa*(v[:,2])
d=W-v
# smooth the offset field over the mesh
from scipy.sparse import coo_matrix,diags
e=np.vstack([F[:,[0,1]],F[:,[1,2]],F[:,[2,0]]]); e=np.vstack([e,e[:,::-1]]); Ad=coo_matrix((np.ones(len(e)),(e[:,0],e[:,1])),shape=(len(v),)*2).tocsr(); Ad.data[:]=1; Lp=diags(1/np.asarray(Ad.sum(1)).ravel())@Ad
for _ in range(6): d=.5*d+.5*(Lp@d)
D2=D+torch.as_tensor(d,dtype=torch.float32)[None]
v2,p2=measure(D2,sc)
from scipy.spatial import ConvexHull
def girth(v,y,x0,x1): k=(np.abs(v[:,1]-y)<1.2)&(v[:,0]>x0)&(v[:,0]<x1); return round(ConvexHull(v[k][:,[0,2]]).area,1)
h,k=p[JI['l_upleg']],p[JI['l_lowleg']]
for n,q in (('avant',v),('après',v2)): print(n,'height',round(np.ptp(q[:,1]),1),'thigh',girth(q,h[1]-14,.5,40),girth(q,(h[1]+k[1])/2,0,40),'knee',girth(q,k[1],0,40),'hips',girth(q,h[1],-40,40),'waist',girth(q,h[1]+18,-22,22),'crotch',round(min(q[(np.abs(q[:,0])<.6)&(q[:,1]>70)&(q[:,1]<110)][:,1])-q[:,1].min(),1))
np.savez('sculpt.npz',I=I.numpy(),D=D2.numpy(),sc=sc.numpy())
rad=np.radians
def P(**k): return params({n:rad(x) for n,x in k.items()})+sc
both=lambda **k:{f'{s}_{n}':x for n,x in k.items() for s in 'lr'}
ski=dict(both(upleg_rz=-88,knee_bend=72,foot_bend=18,uparm_rz=40,uparm_ry=0,elbow_bend=70),spine_bend0=14,spine_bend1=14,neck_bend=-20,head_bend=-12)
out={}
for n,k in dict(rest={},ski=ski).items(): out[n]=body(P(**k),I,D2)[0][0].numpy(); out[n+'0']=body(P(**k),I,D)[0][0].numpy()
np.savez('sculpt_v.npz',F=F,**out)
