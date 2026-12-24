"""lib.py : the body model (MHR) with the build of the racer, for any posture."""
import os
import numpy as np, torch
from mhr import MHR
import mhr._torch_rig as R
A=os.environ.get("MHR_ASSETS","mhr/assets")
rig=np.load(A+"/rig.npz"); PN=[str(x) for x in rig['parameter_names']]; J=[str(x) for x in rig['joint_names']]; PAR=rig['joint_parents']; PI={n:i for i,n in enumerate(PN)}; JI={n:i for i,n in enumerate(J)}
_m={}
def model(lod=1):
    if lod not in _m: _m[lod]=MHR.from_files(folder=A,device=torch.device("cpu"),lod=lod)
    return _m[lod]
def params(k):
    p=torch.zeros(1,204)
    for n,v in k.items(): p[0,PI[n]]=v
    return p
def body(P,I,D=None,lod=1,correct=True):
    """vertices (cm) and joint states of the body: identity I, free offset D in the rest frame, pose and bone lengths P"""
    m=model(lod); ch=m.character_torch; b=P.shape[0]; E=torch.zeros(b,72)
    with torch.no_grad():
        rest=ch.blend_shape(torch.cat([I.expand(b,-1),E],1)).clone()
        if D is not None: rest+=D
        jp=ch.model_parameters_to_joint_parameters(torch.cat([P,torch.zeros(b,117)],1)); st=ch.joint_parameters_to_skeleton_state(jp)
        co=m.pose_correctives_model(joint_parameters=jp) if correct else None
        if correct: rest=rest+co
        return ch.skin_points(st,rest),st,co
def linear(st,lod=1):
    """blended 3x3 of each vertex for the state st"""
    ch=model(lod).character_torch; l=ch.linear_blend_skinning; js=R._state_multiply(st,l.inverse_bind_pose)[0]; q=js[:,3:7]; s=js[:,7]
    M=torch.stack([R._rotate_vector(q,torch.eye(3)[k].expand(len(q),3))*s[:,None] for k in range(3)],2)
    W=torch.zeros(l.num_vertices,3,3); W.index_add_(0,l.vert_indices_flattened,M[l.skin_indices_flattened]*l.skin_weights_flattened[:,None,None]); return W
