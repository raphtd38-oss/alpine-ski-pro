"""Skeleton of the racer: joints of the body model, plus half-way and twist helpers (same rules as src/render/racer/skeleton.ts)."""
import numpy as np
from scipy.spatial.transform import Rotation as Ro
A="mhr/assets"; J=[str(x) for x in np.load(A+"/rig.npz")['joint_names']]; JI={n:i for i,n in enumerate(J)}
MAIN=dict(pelvis='root',spine1='c_spine0',spine2='c_spine1',spine3='c_spine2',chest='c_spine3',neck='c_neck',head='c_head')
for s,S in (('l','L'),('r','R')): MAIN.update({'clavicle'+S:s+'_clavicle','arm'+S:s+'_uparm','fore'+S:s+'_lowarm','hand'+S:s+'_wrist','thigh'+S:s+'_upleg','shin'+S:s+'_lowleg','foot'+S:s+'_foot'})
def swing(rel,d):
    """shortest turn taking the unit vector d where rel takes it"""
    e=rel.apply(d); c=np.cross(np.broadcast_to(d,e.shape),e); s=np.linalg.norm(c,axis=-1); k=np.arctan2(s,(e*d).sum(-1)); return Ro.from_rotvec(c/np.maximum(s,1e-9)[...,None]*k[...,None])
def half(a,b,t=.5): return a*Ro.from_rotvec((a.inv()*b).as_rotvec()*t)
def bones(S):
    """S: joint states (n,127,8), the first one at rest. -> names, turns {name: Rotation(n)}, positions {name:(n,3)}"""
    R={};P={}
    for b,j in MAIN.items():
        q=Ro.from_quat(S[:,JI[j],3:7]); R[b]=q*q[0].inv(); P[b]=S[:,JI[j],:3].astype(float)
    for s in 'LR':
        d=P['shin'+s][0]-P['thigh'+s][0]; d/=np.linalg.norm(d); rel=R['pelvis'].inv()*R['thigh'+s]; sw=swing(rel,d)
        R['thigh0'+s]=R['pelvis']*sw; R['hip'+s]=R['pelvis']*Ro.from_rotvec(sw.as_rotvec()*.5); P['thigh0'+s]=P['hip'+s]=P['thigh'+s]
        R['knee'+s]=half(R['thigh'+s],R['shin'+s]); P['knee'+s]=P['shin'+s]
        d=P['fore'+s][0]-P['arm'+s][0]; d/=np.linalg.norm(d); rel=R['clavicle'+s].inv()*R['arm'+s]; sw=swing(rel,d)
        R['arm0'+s]=R['clavicle'+s]*sw; R['shoulder'+s]=R['clavicle'+s]*Ro.from_rotvec(sw.as_rotvec()*.5); P['arm0'+s]=P['shoulder'+s]=P['arm'+s]
        R['elbow'+s]=half(R['arm'+s],R['fore'+s]); P['elbow'+s]=P['fore'+s]
        d=P['hand'+s][0]-P['fore'+s][0]; d/=np.linalg.norm(d); rel=R['fore'+s].inv()*R['hand'+s]; R['fore1'+s]=R['fore'+s]*(swing(rel,d).inv()*rel); P['fore1'+s]=P['fore'+s]
    return list(R),R,P
