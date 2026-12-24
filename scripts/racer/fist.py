"""fist.py : hand closed on the grip of a pole. Writes fist.npz."""
import sys; sys.path.insert(0,'.'); from lib import *
from scipy.optimize import least_squares
r=np.load('sculpt.npz'); I=torch.as_tensor(r['I']); D=torch.as_tensor(r['D']); sc=torch.as_tensor(r['sc']); ch=model().character_torch
fl=['index','middle','ring','pinky']; names=[f'l_{f}{k}_rz' for f in fl for k in (1,2,3)]+['l_thumb0_ry','l_thumb0_rz','l_thumb1_rx','l_thumb1_ry','l_thumb1_rz','l_thumb2_rz','l_thumb3_rz']+['l_index1_ry','l_middle1_ry','l_ring1_ry','l_pinky1_ry']
lo=np.radians([0,0,0]*4+[-57,-57,-29,-29,-11,-17,-17]+[-12]*4); hi=np.radians([88,90,75]*4+[57,57,29,29,57,80,80]+[12]*4)
def joints(q):
    P=params({n:float(v) for n,v in zip(names,q)})+sc
    with torch.no_grad(): s=ch.joint_parameters_to_skeleton_state(ch.model_parameters_to_joint_parameters(torch.cat([P,torch.zeros(1,117)],1)))
    return s[0].numpy()
s0=joints(np.zeros(len(names))); at=lambda s,n: s[JI['l_'+n],:3]
def dax(p,c,a): q=p-c; return np.linalg.norm(q-(q@a)*a)
kn=at(s0,'index1')-at(s0,'pinky1'); W=at(s0,'wrist'); mid=(at(s0,'middle1')+at(s0,'ring1'))/2; palm=mid-W; palm/=np.linalg.norm(palm)
nor=np.cross(kn,palm); nor/=np.linalg.norm(nor); th=at(s0,'thumb3')-W
rad=2.45
def unpack(x): 
    q=x[:len(names)]; a=x[len(names):len(names)+3]; a=a/np.linalg.norm(a); return q,a,x[len(names)+3:]
def res(x,full=False):
    q,a,c=unpack(x); s=joints(q); out=[]
    for f,extra in zip(fl,(0,.05,0,-.12)):
        p=[at(s,f+str(k)) for k in (1,2,3)]+[at(s,f+'_null')]
        for t,(u,v),w in (((2.75),(p[0],p[1]),1),((2.45),(p[1],p[2]),1.2),((2.25),(p[2],p[3]),1.2)): out.append(w*(dax((u+v)/2,c,a)-t-extra))
        out+= [.6*(dax(p[1],c,a)-2.95-extra),.6*(dax(p[2],c,a)-2.55-extra),.8*(dax(p[3],c,a)-2.25-extra)]
    tb=[at(s,'thumb'+str(k)) for k in (1,2,3)]+[at(s,'thumb_null')]
    out+= [1.0*(dax((tb[1]+tb[2])/2,c,a)-2.9),1.2*(dax(tb[2],c,a)-3.1),1.2*(dax((tb[2]+tb[3])/2,c,a)-3.2)]
    goal=at(s,'index3'); rr=goal-c; rr=rr-(rr@a)*a; rr/=np.linalg.norm(rr); goal=(goal+at(s,'index_null'))/2+rr*1.75-a*0.6; out+=list(.7*(tb[3]-goal))
    row=(at(s,'index1')-at(s,'pinky1')); row/=np.linalg.norm(row); out.append(3*(np.degrees(np.arccos(np.clip(row@a,-1,1)))-14)/14*.3)
    out+=list(.04*(q)); out.append(.4*((c-mid)@a))
    return np.array(out)
x0=np.r_[np.radians([55,75,40]*4),np.radians([10,10,8,8,15,25,25]),np.radians([3,3,3,3]),kn/np.linalg.norm(kn),mid+palm*1.0+nor*2.6]
best=None
for sg in (1,-1):
    y=x0.copy(); y[-3:]=mid+palm*1.0+sg*nor*2.6
    o=least_squares(res,y,bounds=(np.r_[lo,[-2]*3,[-300]*3],np.r_[hi,[2]*3,[300]*3]),diff_step=1e-2,max_nfev=120)
    print(sg,'cost',round(o.cost,3)); 
    if best is None or o.cost<best.cost: best=o
q,a,c=unpack(best.x); print({n:round(float(np.degrees(v))) for n,v in zip(names,q)}); print('axis',a.round(3),'centre from wrist',(c-W).round(2))
P=params({n:float(v) for n,v in zip(names,q)})+sc; v,s,_=body(P,I,D)
np.savez('fist.npz',V=v[0].numpy(),F=np.asarray(model().faces),S=s[0].numpy(),axis=a,centre=c,wrist=W,elbow=at(s0,'lowarm'),row=(at(s0,'index1')-at(s0,'pinky1')),knuckle=at(s0,'middle1'))
