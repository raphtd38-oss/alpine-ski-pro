"""gestures.py [name]… : the loops of each performer, written to out/<name>.moves.pkl: for each image and bone its turn from the posture the person is modelled in, and the place of its joint."""
import sys,time,pickle; import numpy as np; from scipy.spatial.transform import Rotation as Ro
from pose import *; from wear import joint; import gear,moves,cast,props as pr
BONES=['Pelvis','Spine','Spine1','Spine2','Neck','Head']+[s+' '+n for s in 'LR' for n in ('Clavicle','UpperArm','Forearm','Hand','Thigh','Calf','Foot','Toe0')]
def stance(d):
    """the posture a performer is dressed in, without its clothes: body, turns, places, middle of the feet, soles"""
    b=Body(d['body']); Q,P=moves.dressing(b,d)
    M=Q@np.transpose(b.R[:,:3,:3],(0,2,1)); O=P-np.einsum('bij,bj->bi',M,b.R[:,:3,3]); k=joint(b,'Head')[1]/1.587; soles={}
    for s in 'LR': V,_,_=gear.boot(b,s); w=np.clip((V[:,1]/k-.10)/.10,0,1)*.85; f,c=b.ix[f'Bip01 {s} Foot'],b.ix[f'Bip01 {s} Calf']; X=(V@M[f].T+O[f])*(1-w)[:,None]+(V@M[c].T+O[c])*w[:,None]; soles[s]=(X,V[:,1]<.02)
    return b,Q,P,np.array([P[0,0],min(x[:,1].min() for x,_ in soles.values()),P[0,2]]),soles
def loops(d,b,Q,P,base,soles):
    ids=[b.ix['Bip01 '+n] for n in BONES]; Q0,P0=Q[ids],P[ids]-base; out={}
    for name,m in (d.get('moves') or dict(calm=d['calm'],cheer=d['cheer'])).items():
        clip,a,e,lo,hi=m[:5]; Qs,Ps=moves.play(b,clip); e=e or len(Qs)-1
        if name=='walk': q,x,go=moves.loop(b,Qs,Ps,0,len(Qs)-1,m=0,walk=True); d_=(Ps[-1]-Ps[0])[b.ix['Bip01 Pelvis']]; R=Ro.from_euler('y',-np.arctan2(d_[0],d_[2])).as_matrix(); q=R@q; x=x@R.T; x=x-x[:,b.ix['Bip01 Pelvis']].mean(0)*[1,0,1]; gap=0
        else:
            gap,i,j=moves.find(b,Ps,a,e,lo,hi); q,x,go=moves.loop(b,Qs,Ps,i,j)
            if len(m)>5: q,x=moves.turned(b,q,x,m[5])
            q,x,_,_=moves.face(b,q,x); q,x=moves.held(b,q,x)
            if len(m)>6:
                hips=x[:,b.ix['Bip01 Pelvis']].mean(0); low=np.array([hips[0],min(x[:,b.ix[f'Bip01 {s} Toe0'],1].min() for s in 'LR'),hips[2]])
                for t in range(len(q)):
                    for s,(at,fw,n) in m[6].items(): q[t],x[t]=moves.reach(b,q[t],x[t],s,low+at,np.array(fw,float),np.array(n,float))
        q,x,sec=moves.sampled(q,x); q,x=q[:,ids],x[:,ids]; D=q@np.transpose(Q0,(0,2,1)); low=[]
        for s,(V,k) in soles.items(): f=BONES.index(s+' Foot'); v=V[k]-base-P0[f]; low.append((np.einsum('fij,vj->fvi',D[:,f],v)+x[:,f][:,None])[...,1].min(1))
        x[...,1]-=np.percentile(np.minimum(*low),12 if name!='walk' else 30); out[name]=dict(q=Ro.from_matrix(D.reshape(-1,3,3)).as_quat().reshape(len(D),-1,4).astype(np.float32),x=x.astype(np.float32),sec=sec,go=go); print('  ',name,clip,'rows',len(D),'seconds',round(sec,2),'gap cm',round(gap**.5*100,1),'go',round(go,2),flush=True)
    return dict(rest=P0.astype(np.float32),moves=out)
if __name__=='__main__':
    for n in sys.argv[1:] or list(cast.CROWD)+list(cast.STAFF): t=time.time(); print(n); r=loops((d:=(cast.STAFF if n in cast.STAFF else cast.CROWD)[n]),*stance(d)); pickle.dump(r,open(f'out/{n}.moves.pkl','wb')); print('  ',round(time.time()-t,1),'s',flush=True)
