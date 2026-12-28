"""Every piece of the racer in the standing place, bound to the skeleton: used by the GLB writer and by the pictures."""
import sys; sys.path.insert(0,'.'); import numpy as np
from scipy.spatial import cKDTree; from rigdef import *; from folds import vn; from meshcut import clip; from suitmap import frame
fit=np.load('suit_fit.npz'); NAMES=[str(n) for n in fit['names']]; J0={n:v.astype(float) for n,v in zip(NAMES,fit['J0'])}; SKIN=[str(b) for b in fit['B']]; PIV=fit['PIV'].astype(float)
unit=lambda q: q/np.maximum(np.linalg.norm(q,axis=-1,keepdims=True),1e-9)
def bootframe(s):
    a,k=J0['foot'+s],J0['shin'+s]; up=unit(k-a); side=np.array([1.,0,0]); side=unit(side-(side@up)*up); fw=np.cross(side,up); c,si=np.cos(np.radians(15)),np.sin(np.radians(15)); return np.stack([side,up*c-fw*si,up*si+fw*c],1),a
pf=np.load('polefix.npz'); FLIP=np.diag([-1.,1,1])
FR={}   # frames of the gear on the standing body: axes, origin (cm)
for s in 'LR':
    M,o=bootframe(s); FR['mount'+s]=(M,o-M@PIV); FR['cuff'+s]=(M,o); R=pf['R'] if s=='L' else FLIP@pf['R']@FLIP; c=pf['c'] if s=='L' else pf['c']*[-1,1,1]; FR['pole'+s]=(R,c)
for b in SKIN: FR[b]=(np.eye(3),J0[b])
MOVING=['ski','heel','brake','pedal']   # what stays on the ski when its binding opens, and the pieces that then move
for s in 'LR':
    for b in MOVING: FR[b+s]=FR['mount'+s]
BONES=SKIN+['mountL','mountR','cuffL','cuffR','poleL','poleR']+[b+s for b in MOVING for s in 'LR']; BI={b:i for i,b in enumerate(BONES)}
def piece(V,F,uv,N,T,W,uv2=None): return dict(V=V,F=F,uv=uv,N=N,T=T,W=W,uv2=uv2)
def one(n,b,k=1.): w=np.zeros((n,len(BONES))); w[:,BI[b]]=k; return w
def join(ps):
    o=0; F=[]
    for p in ps: F.append(p['F']+o); o+=len(p['V'])
    return piece(*[np.concatenate([p[k] for p in ps]) if k!='F' else np.vstack(F) for k in ('V','F','uv','N','T','W')])
G=np.load('gear_low.npz'); gl=np.load('glove_hi.npz'); bi=np.load('binding_low.npz'); CARRIED=bi['piece'][cKDTree(bi['V']).query(G['binding_V'])[1]]
def gear(n,s=None):
    V,F,uv,N,T=[G[n+'_'+k].astype(float) if k!='F' else G[n+'_F'] for k in ('V','F','uv','N','T')]
    if s=='R': V,N,T,F=V*[-1,1,1],N*[-1,1,1],T*[-1,1,1,-1],F[:,::-1]
    return V,F,uv,N,T
def place(q,fr): M,o=fr; V,F,uv,N,T=q; return V@M.T+o,F,uv,N@M.T,np.c_[T[:,:3]@M.T,T[:,3]]
def ramp(x,a,b): t=np.clip((x-a)/(b-a),0,1); return t*t*(3-2*t)
def cuffed(X,W):
    """The knee may point a little beside the boot: what lies on the cuff is one with it, and the turn is spread over the calf."""
    W=W.copy()
    for s in 'LR':
        a,k=J0['foot'+s],J0['shin'+s]; h=(X-a)@unit(k-a); w=(1-ramp(h,19.,35.))*W[:,BI['shin'+s]]; W[:,BI['cuff'+s]]+=w; W[:,BI['shin'+s]]-=w
        r=(1-ramp(h,9.,19.))*(w>.3); W*=(1-r)[:,None]; W[:,BI['cuff'+s]]+=r
    return W
_M=[]
def few(X,W,n=4,most=9):
    """weights of at most n bones that carry the points X as the weights W do, over some forty postures (least squares)"""
    from itertools import combinations
    if not _M:
        S=np.concatenate([np.load('keyposes.npz')['S'],np.load('samples.npz')['S'][1::7]]).astype(float); ps=[pose(S,p) for p in range(len(S))]
        for p,(RR,PP) in enumerate(ps):
            for s in 'LR': u=unit(PP['shin'+s]-PP['cuff'+s]); K=np.cross(np.eye(3),u); t=np.radians((0,16,-16,28,-28)[p%5]); RR['cuff'+s]=(np.eye(3)+np.sin(t)*K+(1-np.cos(t))*K@K)@RR['cuff'+s]
        _M.extend([np.stack([[RR[b] for b in BONES] for RR,_ in ps]),np.stack([[PP[b]-RR[b]@FR[b][1] for b in BONES] for RR,PP in ps])])
    M,O=_M; W=W/W.sum(1,keepdims=True); r=np.flatnonzero((W>1e-5).sum(1)>n); out=W.copy(); m=min(most,int((W>1e-5).sum(1).max()))
    for at in np.array_split(r,max(1,len(r)//1500)):
        if not len(at): continue
        o=np.argsort(-W[at],1)[:,:m]; w=np.take_along_axis(W[at],o,1); D=np.einsum('krmij,rj->krmi',M[:,o],X[at])+O[:,o]; full=np.einsum('rb,kbij,rj->kri',W[at],M,X[at],optimize=True)+np.einsum('rb,kbi->kri',W[at],O); D=D-full[:,:,None]; G=np.einsum('krai,krbi->rab',D,D)/len(M)+1e-4*np.eye(m); G[:,np.arange(m),np.arange(m)]+=np.where(w>1e-5,0,1e6)
        best=np.full(len(at),np.inf); keep=np.zeros((len(at),n),int); val=np.zeros((len(at),n))
        for c in combinations(range(m),n):
            g=G[:,c][:,:,c]; q=np.linalg.solve(g,np.ones((len(at),n,1)))[...,0]; q=np.maximum(q/q.sum(1,keepdims=True),0); q/=q.sum(1,keepdims=True); e=np.einsum('ra,rab,rb->r',q,g,q); b=e<best; best[b]=e[b]; keep[b]=c; val[b]=q[b]
        new=np.zeros_like(W[at]); np.put_along_axis(new,np.take_along_axis(o,keep,1),val,1); out[at]=new; few.error=np.sqrt(best)
    return out
def parts():
    out={}
    def guard(s):
        """shin guard: a shell that lies along the front of the shin as the cloth does, straps that follow the cloth under them"""
        q_=gear('shin',s); h=np.load('shin_hi.npz'); lab=h['lab'][cKDTree(h['V']).query(gear('shin')[0])[1]]; k,a=J0['shin'+s],J0['foot'+s]; u=unit(a-k); f=np.array([0,0,1.]); f=unit(f-(f@u)*u); o=np.cross(f,u)
        d=X-k; t=d@u; front=(d@f>0)&(np.abs(d@o)<2.6)&(np.abs(d@f)<14)&(t>1)&(t<34); g=np.exp(-.5*(((q_[0]-k)@u)[:,None]-t[front])**2/1.6**2)+1e-12; w=g/g.sum(1,keepdims=True)@Wb[front]; b=lab>=2; w[b]=Wb[cKDTree(X).query(q_[0][b])[1]]; return piece(*q_,few(q_[0],w))
    q=np.load('suit_uv.npz'); weld,first=q['weld'],q['first']; X,W,F=q['X'],q['W'],q['F']; Nw=vn(X[first],weld[F])[weld]; T,B=frame(X,q['uv'],F); T=unit(T-(T*Nw).sum(1,keepdims=True)*Nw); w=np.sign((np.cross(Nw,T)*-B).sum(1)); w[w==0]=1; Wb=cuffed(X,np.hstack([W,np.zeros((len(W),len(BONES)-W.shape[1]))])); out['suit']=piece(X,F,q['uv'],Nw,np.c_[T,w],Wb)
    # bib: over the suit, from the hips to the shoulders
    x,y,z=X.T; ax=np.abs(x); ne=J0['neck']; smax=lambda a,b,k: np.maximum(a,b)+np.maximum(k-np.abs(a-b),0)**2/(4*k); hole=np.minimum(smax(14.3+.021*np.maximum(141-y,0)**1.5-ax,126.5-y,4.),21.-ax); collar=(ne[1]+7.4-.30*(z-ne[2]))-y-3.6-1.2*np.clip(z/8,0,1); keep=np.minimum.reduce([y-(97.5+.012*x*x),hole,collar])
    zs=-1.2; UV2=np.zeros((len(X),2)); Fb,(Xb,Wx,ub,Nb,Tb)=clip(F,keep,[X,Wb,q['uv'],Nw,np.c_[T,w]]); Wx=few(Xb,Wx); L=[]
    for front in (1,-1):
        f,(xx,ww,uu,nn,tt)=clip(Fb,(Xb[:,2]-zs)*front,[Xb,Wx,ub,Nb,Tb]); a=np.arctan2(xx[:,0],np.abs(xx[:,2]-zs)*1.25+2.); u=(.25-front*0+a/np.pi*.5*1.0*(-1 if front>0 else 1)*-1) ; u=.25+a/np.pi*.5*(1 if front>0 else -1); u=u+(0 if front>0 else .5); v=(150.-xx[:,1])/53.; ww=few(xx,ww); p=piece(xx+unit(nn)*.30,f,uu,unit(nn),np.c_[unit(tt[:,:3]),np.sign(tt[:,3])],ww); p['uv2']=np.c_[u,v]; L.append(p)
    b=join(L); b['uv']=np.concatenate([p['uv2'] for p in L]); T,B=frame(b['V'],b['uv'],b['F']); T=unit(T-(T*b['N']).sum(1,keepdims=True)*b['N']); w=np.sign((np.cross(b['N'],T)*-B).sum(1)); w[w==0]=1; b['T']=np.c_[T,w]; out['bib']=b
    p=out['suit']; f=p['F'][~(keep[p['F']]>.9).all(1)]; u,i=np.unique(f,return_inverse=True); out['suit']=piece(*[p[k][u] if k!='F' else i.reshape(-1,3) for k in ('V','F','uv','N','T','W')])
    # rigid and half-rigid gear
    ps=[]
    he=gear('helmet'); ps.append(piece(*he,one(len(he[0]),'head')))
    f=gear('face'); y,z=f[0][:,1],f[0][:,2]; t=ramp(y+.30*np.clip(8.5-z,0,17)*-1+0*z,144.5,151.); nk=ramp(y,140.,146.); w=one(len(y),'head'); w[:,BI['head']]=t; w[:,BI['neck']]=(1-t)*nk; w[:,BI['chest']]=(1-t)*(1-nk); ps.append(piece(*f,w))
    for s in 'LR':
        q_=gear('glove',s); sg=1 if s=='L' else -1; t=((q_[0]*[sg,1,1]-gl['W'])@gl['fore']); k=ramp(t,-1.2,3.2); w=one(len(t),'hand'+s); w[:,BI['hand'+s]]=1-k; w[:,BI['fore1'+s]]=k; ps.append(piece(*q_,w))
        # the same on both feet; each solid goes with its bone (binding.py)
        q_=gear('binding'); w=one(len(q_[0]),'ski'+s)
        for b,k in (('heel',1),('brake',2),('pedal',3)): m=CARRIED==k; w[m]=0; w[m,BI[b+s]]=1
        ps.append(piece(*place(q_,FR['mount'+s]),w))
        # the shell bends with the cuff where the cuff covers it (lower edge of the cuff: boot.py)
        q_=gear('bootlow',s); k=ramp(q_[0][:,1]-4.4-np.interp(q_[0][:,2],[-13,-9,-5,-1,3,6],[8.2,8.0,7.6,9.0,12.0,13.6]),.1,2.6); w=one(len(k),'mount'+s); w[:,BI['mount'+s]]=1-k; w[:,BI['cuff'+s]]=k; ps.append(piece(*place(q_,FR['mount'+s]),w))
        q_=gear('bootcuff',s); q_=place(q_,FR['mount'+s]); ps.append(piece(*q_,one(len(q_[0]),'cuff'+s))); q_=place(gear('grip',s),FR['pole'+s]); ps.append(piece(*q_,one(len(q_[0]),'pole'+s)))
    out['gear']=join(ps)
    for n,k in (('shaftbent','shaft-bent'),('shaft','shaft-straight')): out[k]=join([piece(*(lambda q_: (*q_,one(len(q_[0]),'pole'+s)))(place(gear(n,s),FR['pole'+s]))) for s in 'LR'])
    gs=[]
    for s in 'LR': q_=place(gear('guard',s),FR['pole'+s]); gs.append(piece(*q_,one(len(q_[0]),'pole'+s))); gs.append(guard(s))
    c=gear('chin'); gs.append(piece(*c,one(len(c[0]),'head'))); out['slalom']=join(gs)
    l=np.load('lens.npz'); V,F=l['V'].astype(float),l['F']; nl=vn(V,F); nl*=np.sign((nl[:,2]).mean()); lo,hi=V.min(0),V.max(0); uv=np.c_[(V[:,0]-lo[0])/(hi-lo)[0],(hi[1]-V[:,1])/(hi-lo)[1]]; T=unit(np.c_[nl[:,2],0*nl[:,0],-nl[:,0]]); 
    if (np.cross(V[F[:,1]]-V[F[:,0]],V[F[:,2]]-V[F[:,0]])*nl[F[:,0]]).sum()<0: F=F[:,::-1]
    out['lens']=piece(V,F,uv,nl,np.c_[T,np.ones(len(T))],one(len(V),'head')); return out
def pose(S,p,cuff=None):
    """turns and places of all bones in posture p of joint states S (first one at rest)"""
    names,R,P=bones(S); RR={b:R[b].as_matrix()[p] for b in SKIN}; PP={b:P[b][p] for b in SKIN}
    for s in 'LR':
        a,k=P['foot'+s][p],P['shin'+s][p]; up=unit(k-a); side=R['shin'+s][p].apply([1.,0,0]); side=unit(side-(side@up)*up); fw=np.cross(side,up); c,si=np.cos(np.radians(15)),np.sin(np.radians(15)); M=np.stack([side,up*c-fw*si,up*si+fw*c],1)
        RR['mount'+s]=M@FR['mount'+s][0].T; PP['mount'+s]=a-M@PIV; RR['cuff'+s]=RR['mount'+s]; PP['cuff'+s]=a; H=R['hand'+s][p].as_matrix(); RR['pole'+s]=H; PP['pole'+s]=P['hand'+s][p]+H@(FR['pole'+s][1]-J0['hand'+s])
        for b in MOVING: RR[b+s],PP[b+s]=RR['mount'+s],PP['mount'+s]
    return RR,PP
def bend(p,RR,PP):
    M=np.stack([RR[b] for b in BONES]); O=np.stack([PP[b]-RR[b]@FR[b][1] for b in BONES]); return np.einsum('vb,bij,vj->vi',p['W'],M,p['V'],optimize=True)+p['W']@O
if __name__=='__main__':
    o=parts(); print({k:(len(p['V']),len(p['F'])) for k,p in o.items()},'faces',sum(len(p['F']) for p in o.values()))
