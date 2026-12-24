"""Racing suit: a taut skin over the body in every sampled posture, over the boot cuff at the bottom, then the weights that follow it."""
import sys,time; sys.path.insert(0,'.'); import numpy as np
from rigdef import *; from scipy.sparse import coo_matrix,diags; from scipy import ndimage as nd; from scipy.optimize import nnls
t0=time.time(); d=np.load('samples.npz'); V=d['V'].astype(float); S=d['S'].astype(float); F=d['F']; names,R,P=bones(S); n=len(V); rest=V[0]
l=np.load(A+'/lod1.npz'); wi,ww=l['skin_indices'],l['skin_weights']
part=lambda keys: (ww*np.array([any(k in n_ for k in keys) for n_ in J])[wi]).sum(1)
hand=part(('wrist','pinky','ring','middle','index','thumb')); head=part(('head','jaw','eye','teeth','tongue')); foot=part(('_foot','talo','subtal','transv','ball'))
# --- where the suit ends (cm, positive = kept): collar, sleeves under the glove cuffs, legs over the boot cuffs
ne=P['neck'][0]; collar=(ne[1]+7.4-.30*(rest[:,2]-ne[2]))-rest[:,1]
fields=[collar]
def shin_frame(p,s):
    """turn and origin that bring the boot frame (cm, left boot) onto the shin of side s in posture p"""
    a,k=P['foot'+s][p],P['shin'+s][p]; up=(k-a)/np.linalg.norm(k-a); side=R['shin'+s][p].apply([1.,0,0]); side-=(side@up)*up; side/=np.linalg.norm(side); fw=np.cross(side,up); c,si=np.cos(np.radians(15)),np.sin(np.radians(15))
    # boot axes: the cuff leans 15 degrees forward along the shin
    y=up*c-fw*si; z=up*si+fw*c; return np.stack([side,y,z],1),a
PIV=np.array([0,11.9,-4.8]); c=np.load('cuff_sdf.npz'); C=c['d']; clo,ch=c['lo'],float(c['h'])
def cuff(p,s,q):
    M,o=shin_frame(p,s); b=(q-o)@M; b[:,0]*=1 if s=='L' else -1; b+=PIV; return b,M
for s,sg in (('L',1),('R',-1)):
    W_,E=P['hand'+s][0],P['fore'+s][0]; f=(E-W_)/np.linalg.norm(E-W_); t=(rest-W_)@f; own=(sg*rest[:,0]>24)&(part(('lowarm','wrist','pinky','ring','middle','index','thumb'))>.4); fields.append(np.where(own,t-3.0,50.))
    b,_=cuff(0,s,rest); la=np.radians(15); h=(b[:,1]-4.4-8.6)*np.cos(la)+(b[:,2]+4.9)*np.sin(la); own=(sg*rest[:,0]>2)&(part(('lowleg','_foot','talo','subtal','transv','ball'))>.4); fields.append(np.where(own,h-6.0,50.))
keep=np.minimum.reduce(fields)                         # signed distance to the nearest end
near=keep>-9; Fk=F[near[F].all(1)&(hand[F].max(1)<.995)&(head[F].max(1)<.98)]; used=np.unique(Fk); print('vertices',len(used),'faces',len(Fk))
# --- taut skin
e=np.vstack([Fk[:,[0,1]],Fk[:,[1,2]],Fk[:,[2,0]]]); e=np.unique(np.sort(e,1),axis=0); w=1/np.maximum(np.linalg.norm(rest[e[:,0]]-rest[e[:,1]],axis=1),.2); m=len(rest)
L=coo_matrix((np.r_[w,w],(np.r_[e[:,0],e[:,1]],np.r_[e[:,1],e[:,0]])),shape=(m,m)).tocsr(); L=diags(1/np.maximum(np.asarray(L.sum(1)).ravel(),1e-9))@L
bord=np.zeros(m,bool); from collections import Counter
cnt=Counter(map(tuple,np.sort(np.vstack([Fk[:,[0,1]],Fk[:,[1,2]],Fk[:,[2,0]]]),1).tolist())); 
for (a_,b_),k in cnt.items():
    if k==1: bord[a_]=bord[b_]=True
def vn(v,f):
    N=np.zeros_like(v); c_=np.cross(v[f[:,1]]-v[f[:,0]],v[f[:,2]]-v[f[:,0]]); [np.add.at(N,f[:,k],c_) for k in range(3)]; return N/np.maximum(np.linalg.norm(N,axis=1),1e-9)[:,None]
low={s:(part(('lowleg','_foot','talo'))>.3)&((1 if s=='L' else -1)*rest[:,0]>2) for s in 'LR'}
# outside of the cuff, buckles and liner included: radius by height along the shin and by angle, bridged like a stretched cloth
sa=np.arange(2,36,.25); th=np.radians(np.arange(0,360,3)); ra=np.arange(2.,11.5,.08); co,si=np.cos(np.radians(15)),np.sin(np.radians(15)); AX=np.array([0,co,si]); FW=np.array([0,-si,co]); OR=np.array([0,8.6+4.4,-4.9])
g_=OR+sa[:,None,None,None]*AX+ra[None,None,:,None]*(np.sin(th)[None,:,None,None]*np.array([1.,0,0])+np.cos(th)[None,:,None,None]*FW)
v_=nd.map_coordinates(C,((g_.reshape(-1,3)-clo)/ch).T,order=1,mode='constant',cval=5.).reshape(g_.shape[:3])<0; RC=np.where(v_.any(2),ra[(v_*np.arange(len(ra))).max(2)],0.)
env=np.max([np.vstack([np.full((max(0,k),len(th)),-9.),RC[max(0,-k):len(sa)-max(0,k)],np.full((max(0,-k),len(th)),-9.)])-(.42 if k>0 else .2)*abs(k)*.25 for k in range(-60,61)],0); env=nd.gaussian_filter1d(nd.gaussian_filter1d(env,1.2,axis=1,mode='wrap'),1.2,axis=0)
def shell(b):
    q=b-OR; t=q@AX; x_,f_=q[:,0],q@FW; r=np.hypot(x_,f_); a_=np.arctan2(x_,f_)%(2*np.pi); return t,r,nd.map_coordinates(np.hstack([env,env[:,:1]]),(np.clip((t-2)/.25,0,len(sa)-1),a_/np.radians(3)),order=1),x_,f_
def taut(p,v,K=30,gap=.22):
    N=vn(v,Fk); x=v+gap*N; mv=~bord
    for k in range(K):
        y=.45*x+.55*(L@x); x[mv]=y[mv]; q=((x-v)*N).sum(1); x+=np.maximum(gap-q,0)[:,None]*N; x-=np.maximum(q-3.2,0)[:,None]*N*(~(low['L']|low['R']))[:,None]
        for s in 'LR':
            i=np.where(low[s])[0]; b,M=cuff(p,s,x[i]); t,r,e_,bx,bf=shell(b); f=np.maximum((e_+.28)/np.maximum(r,1e-6),1); f=np.where(t<34,f,1); d_=np.outer((f-1)*bx,[1.,0,0])+np.outer((f-1)*bf,FW); d_[:,0]*=1 if s=='L' else -1; x[i]+=d_@M.T
    return x
T=np.stack([taut(p,V[p]) for p in range(n)]); print('taut',round(time.time()-t0,1),flush=True)
np.savez('suit_t.npz',T0=T[0],Fk=Fk,keep=keep,used=used)
# --- weights, as in skin.py
B=[b for b in names if not b.startswith('foot')]; BI={b:i for i,b in enumerate(B)}; M=np.stack([R[b].as_matrix() for b in B],1); Tn=np.stack([P[b] for b in B],1); O=Tn-np.einsum('nbij,bj->nbi',M,Tn[0])
import importlib.util,re
src=open('skin.py').read(); exec(src[src.index('def grp'):src.index('BI={b')].replace('near={','near_={'))
cand=[]
for v in range(m):
    q_=set()
    for j,w_ in zip(wi[v],ww[v]):
        if w_<.02: continue
        g_,s=G[j]
        for q in near_[g_]: q_.add(q[1:] if q[0]=='=' else q if q[-1] in 'LR' else q+(s or 'L'))
    cand.append(sorted(BI[q] for q in q_ if q in BI))
X=T[0].copy(); W=np.zeros((m,len(B)))
def solve(v,x,ids):
    Q=np.einsum('nbij,j->nbi',M[:,ids],x)+O[:,ids]; Am=Q.transpose(0,2,1).reshape(-1,len(ids)); lam=3e3
    return nnls(np.vstack([Am,np.full((1,len(ids)),lam),np.eye(len(ids))*.6]),np.r_[T[:,v].reshape(-1),lam,np.zeros(len(ids))])[0]
for it in range(3):
    for v in used:
        ids=cand[v]; w_=solve(v,X[v],ids)
        if (w_>1e-3).sum()>4: ids=[ids[k] for k in np.argsort(-w_)[:4]]; w_=solve(v,X[v],ids)
        w_/=w_.sum(); W[v]=0; W[v,ids]=w_
        Am=np.einsum('k,nkij->nij',w_,M[:,ids]).reshape(-1,3); b=(T[:,v]-np.einsum('k,nki->ni',w_,O[:,ids])).reshape(-1); X[v]=np.linalg.solve(Am.T@Am+np.eye(3)*20,Am.T@b+20*T[0,v])
    Y=np.einsum('vb,nbij,vj->nvi',W[used],M,X[used],optimize=True)+np.einsum('vb,nbi->nvi',W[used],O,optimize=True); er=np.linalg.norm(Y-T[:,used],axis=2); print(it,round(time.time()-t0),'s error cm mean',round(er.mean(),3),'p95',round(np.percentile(er,95),2),'max',round(er.max(),1),flush=True)
np.savez('suit_fit.npz',X=X,W=W,B=np.array(B),F=Fk,keep=keep,used=used,fields=np.stack(fields,1),J0=np.stack([P[b][0] for b in names]),names=np.array(names),PIV=PIV)
