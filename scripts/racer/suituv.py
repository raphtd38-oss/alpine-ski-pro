"""Cut the suit at its ends, keep the seams of the body model as seams of the texture, and lay the five pieces out at one scale (cm)."""
import sys; sys.path.insert(0,'.'); import numpy as np
from meshcut import clip; from scipy.sparse import coo_matrix; from scipy.sparse.csgraph import connected_components
A='mhr/assets'; l=np.load(A+'/lod1.npz'); F0,T0,uv0=l['faces'],l['texcoord_faces'],l['texcoords'].astype(float); k=np.load('suit_fit.npz'); X,W,keep,F=k['X'],k['W'],k['keep'],k['F']
key={tuple(f):t for f,t in zip(map(tuple,F0),T0)}; T=np.array([key[tuple(f)] for f in F])
pair=F.astype(np.int64)*len(uv0)+T; u,Fw=np.unique(pair,return_inverse=True); Fw=Fw.reshape(-1,3); v_,t_=u//len(uv0),u%len(uv0)
Fc,(Xc,Wc,UV)=clip(Fw,keep[v_],[X[v_],W[v_],uv0[t_]])
Wc=np.maximum(Wc,0); 
# four strongest weights again after the cut
o=np.argsort(-Wc,1)[:,4:]; np.put_along_axis(Wc,o,0,1); Wc/=Wc.sum(1,keepdims=True)
n=len(Xc); e=np.vstack([Fc[:,[0,1]],Fc[:,[1,2]]]); nc,isl=connected_components(coo_matrix((np.ones(len(e)),(e[:,0],e[:,1])),shape=(n,n)),directed=False)
size=np.bincount(isl[Fc[:,0]],minlength=nc); print('islands',size.tolist())
names={}
for i in range(nc):
    c=Xc[isl==i].mean(0); names[i]=('cuffL' if size[i]<400 and c[0]>0 else 'cuffR' if size[i]<400 else 'torso' if abs(c[0])<3 else ('leg' if c[1]<95 and abs(c[0])<24 else 'arm')+('L' if c[0]>0 else 'R')); print(i,names[i],size[i],np.round(c,1))
# physical size of each piece
P=np.zeros_like(UV); rect={}
for i in range(nc):
    f=Fc[isl[Fc[:,0]]==i]; du=UV[f[:,1:]]-UV[f[:,:1]]; dp=Xc[f[:,1:]]-Xc[f[:,:1]]; det=du[:,0,0]*du[:,1,1]-du[:,0,1]*du[:,1,0]; ok=np.abs(det)>1e-10; du,dp,det=du[ok],dp[ok],det[ok]
    inv=np.stack([np.stack([du[:,1,1],-du[:,0,1]],1),np.stack([-du[:,1,0],du[:,0,0]],1)],1)/det[:,None,None]; J=np.einsum('nij,njk->nik',inv,dp); area=np.linalg.norm(np.cross(dp[:,0],dp[:,1]),axis=1)
    s=[np.average(np.linalg.norm(J[:,q],axis=1),weights=area) for q in (0,1)]; m=isl==i; q=(UV[m]-UV[m].min(0))*s; P[m]=q; rect[names[i]]=q.max(0); print(names[i],'size cm',np.round(q.max(0),1),'flip',np.sign(np.median(det)))
g=1.6; t,l_,a=rect['torso'],rect['legL'],rect['armL']; y=t[1]+g; x=t[0]+g
at=dict(torso=(0,0),legL=(x,0),legR=(x,l_[1]+g),armL=(0,y),armR=(a[0]+g,y),cuffL=(0,y+a[1]+g),cuffR=(rect['cuffL'][0]+g,y+a[1]+g)); wid=max(at[n][0]+rect[n][0] for n in at); hei=max(at[n][1]+rect[n][1] for n in at); side=max(wid,hei)+2*g; print('sheet cm',round(wid,1),round(hei,1),'->',round(side,1))
for i in range(nc): P[isl==i]+=np.array(at[names[i]])+g
uv=P/side
r=np.round(Xc,4); uq,first,weld=np.unique(r,axis=0,return_index=True,return_inverse=True); weld=weld.reshape(-1); print('wedges',n,'welded',len(first),'faces',len(Fc))
Fields=clip(Fw,keep[v_],[k['fields'][v_]])[1][0]
np.savez('suit_uv.npz',X=Xc,W=Wc,F=Fc,uv=uv,isl=isl,names=np.array([names[i] for i in range(nc)]),weld=weld,first=first,side=side,B=k['B'],fields=Fields)
