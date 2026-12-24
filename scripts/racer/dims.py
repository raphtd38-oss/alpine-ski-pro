"""dims.py : lengths of the limbs of the racer, those the game computes with (src/game/athlete/anatomy.ts). Writes dims.npz, and four postures to look at in poses.npz."""
import sys; sys.path.insert(0,'.'); from lib import *
r=np.load('rest.npz'); I=torch.as_tensor(r['I']); D=torch.as_tensor(r['D']); sc=torch.as_tensor(r['sc']).clone()
sc[0,PI['scale_uplegs']]+=(44.73-42.24)/10; sc[0,PI['scale_lowlegs']]+=(45.52-40.76)/10; sc[0,PI['scale_spine_length']]-=.45; sc[0,PI['scale_neck_length']]-=.2; sc[0,PI['scale_foot_length']]=.0; sc[0,PI['scale_hip_width']]+=.08; sc[0,PI['scale_lowlegs']]+=0
np.savez('dims.npz',sc=sc.numpy())
rad=np.radians
def P(**k): 
    p=params({n:rad(v) for n,v in k.items()}); return p+sc
both=lambda **k:{f'{s}_{n}':v for n,v in k.items() for s in 'lr'}
ski=dict(both(upleg_rz=-75,knee_bend=80,foot_bend=18,uparm_rz=45,uparm_ry=-20,elbow_bend=70),spine_bend0=18,spine_bend1=18,neck_bend=-20,head_bend=-12)
tuck=dict(both(upleg_rz=-125,knee_bend=115,foot_bend=22,uparm_rz=85,uparm_ry=10,elbow_bend=105),spine_bend0=30,spine_bend1=25,neck_bend=-30,head_bend=-20)
test=dict(l_upleg_rz=-60,r_knee_bend=60,l_uparm_rz=60,r_uparm_ry=-50,spine_bend0=30)
out={}
for n,k in dict(rest={},ski=ski,tuck=tuck,test=test).items():
    v,s,c=body(P(**k),I,D); out[n]=v[0].numpy(); out[n+'_s']=s[0].numpy()
    v2,_,_=body(P(**k),I,D,correct=False); out[n+'_lbs']=v2[0].numpy(); print(n,'corrective mean/max mm',round(float((v2-v).norm(dim=2).mean())*10,1),round(float((v2-v).norm(dim=2).max())*10,1),'height',round(float(v[0,:,1].max()-v[0,:,1].min()),1))
np.savez('poses.npz',F=np.asarray(model().faces),**out)
