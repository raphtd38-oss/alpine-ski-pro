"""fit.py : first fit of the body model (MHR) to the free male body: size, build and posture. Writes fit1.npz."""
# Fit the open body model to the CC0 athletic male: identity + bone lengths + pose, then a smooth free offset.
import numpy as np, torch, time, sys
from scipy.spatial import cKDTree
from mhr import MHR
torch.manual_seed(0); LOD=1
m=MHR.from_files(folder="mhr/assets",device=torch.device("cpu"),lod=LOD); names=list(np.load("mhr/assets/rig.npz")['parameter_names'])
F=torch.as_tensor(np.asarray(m.faces)).long()
d=np.load('male_cc0.npz'); v=d['v']*100*(182/169.0); q=d['q']
# dense target: catmull-clark-like by simple subdivision of quads (points + normals)
def tri(q): 
    a=q[q[:,3]>=0]; b=q[q[:,3]<0]; return np.concatenate([a[:,[0,1,2]],a[:,[0,2,3]],b[:,:3]])
T=tri(q)
def normals(v,f):
    n=np.cross(v[f[:,1]]-v[f[:,0]],v[f[:,2]]-v[f[:,0]]); N=np.zeros_like(v); [np.add.at(N,f[:,i],n) for i in range(3)]; return N/np.maximum(np.linalg.norm(N,axis=1,keepdims=True),1e-9)
def subdiv(v,f):
    e=np.concatenate([f[:,[0,1]],f[:,[1,2]],f[:,[2,0]]]); s=np.sort(e,1); u,inv=np.unique(s,axis=0,return_inverse=True); mid=(v[u[:,0]]+v[u[:,1]])/2; n=len(v); k=len(f); a,b,c=[inv[i*k:(i+1)*k].reshape(-1)+n for i in range(3)]
    return np.concatenate([v,mid]),np.concatenate([np.stack([f[:,0],a,c],1),np.stack([f[:,1],b,a],1),np.stack([f[:,2],c,b],1),np.stack([a,b,c],1)])
v2,T2=subdiv(v,T); n2=normals(v2,T2); tree=cKDTree(v2); print('target',v2.shape,v2.min(0),v2.max(0))
P0=torch.zeros(1,204,requires_grad=True); I0=torch.zeros(1,45,requires_grad=True); E=torch.zeros(1,72)
free=[i for i,n in enumerate(names[:204]) if i<68 or (n.startswith('scale_') and 'eye' not in n and 'index' not in n and 'middle' not in n and 'ring' not in n and 'pinky' not in n and 'thumb' not in n)]
fingers=[i for i in range(68,122)]
mask=torch.zeros(204); mask[free]=1; maskf=mask.clone(); maskf[fingers]=1
with torch.no_grad(): P0[0,1]=0
def vn(V):
    a,b,c=V[F[:,0]],V[F[:,1]],V[F[:,2]]; n=torch.cross(b-a,c-a,dim=1); N=torch.zeros_like(V); [N.index_add_(0,F[:,i],n) for i in range(3)]; return N/N.norm(dim=1,keepdim=True).clamp_min(1e-9)
opt=torch.optim.Adam([{'params':[P0],'lr':.03},{'params':[I0],'lr':.08}])
lim=torch.as_tensor(np.load("mhr/assets/rig.npz")['limit_min']) 
t0=time.time()
v2t=torch.as_tensor(v2).float(); n2t=torch.as_tensor(n2).float()
for it in range(420):
    mk=mask if it<200 else maskf
    V,s=m(I0,P0*mk,E); V=V[0]; N=vn(V)
    if it%4==0:
        w=.0 if it<60 else 6.
        # model -> target with compatible normals: search in position + w*normal space
        tr=cKDTree(np.concatenate([v2,n2*w],1)) if it in(0,60) else tr
        q1=np.concatenate([V.detach().numpy(),N.detach().numpy()*w],1); _,i1=tr.query(q1,workers=4); i1=torch.as_tensor(i1)
        tm=cKDTree(q1); sub=np.random.RandomState(it).choice(len(v2),12000,False); _,i2=tm.query(np.concatenate([v2,n2*w],1)[sub],workers=4); i2=torch.as_tensor(i2); subt=torch.as_tensor(sub)
    d1=((V-v2t[i1])*n2t[i1]).sum(1); p1=(V-v2t[i1]).norm(dim=1); d2=(V[i2]-v2t[subt]); 
    gm=lambda x,s:(x**2/(x**2+s**2)).mean()*s**2
    sg=8. if it<120 else 3.
    loss=gm(d1,sg)+.15*gm(p1,sg)+gm(d2.norm(dim=1),sg)*.5+.004*(I0**2).mean()*45/10+ .02*((P0*mk)[0,68:]**2).sum()+.004*((P0*mk)[0,6:68]**2).sum()
    opt.zero_grad(); loss.backward(); opt.step()
    if it%70==0 or it==419: print(it,round(loss.item(),4),'pt-plane rms',round(d1.pow(2).mean().sqrt().item(),2),'cm; pt',round(p1.mean().item(),2),round(time.time()-t0),'s',flush=True)
np.savez('fit1.npz',P=(P0*maskf).detach().numpy(),I=I0.detach().numpy(),V=V.detach().numpy(),F=F.numpy(),tv=v2,tf=T2)
print('I',I0.detach().numpy()[0].round(2)[:20]); PP=(P0*maskf).detach().numpy()[0]; print({names[i]:round(float(PP[i]),2) for i in range(204) if abs(PP[i])>.08 and i not in fingers})
