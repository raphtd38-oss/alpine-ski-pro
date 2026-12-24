"""rest.py : the fitted body standing, arms away from the sides. Writes rest.npz."""
import sys; sys.path.insert(0,'.'); from lib import *
d=np.load('fit2.npz'); P=torch.as_tensor(d['P']); I=torch.as_tensor(d['I']); D=torch.as_tensor(d['D'])
V,st,_=body(P,I)
Dr=torch.linalg.solve(linear(st),D[...,None])[...,0]
V2,_,_=body(P,I,Dr); print('offset kept',float((V2[0]-V[0]-D).abs().max()))
sc=torch.zeros(1,204); sc[0,68:]=P[0,68:]; sc[0,68:122]=0; sc[0,122:130]=0
def dist(st,a,b): return float((st[0,JI[a],:3]-st[0,JI[b],:3]).norm())
def measure(Pq):
    v,s,_=body(Pq,I,Dr); return v,s,[round(x,2) for x in (dist(s,'l_upleg','l_lowleg'),dist(s,'l_lowleg','l_foot'),dist(s,'l_upleg','r_upleg'),dist(s,'l_uparm','l_lowarm'),dist(s,'l_lowarm','l_wrist'),dist(s,'l_uparm','r_uparm'),dist(s,'root','c_neck'),float(v[0,:,1].max()-v[0,:,1].min()))]
print('mean body',measure(torch.zeros(1,204))[2]); print('fitted   ',measure(sc)[2]); print({PN[i]:round(float(sc[0,i]),2) for i in range(204) if abs(sc[0,i])>.01})
for n in ('scale_uplegs','scale_lowlegs','scale_spine_length','scale_uparms','scale_lowarms','scale_shoulder_width','scale_hip_width','scale_hip_height','scale_neck_length'):
    q=sc.clone(); q[0,PI[n]]+=.5; print(n,measure(q)[2])
np.savez('rest.npz',I=I.numpy(),D=Dr.numpy(),sc=sc.numpy())
lm=rig['limit_parameter_index']; print({PN[lm[i]]:(round(float(np.degrees(rig['limit_min'][i]))),round(float(np.degrees(rig['limit_max'][i])))) for i in range(len(lm)) if lm[i]<68})
