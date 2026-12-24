"""skin.py : weights of the body on the 39 bones of the game, fitted to the sampled postures. Writes skin.npz."""
import sys; sys.path.insert(0,'.'); import numpy as np, time
from rigdef import *; from scipy.optimize import nnls
d=np.load('samples.npz'); V=d['V'].astype(float); S=d['S'].astype(float); F=d['F']; n=len(V)
names,R,P=bones(S); B=[b for b in names if not b.startswith('foot')]
M=np.stack([R[b].as_matrix() for b in B],1); T=np.stack([P[b] for b in B],1)          # n,b,3,3 / n,b,3
O=T-np.einsum('nbij,bj->nbi',M,T[0])                                                     # x -> M x + O
l=np.load(A+'/lod1.npz'); wi,ww=l['skin_indices'],l['skin_weights']
# region of each vertex: which bones may carry it
def grp(j):
    n_=J[j]; s={'l':'L','r':'R'}.get(n_[0]) if n_[1]=='_' else None
    if any(k in n_ for k in('wrist','pinky','ring','middle','index','thumb')) : return ('hand',s)
    if 'lowarm' in n_: return('fore',s)
    if 'uparm' in n_: return('arm',s)
    if 'clavicle' in n_: return('clavicle',s)
    if 'upleg' in n_: return('thigh',s)
    if 'lowleg' in n_: return('shin',s)
    if any(k in n_ for k in('foot','talo','subtal','transv','ball')): return('foot',s)
    if 'neck' in n_: return('neck',None)
    if any(k in n_ for k in('head','jaw','eye','teeth','tongue')): return('head',None)
    if 'spine' in n_: return('spine'+n_[-1],None)
    return('pelvis',None)
G=[grp(j) for j in range(len(J))]
near={'hand':['hand','fore1'],'fore':['fore','fore1','elbow','arm'],'arm':['arm','arm0','shoulder','clavicle','elbow','fore','=chest'],'clavicle':['clavicle','shoulder','arm0','=chest','=spine3','=neck'],
 'thigh':['thigh','thigh0','hip','knee','shin','=pelvis','=spine1'],'shin':['shin','knee','thigh'],'foot':['shin'],'neck':['=neck','=chest','=head'],'head':['=head','=neck'],
 'spine0':['=pelvis','=spine1','=spine2'],'spine1':['=spine1','=spine2','=pelvis'],'spine2':['=spine2','=spine3','=spine1','=chest'],'spine3':['=chest','=spine3','=neck'],'pelvis':['=pelvis','=spine1','hipL','hipR','thigh0L','thigh0R']}
BI={b:i for i,b in enumerate(B)}
main=np.zeros((len(wi),0)); keep=np.zeros(len(wi),bool); cand=[]
for v in range(len(wi)):
    c=set()
    for j,w in zip(wi[v],ww[v]):
        if w<.02: continue
        g,s=G[j]
        for q in near[g]: c.add(q[1:] if q[0]=='=' else q if q[-1] in 'LR' else q+(s or 'L'))
    cand.append(sorted(BI[q] for q in c if q in BI))
reg=np.array([ww[v]@np.array([G[j][0] in('hand','foot','head') for j in wi[v]]) for v in range(len(wi))]); todo=np.where(reg<.98)[0]
X=V[0].copy(); W=np.zeros((len(wi),len(B))); t0=time.time()
def solve(v,x,ids):
    Q=np.einsum('nbij,j->nbi',M[:,ids],x)+O[:,ids]           # n,k,3
    Am=Q.transpose(0,2,1).reshape(-1,len(ids)); b=V[:,v].reshape(-1); lam=3e3
    w,_=nnls(np.vstack([Am,np.full((1,len(ids)),lam),np.eye(len(ids))*.6]),np.r_[b,lam,np.zeros(len(ids))]); return w
for it in range(3):
    for v in todo:
        ids=cand[v]; w=solve(v,X[v],ids)
        if (w>1e-3).sum()>4: ids=[ids[k] for k in np.argsort(-w)[:4]]; w=solve(v,X[v],ids)
        w/=w.sum(); W[v]=0; W[v,ids]=w
        Am=np.einsum('k,nkij->nij',w,M[:,ids]).reshape(-1,3); b=(V[:,v]-np.einsum('k,nki->ni',w,O[:,ids])).reshape(-1)
        X[v]=np.linalg.solve(Am.T@Am+np.eye(3)*20,Am.T@b+20*V[0,v])
    Y=np.einsum('vb,nbij,vj->nvi',W[todo],M,X[todo],optimize=True)+np.einsum('vb,nbi->nvi',W[todo],O,optimize=True); e=np.linalg.norm(Y-V[:,todo],axis=2)
    print(it,round(time.time()-t0),'s  error cm mean',round(e.mean(),3),'p95',round(np.percentile(e,95),2),'max',round(e.max(),1),' rest moved',round(np.linalg.norm(X[todo]-V[0,todo],axis=1).max(),2),flush=True)
# the weights of the body model on the plain joints, for comparison
W0=np.zeros_like(W)
np.savez('skin.npz',X=X,W=W,B=np.array(B),todo=todo,err=e.mean(0),worst=e.max(0),J0=np.stack([P[b][0] for b in names]),names=np.array(names))
r=[(b,round(float(e.mean(0)[W[todo].argmax(1)==i].mean()),2),round(float(e.max(0)[W[todo].argmax(1)==i].max()),1)) for i,b in enumerate(B) if (W[todo].argmax(1)==i).any() and not b.endswith('R')]; print(r)
