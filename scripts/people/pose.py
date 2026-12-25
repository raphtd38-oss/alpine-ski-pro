"""pose.py : a free body in an image of a recorded motion."""
import os,numpy as np
H=os.path.join(os.path.abspath(os.environ.get('PEOPLE_WORK') or os.getcwd()),'')  # av/, clips/ and out/ are there
class Body:
    def __init__(s,n):
        d=np.load(H+f'av/{n}.npz',allow_pickle=False); s.name=n; s.V=d['V'].astype(float); s.F=d['F']; s.uv=d['uv']; s.mat=d['mat']; s.mats=[str(x) for x in d['mats']]; s.bones=[str(x) for x in d['bones']]; s.ix={b:i for i,b in enumerate(s.bones)}; s.par=d['parent']; s.W=d['W'].astype(float); s.R=d['R'].astype(float); s.keys={str(k):v for k,v in zip(d['keys'],d['K'])}
        s.off=np.array([s.R[i,:3,:3].T@(s.R[i,:3,3]-s.R[p,:3,3]) if p<0 else s.R[p,:3,:3].T@(s.R[i,:3,3]-s.R[p,:3,3]) for i,p in enumerate(s.par)])
    def world(s,turn,root):
        """turn: {bone: 3x3 in space}; the others follow their parent as at rest"""
        Q=np.empty((len(s.bones),3,3)); P=np.empty((len(s.bones),3))
        for i,p in enumerate(s.par):
            b=s.bones[i]
            if p<0: Q[i]=turn.get(b,s.R[i,:3,:3]); P[i]=root; continue
            Q[i]=turn[b] if b in turn else Q[p]@s.R[p,:3,:3].T@s.R[i,:3,:3]; P[i]=P[p]+Q[p]@s.off[i]
        return Q,P
    def skin(s,Q,P,V=None,W=None):
        V=s.V if V is None else V; W=s.W if W is None else W; M=Q@np.transpose(s.R[:,:3,:3],(0,2,1)); O=P-np.einsum('bij,bj->bi',M,s.R[:,:3,3]); return np.einsum('vb,bij,vj->vi',W,M,V,optimize=True)+W@O
class Clip:
    def __init__(s,n): d=np.load(H+f'clips/{n}.npz'); s.name=n; s.bones=[str(b) for b in d['bones']]; s.Q=d['Q'].astype(float); s.T=d['T'].astype(float); s.n=len(s.Q); s.pel=s.bones.index('Bip01 Pelvis') if 'Bip01 Pelvis' in s.bones else 0
    def turn(s,f): return {b:s.Q[f,i] for i,b in enumerate(s.bones)}
    def on(s,body,f):
        q=s.turn(f); feet=[i for i,b in enumerate(s.bones) if b.endswith('L Foot') or b.endswith('R Foot')]; c=s.T[f,s.pel]; k=body.R[body.ix['Bip01 L Thigh'],1,3]/max(np.linalg.norm(s.T[0,s.bones.index('Bip01 L Thigh')]-s.T[0,s.bones.index('Bip01 L Calf')])+np.linalg.norm(s.T[0,s.bones.index('Bip01 L Calf')]-s.T[0,s.bones.index('Bip01 L Foot')])+.09,.1); return body.world(q,np.array([c[0]*k,c[1]*k,c[2]*k]))
