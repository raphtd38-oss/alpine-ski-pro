"""Face and neck of the racer: the part that shows under the goggles, and the neck warmer pulled up to the jaw."""
import sys; sys.path.insert(0,'.'); import numpy as np
from meshcut import clip; from folds import vn,dense; from rigdef import *
h=np.load('head.npz'); V,F=h['V'].astype(float),h['F']; 
keep=np.minimum.reduce([170-V[:,1],V[:,1]-(145.0-.30*(V[:,2]-.7)),30-0*V[:,0]]); near=(np.abs(V[:,0])<14); F=F[near[F].all(1)]
Fc,(X,)=clip(F,keep,[V]); from scipy.sparse import coo_matrix; from scipy.sparse.csgraph import connected_components
n=len(X); e=np.vstack([Fc[:,[0,1]],Fc[:,[1,2]]]); nc,c=connected_components(coo_matrix((np.ones(len(e)),(e[:,0],e[:,1])),shape=(n,n)),directed=False); big=np.bincount(c).argmax(); print('pieces',np.bincount(c)[:12]); Fc=Fc[c[Fc[:,0]]==big]; u,i=np.unique(Fc,return_inverse=True); X,Fc=X[u],i.reshape(-1,3)
# neck warmer: up to the jaw in front, under the helmet behind
def cloth(p): top=151.6+.44*np.clip(8.5-p[:,2],0,17)+0*p[:,0]; return top-p[:,1]
N=vn(X,Fc); a=np.clip(cloth(X)/.5+.5,0,1); b=np.clip((X[:,1]-(150.9-.30*(X[:,2]-.7)))/1.4+.75,0,1); X=X+N*(a*(-.45+.87*b))[:,None]   # tucked into the collar
Vd,Fd=dense(X,Fc,2); lab=(cloth(Vd)>0).astype(np.uint8); np.savez('face.npz',V=X,F=Fc,Vd=Vd,Fd=Fd,labd=lab); print('face',len(X),len(Fc),len(Vd))
