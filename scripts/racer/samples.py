"""samples.py : 261 postures drawn at random in the ranges of the joints, that the suit is made to follow. Writes samples.npz."""
import sys; sys.path.insert(0,'.'); from lib import *
"""Postures of a ski racer sampled with the body model and its correctives: vertices and bone turns, for the skin of the game rig."""
r=np.load('sculpt.npz'); I=torch.as_tensor(r['I']); D=torch.as_tensor(r['D']); sc=torch.as_tensor(r['sc']); rad=np.radians
rng=np.random.default_rng(7); n=int(sys.argv[1]) if len(sys.argv)>1 else 260
def U(a,b): return rng.uniform(a,b)
def N(m,s,a,b): return float(np.clip(rng.normal(m,s),a,b))
def pose(k):
    d={}; kind='ski' if k%10<7 else 'up' if k%10<9 else 'wild'
    if kind=='ski': tr=U(5,60); 
    elif kind=='up': tr=U(-15,30)
    else: tr=U(-10,60)
    d.update(spine_bend0=tr*.45+N(0,4,-8,8),spine_bend1=tr*.35+N(0,4,-8,8),spine_lean0=N(0,8,-20,20),spine_lean1=N(0,8,-20,20),spine_twist0=N(0,8,-20,20),spine_twist1=N(0,8,-20,20),
             neck_bend=-tr*.5+N(0,8,-15,15),neck_lean=N(0,8,-20,20),neck_twist=N(0,14,-35,35),head_bend=-tr*.2+N(0,6,-12,12),head_twist=N(0,10,-25,25))
    for s in 'lr':
        fl=dict(ski=U(30,130),up=U(-18,60),wild=U(-15,130))[kind]; kn=dict(ski=U(25,133),up=U(0,70),wild=U(0,133))[kind]
        d.update({s+'_upleg_rz':-fl,s+'_upleg_ry':N(0,12,-35,28),s+'_upleg_twist':N(0,14,-40,40),s+'_knee_bend':kn,s+'_foot_bend':N(10,8,-10,25)})
        rz=dict(ski=U(5,95),up=U(-55,60),wild=U(-55,112))[kind]
        d.update({s+'_uparm_rz':rz,s+'_uparm_ry':dict(ski=U(-35,45),up=U(-45,40),wild=U(-50,65))[kind],s+'_uparm_twist':N(0,28,-75,85),s+'_elbow_bend':dict(ski=U(25,112),up=U(-5,100),wild=U(-5,112))[kind],
                  s+'_lowarm_twist':N(-30,30,-110,45),s+'_wrist_ry':N(0,10,-20,20),s+'_wrist_rz':N(0,12,-25,25),s+'_clavicle_ry':U(0,22),s+'_clavicle_rz':N(0,6,-14,14)})
    return {q:rad(x) for q,x in d.items() if q in PI}
missing=[q for q in ('spine_lean0','neck_lean','neck_twist','head_twist','l_lowarm_twist','l_clavicle_ry','l_uparm_twist') if q not in PI]; print('missing',missing)
P=torch.cat([params({})]+[params(pose(k)) for k in range(n)])+sc
V=[];St=[]
for a in range(0,len(P),20):
    v,s,_=body(P[a:a+20],I,D); V.append(v.numpy()); St.append(s.numpy())
V=np.concatenate(V); St=np.concatenate(St); V0,_,_=body(P[:1],I,D,correct=False)
np.savez('samples.npz',V=V.astype(np.float32),S=St.astype(np.float32),rest=V0[0].numpy().astype(np.float32),F=np.asarray(model().faces))
print(V.shape,St.shape, 'height cm of samples', V[:,:,1].min(1)[:3])
