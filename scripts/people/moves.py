"""moves.py : loops cut out of the recorded motions, on the body of a performer, as moves of the 22 bones from the posture it was dressed in."""
import numpy as np; from scipy.spatial.transform import Rotation as Ro; from pose import *
FPS=15
KEY=['Head','L Hand','R Hand','L Forearm','R Forearm','L Foot','R Foot','L Calf','R Calf','Spine2']
def slerp(A,B,t):
    """turns (…,3,3) from A to B"""
    s=A.shape; r=Ro.from_matrix((np.transpose(A,(0,2,1))@B)); return A@Ro.from_rotvec(r.as_rotvec()*np.reshape(t,(-1,1))).as_matrix().reshape(s)
def play(body,clip):
    """the whole motion on this body: turns and places, 30 images a second"""
    c=Clip(clip); r=[c.on(body,f) for f in range(c.n)]; return np.array([q for q,_ in r]),np.array([p for _,p in r])
def find(body,P,a,b,least,most,m=6):
    """the loop between images a and b that closes best"""
    ids=[body.ix['Bip01 '+k] for k in KEY]; X=P[:,ids]-P[:,[body.ix['Bip01 Pelvis']]]*[1,0,1]; X=X.reshape(len(P),-1); V=np.gradient(X,axis=0)*30; best=(1e9,0,0)
    for i in range(max(a,m),b-least):
        j=np.arange(i+least,min(i+most,b)); 
        if not len(j): continue
        c=((X[j]-X[i])**2).sum(1)+.012*((V[j]-V[i])**2).sum(1); k=c.argmin()
        if c[k]<best[0]: best=(c[k],i,j[k])
    return best
def loop(body,Q,P,i,j,m=6,walk=False):
    """images i to j, the end melting into the beginning; last image = first"""
    Q,P=Q.copy(),P.copy(); q,p=Q[i:j+1].copy(),P[i:j+1].copy(); pel=body.ix['Bip01 Pelvis']; go=(P[j,pel]-P[i,pel])*[1,0,1]
    for t in range(1,m+1):
        k=j-i-m+t; w=t/m; w=w*w*(3-2*w); q[k]=slerp(q[k],Q[i-m+t],np.full(len(q[k]),w)); p[k]=p[k]*(1-w)+(P[i-m+t]+go)*w
    if walk: p=p-(np.arange(len(p))/(len(p)-1))[:,None,None]*go
    return q,p,np.linalg.norm(go)
def face(body,q,p):
    """turned to +Z and set over the origin, feet on the ground"""
    x=p[:,body.ix['Bip01 L UpperArm']]-p[:,body.ix['Bip01 R UpperArm']]; h=p[:,body.ix['Bip01 L Thigh']]-p[:,body.ix['Bip01 R Thigh']]; d=(x/np.linalg.norm(x,axis=1)[:,None]+h/np.linalg.norm(h,axis=1)[:,None]).mean(0); yaw=np.arctan2(d[2],d[0]); c,s=np.cos(yaw),np.sin(yaw); R=np.array([[c,0,s],[0,1,0],[-s,0,c]]); q=R@q; p=p@R.T; o=p[:,body.ix['Bip01 Pelvis']].mean(0)*[1,0,1]; return q,p-o,R,o
def turned(body,q,p,extra):
    """extra: {bone: f(t) -> turn vector in space}; what hangs from the bone follows"""
    kids={i:[i] for i in range(len(body.bones))}
    for i in range(len(body.bones)-1,-1,-1):
        if body.par[i]>=0: kids[body.par[i]]=kids[body.par[i]]+kids[i]
    q,p=q.copy(),p.copy()
    for n,f in extra.items():
        i=body.ix['Bip01 '+n]; k=np.array(kids[i])
        for t in range(len(q)): r=Ro.from_rotvec(f(t/(len(q)-1))).as_matrix(); q[t,k]=r@q[t,k]; p[t,k]=(p[t,k]-p[t,i])@r.T+p[t,i]
    return q,p
def below(body,n):
    """a bone and all that hangs from it"""
    out=[body.ix['Bip01 '+n]]
    for i,p in enumerate(body.par):
        if p in out: out.append(i)
    return np.array(out)
def reach(b,Q,P,s,at,fw,n):
    """the arm of side s bent so that the hand closes on a place: at, way of the fingers, way out of the palm. The elbow stays low and outside."""
    import props as pr
    Q,P=Q.copy(),P.copy(); u,f,h=[b.ix[f'Bip01 {s} {k}'] for k in ('UpperArm','Forearm','Hand')]; unit=lambda v: v/np.linalg.norm(v)
    def turn(k,R,to=None): i=below(b,f'{s} {k}'); o=P[i[0]].copy(); Q[i]=R@Q[i]; P[i]=(P[i]-o)@R.T+(o if to is None else to)
    def axes(a,c): c=unit(c-a*(c@a)); return np.stack([a,c,np.cross(a,c)],1)
    c0,_,f0,n0=pr.palm(b,Q,P,s); A,B=axes(unit(np.array(n0)),f0),axes(unit(np.array(n,float)),np.array(fw,float)); Rh=B@A.T; w=at-Rh@(c0-P[h])
    l1,l2=np.linalg.norm(P[f]-P[u]),np.linalg.norm(P[h]-P[f]); d=w-P[u]; D=min(np.linalg.norm(d),l1+l2-.008); d=unit(d); x=unit((P[b.ix['Bip01 L UpperArm']]-P[b.ix['Bip01 R UpperArm']])*[1,0,1]); low=np.array([0,-1.,0])+x*(.55 if s=='L' else -.55); e=unit(low-d*(low@d)); a=(l1*l1-l2*l2+D*D)/(2*D); el=P[u]+d*a+e*np.sqrt(max(l1*l1-a*a,1e-6)); w=P[u]+d*D
    o1,o2=unit(P[f]-P[u]),unit(P[h]-P[f]); n1,n2=unit(el-P[u]),unit(w-el); R1=axes(n1,np.cross(n1,n2))@axes(o1,np.cross(o1,o2)).T; turn('UpperArm',R1); o2=unit(P[h]-P[f]); turn('Forearm',axes(n2,np.cross(n1,n2))@axes(o2,np.cross(n1,n2)).T,el)
    _,_,f0,n0=pr.palm(b,Q,P,s); turn('Hand',B@axes(unit(np.array(n0)),f0).T,w); return Q,P
def grasp(b,Q,P,spot,where):
    """hands on something that moves with the head: spot answers its middle and axes, where says how each hand holds it. Kept for all the images."""
    c,*X=spot(b,Q,P); X=np.stack(X,1); H=b.ix['Bip01 Head']; b.hold=[(s,Q[H].T@(c+X@np.array(at)-P[H]),Q[H].T@X@np.array(fw,float),Q[H].T@X@np.array(n,float)) for s,(at,fw,n) in where.items()]; return held(b,Q[None],P[None])[0][0],held(b,Q[None],P[None])[1][0]
def held(b,q,p):
    """a motion with its hands kept where grasp put them"""
    H=b.ix['Bip01 Head']; q,p=q.copy(),p.copy()
    for t in range(len(q)):
        for s,at,fw,n in getattr(b,'hold',()): q[t],p[t]=reach(b,q[t],p[t],s,p[t,H]+q[t,H]@at,q[t,H]@fw,q[t,H]@n)
    return q,p
def sampled(q,p,fps=FPS):
    """a whole number of rows; the last equals the first"""
    n=len(q)-1; m=max(2,round(n*fps/30)); f=np.linspace(0,n,m+1); a=np.minimum(f.astype(int),n-1); w=f-a; Q=np.array([slerp(q[i],q[i+1],np.full(len(q[i]),t)) for i,t in zip(a,w)]); return Q,p[a]*(1-w)[:,None,None]+p[a+1]*w[:,None,None],n/30
ARMS=('Clavicle','UpperArm','Forearm','ForeTwist','UpArmTwist','Hand','Finger')
def halfway(b,A,B,share=.5):
    """the posture A with its arms on the way to those of B: clothes made there fold well in both"""
    Q=A[0].copy()
    for i,n in enumerate(b.bones):
        p=b.par[i]
        if p>=0 and any(k in n for k in ARMS): la,lb=A[0][p].T@A[0][i],B[0][p].T@B[0][i]; Q[i]=Q[p]@slerp(la[None],lb[None],[share])[0]
        elif p>=0: Q[i]=A[0][i]
    return b.world({n:Q[i] for i,n in enumerate(b.bones)},A[1][0])
def dressing(b,d):
    """how a performer stands while being dressed: turns and places"""
    import props as pr
    clip,frame=d['dress']; A=Clip(clip).on(b,frame); c=(d.get('moves') or {}).get('idle') or d.get('calm')
    if c and c[0]!=clip and d.get('half',.5): B=Clip(c[0]); A=halfway(b,A,B.on(b,min(60,B.n-1)),d.get('half',.5))
    for s,src in d.get('grips',{}).items(): A=pr.grip(b,*A,s,src)
    return grasp(b,*A,pr.shoulder,pr.SHOULDER) if d.get('hold')=='shoulder' else A
if __name__=='__main__':
    import sys; b=dict(m=Body('Sports_Male_01'),f=Body('Sports_Female_01'))
    for s in sys.argv[1:]:
        n,a,e,lo,hi=(s.split(':')+['0','0','45','150'][len(s.split(':'))-1:])[:5]; B=b[n[0]]; Q,P=play(B,n); e=int(e) or len(Q)-1; c,i,j=find(B,P,int(a),e,int(lo),int(hi)); print(s,'->',i,j,'length',round((j-i)/30,2),'s, gap',round(c**.5*100,1),'cm')
