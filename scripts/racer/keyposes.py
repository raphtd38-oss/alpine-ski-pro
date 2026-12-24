"""keyposes.py : key postures (rest, crouch, tuck, standing) the suit and its folds are made for. Writes keyposes.npz."""
import sys; sys.path.insert(0,'.'); from lib import *
r=np.load('sculpt.npz'); I=torch.as_tensor(r['I']); D=torch.as_tensor(r['D']); sc=torch.as_tensor(r['sc']); rad=np.radians
both=lambda **k:{f'{s}_{n}':v for n,v in k.items() for s in 'lr'}
K=dict(rest={},
 crouch=dict(both(upleg_rz=-98,upleg_ry=-4,knee_bend=82,foot_bend=18,uparm_rz=52,uparm_ry=8,elbow_bend=68,lowarm_twist=-35,clavicle_ry=8),spine_bend0=20,spine_bend1=17,neck_bend=-24,head_bend=-14),
 tuck=dict(both(upleg_rz=-128,upleg_ry=-2,knee_bend=112,foot_bend=22,uparm_rz=88,uparm_ry=-8,elbow_bend=105,lowarm_twist=-40,clavicle_ry=16),spine_bend0=24,spine_bend1=22,neck_bend=-34,head_bend=-24),
 stand=dict(both(upleg_rz=-22,knee_bend=26,foot_bend=10,uparm_rz=-30,uparm_ry=35,elbow_bend=40,lowarm_twist=-30),spine_bend0=8,spine_bend1=4))
P=torch.cat([params({n:rad(x) for n,x in k.items()}) for k in K.values()])+sc; v,s,_=body(P,I,D)
np.savez('keyposes.npz',S=s.numpy(),V=v.numpy(),names=np.array(list(K)))
