"""chk.py : check of the faces of the suit that turn over in the key postures, and what they are bound to."""
import sys; sys.path.insert(0,'.'); from assemble import *
P_=parts(); s=P_['suit']; S=np.load('keyposes.npz')['S'].astype(float)
for p in (1,2,3):
    RR,PP=pose(S,p); v=bend(s,RR,PP); F=s['F']; n0=unit(np.cross(s['V'][F[:,1]]-s['V'][F[:,0]],s['V'][F[:,2]]-s['V'][F[:,0]])); n1=unit(np.cross(v[F[:,1]]-v[F[:,0]],v[F[:,2]]-v[F[:,0]])); w=s['W'][F].mean(1); M=np.stack([RR[b] for b in BONES]); e=unit(np.einsum('fb,bij,fj->fi',w,M,n0)); c=(e*n1).sum(1); b=np.where(c<0)[0]; print(p,'flipped',len(b)); 
    for f in b[:12]: print('  at',s['V'][F[f]].mean(0).round(1),{BONES[k]:round(float(w[f,k]),2) for k in np.argsort(-w[f])[:5]})
