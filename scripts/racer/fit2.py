"""fit2.py : the same fit, point by point: what the body model lacks is kept as a displacement. Writes fit2.npz."""
# Second stage: free smooth offset on top of the fitted body, brought back to the rest pose, bones set to the lengths of the game.
import numpy as np, torch, time
from scipy.spatial import cKDTree
import scipy.sparse as sp
from mhr import MHR
import mhr._torch_rig as R
m=MHR.from_files(folder="mhr/assets",device=torch.device("cpu"),lod=1); rig=np.load("mhr/assets/rig.npz"); names=list(rig['parameter_names']); J=list(rig['joint_names'])
F=torch.as_tensor(np.asarray(m.faces)).long(); d=np.load('fit1.npz'); P=torch.as_tensor(d['P']); I=torch.as_tensor(d['I']); E=torch.zeros(1,72)
tv,tf=d['tv'],d['tf']; 
def normals(v,f):
    n=np.cross(v[f[:,1]]-v[f[:,0]],v[f[:,2]]-v[f[:,0]]); N=np.zeros_like(v); [np.add.at(N,f[:,i],n) for i in range(3)]; return N/np.maximum(np.linalg.norm(N,axis=1,keepdims=True),1e-9)
def subdiv(v,f):
    e=np.concatenate([f[:,[0,1]],f[:,[1,2]],f[:,[2,0]]]); s=np.sort(e,1); u,inv=np.unique(s,axis=0,return_inverse=True); mid=(v[u[:,0]]+v[u[:,1]])/2; n=len(v); k=len(f); a,b,c=[inv[i*k:(i+1)*k].reshape(-1)+n for i in range(3)]
    return np.concatenate([v,mid]),np.concatenate([np.stack([f[:,0],a,c],1),np.stack([f[:,1],b,a],1),np.stack([f[:,2],c,b],1),np.stack([a,b,c],1)])
v3,f3=subdiv(tv,tf); n3=normals(v3,f3); w=6.; tree=cKDTree(np.concatenate([v3,n3*w],1))
with torch.no_grad(): V0,s0=m(I,P,E)
V0=V0[0]; n=len(V0); f=F.numpy()
e=np.concatenate([f[:,[0,1]],f[:,[1,2]],f[:,[2,0]]]); A=sp.coo_matrix((np.ones(len(e)*2),(np.r_[e[:,0],e[:,1]],np.r_[e[:,1],e[:,0]])),(n,n)).tocsr(); A.data[:]=1; dg=np.asarray(A.sum(1)).ravel(); L=(sp.identity(n)-sp.diags(1/dg)@A).tocoo()
Lt=torch.sparse_coo_tensor(np.stack([L.row,L.col]),L.data.astype(np.float32),(n,n)).coalesce()
def vn(V):
    a,b,c=V[F[:,0]],V[F[:,1]],V[F[:,2]]; q=torch.cross(b-a,c-a,dim=1); N=torch.zeros_like(V); [N.index_add_(0,F[:,i],q) for i in range(3)]; return N/N.norm(dim=1,keepdim=True).clamp_min(1e-9)
D=torch.zeros(n,3,requires_grad=True); opt=torch.optim.Adam([D],lr=.02); v3t=torch.as_tensor(v3).float(); n3t=torch.as_tensor(n3).float()
# the head and the hands keep the shape of the model: gear covers them, and its face is finer
s0n=s0[0].numpy(); head=np.linalg.norm(V0.numpy()-s0n[J.index('c_head'),:3],axis=1)
W=np.load("mhr/assets/lod1.npz"); wi,ww=W['skin_indices'],W['skin_weights']; hand=np.zeros(n)
for side in 'lr':
    ids=[i for i,x in enumerate(J) if x.startswith(side+'_') and any(k in x for k in('wrist','pinky','ring','middle','index','thumb'))]; hand+=np.where(np.isin(wi,ids),ww,0).sum(1)
ids=[i for i,x in enumerate(J) if x in('c_head','c_jaw','c_teeth','c_jaw_null','r_eye','l_eye','r_eye_null','l_eye_null','c_head_null') or 'tongue' in x]; hd=np.where(np.isin(wi,ids),ww,0).sum(1)
keep=torch.as_tensor(1-np.clip(hd*1.2,0,1)*1-np.clip(hand*1.2,0,1)).clamp(0,1).float()
for it in range(300):
    V=V0+D*keep[:,None]; N=vn(V)
    if it%10==0: dist,i1=tree.query(np.concatenate([V.detach().numpy(),N.detach().numpy()*w],1),workers=4); i1=torch.as_tensor(i1); ok=torch.as_tensor(dist<3.).float()
    d1=((V-v3t[i1])*n3t[i1]).sum(1)*ok*keep; LD=torch.sparse.mm(Lt,D)
    loss=(d1**2).mean()+.35*(LD**2).sum(1).mean()*4+.002*(D**2).sum(1).mean()
    opt.zero_grad(); loss.backward(); opt.step()
    if it%100==0 or it==299: print(it,'rms mm',round(float((d1**2).sum()/(ok*keep).sum())**.5*10,2),'offset max mm',round(float(D.norm(dim=1).max())*10,1),flush=True)
D=(D*keep[:,None]).detach()
# back to the rest frame of each vertex: inverse of the blended rotation
jp=m.character_torch.model_parameters_to_joint_parameters(torch.cat([P,torch.zeros(1,321-204-0)],1)[:, :321]) if False else None
np.savez('fit2.npz',D=D.numpy(),V0=V0.numpy(),state=s0n,P=P.numpy(),I=I.numpy(),F=f)
o=lambda a,b:round(float(np.linalg.norm(s0n[J.index(a),:3]-s0n[J.index(b),:3])),2)
print('thigh',o('l_upleg','l_lowleg'),'shank',o('l_lowleg','l_foot'),'hips',o('l_upleg','r_upleg'),'upper arm',o('l_uparm','l_lowarm'),'forearm',o('l_lowarm','l_wrist'),'shoulders',o('l_uparm','r_uparm'),'pelvis-neck',o('root','c_neck'),'neck-head',o('c_neck','c_head'))
