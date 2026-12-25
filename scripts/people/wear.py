"""wear.py : winter clothes cut around a free body that stands arms apart, before they are worn (cloth.py)."""
import numpy as np; from field import *; from meshcut import clip as slice_
B='Bip01 '
def part(b,names,V=None,least=.5):
    """faces of the body that these bones carry"""
    w=b.W[:,[i for i,x in enumerate(b.bones) if any(x==B+n or x.startswith(B+n+'*'[:0]) and n.endswith('Finger') for n in names)]].sum(1); return b.F[(w[b.F]>least).all(1)]
def joint(b,n): return b.R[b.ix[B+n],:3,3].copy()
def along(p,a,b): u=b-a; L=np.linalg.norm(u); u=u/L; return (p-a)@u,L
def snap(P,F,s,h):
    """corners closer to the cut than half an edge slide onto it, so that the cut leaves no sliver"""
    G=np.zeros_like(P); n=normals(P,F); near=np.abs(s)<.42*h; return near
def trim(P,F,field,grad,lab,h):
    """keeps where field > 0; field(P) in metres, grad its direction"""
    s=field(P); n=normals(P,F); d=grad(P); d=d-(d*n).sum(1,keepdims=True)*n; k=(d*d).sum(1); near=(np.abs(s)<.45*h)&(k>.05); P=P.copy(); P[near]-=(s[near]/k[near])[:,None]*d[near]; s=field(P); s[near]=0; s[np.abs(s)<1e-5]=0
    s2=np.where(s==0,1e-9,s); Fc,(Pc,lc)=slice_(F,s2,[P,np.eye(lab.max()+1)[lab]]); return Pc,Fc,lc.argmax(1)
def tidy(P,F,eps=1e-4):
    _,first,inv=np.unique(np.round(P/eps).astype(np.int64),axis=0,return_index=True,return_inverse=True); inv=inv.reshape(-1); F=inv[F]; F=F[(F[:,0]!=F[:,1])&(F[:,1]!=F[:,2])&(F[:,2]!=F[:,0])]; P=P[first]; keep=largest(F,len(P)); F=F[keep[F[:,0]]]; u,i=np.unique(F,return_inverse=True); return u,i.reshape(F.shape),first
def jacket(b,h=.012,ease=(.020,.028,.030),hem=.80,sleeve=(.078,.064,.050),collar=.080,rise=.080,hood=0.,wide=1.,girth=None):
    """torso, sleeves and stand-up collar in one skin. ease: chest, waist, hem"""
    k=joint(b,'Head')[1]/1.587; g=Grid([-.72,.42*k,-.36],[.72,1.80*k,.36],.006); hem*=k
    V=b.V if girth is None else girth(b.V); T=part(b,['Pelvis','Spine','Spine1','Spine2','Neck','L Clavicle','R Clavicle','L Thigh','R Thigh'],least=.6); t=solid(g,V,T,.012)
    # the neck is left to the collar: closed with the shoulders it would make a cape
    ny=joint(b,'Neck'); t=np.maximum(t,g.y-ny[1]-.010*k-.45*np.maximum(.10*k-np.hypot(g.x,g.z-ny[2]),0))
    # the body without its arms is open at the shoulders: a ball closes each
    for s in 'LR': t=np.minimum(t,ball(g,joint(b,s+' UpperArm')*[.80,1,1]+[0,-.012,0],.066*k)); 
    t=smooth(closing(t,g.h,.09*k,.55),g.h,.010); y=g.y/k; e=np.interp(np.broadcast_to(y,t.shape),[.78,1.0,1.15,1.32,1.45],[ease[2],ease[1],(ease[1]+ease[0])/2,ease[0],ease[0]*.55]).astype(np.float32); t=t-e*wide
    f=t; arms=[]
    for s in 'LR':
        a,c,w=joint(b,s+' UpperArm'),joint(b,s+' Forearm'),joint(b,s+' Hand'); a=a+(joint(b,s+' Clavicle')-a)*.12; w=w+(w-c)*.25; q=union(seg(g,a,c,sleeve[0]*k*wide**.5,sleeve[1]*k*wide**.5),seg(g,c,w,sleeve[1]*k*wide**.5,sleeve[2]*k),.03); arms.append(q); f=union(f,q,.045*k)
    n0,n1=joint(b,'Neck'),joint(b,'Head'); up=(n1-n0)/np.linalg.norm(n1-n0); up=up*.8+np.array([0,.2,0]); up/=np.linalg.norm(up); base=n0+np.array([0,-.035,.004])*k; top=base+up*(.035+rise)*k; co=seg(g,base,top+up*.06,(collar+.010)*k,collar*k); f=union(f,co,.018*k)
    if hood:
        c0=n0+np.array([0,-.012,-.030])*k; arc=[c0+np.array([np.sin(a)*.098,-.030*np.cos(a)*0-.018*abs(np.sin(a))**3,-.070*np.cos(a)])*k for a in np.radians(np.linspace(-112,112,9))]; hh=np.minimum.reduce([seg(g,arc[i],arc[i+1],.030*k*hood,.030*k*hood) for i in range(8)]); bag=ball(g,c0+np.array([0,-.075,-.088])*k,np.array([.105,.095,.040])*k*hood); f=union(f,union(hh,bag,.03),.022)
    f=smooth(f,g.h,.004); G=Grid(g.lo,g.lo+(np.array(g.n)-1)*g.h,h); fc=g.at(f,G.points().reshape(-1,3)).reshape(G.n).astype(np.float32); P,Q=nets(G,fc,8); F=tri(Q)
    da=np.stack([g.at(q,P) for q in arms],1); dt=g.at(t,P); dc=g.at(co,P); lab=np.where((da.min(1)<dt)&(np.abs(P[:,0])>.165*k),1+da.argmin(1),0); lab[(dc<np.minimum(dt,.02))&(P[:,1]>n0[1]-.01)]=3
    P,F,lab=trim(P,F,lambda p:p[:,1]-hem-.012*np.cos(np.arctan2(p[:,0],p[:,2]))*(-1),lambda p:np.tile([0,1.,0],(len(p),1)),lab,h)
    P,F,lab=trim(P,F,lambda p:-((p-top)@up)-.10*np.clip((np.abs(p[:,0])-.13),0,1)*0,lambda p:np.tile(-up,(len(p),1)),lab,h)
    for s in 'LR':
        c,w=joint(b,s+' Forearm'),joint(b,s+' Hand'); u=(w-c)/np.linalg.norm(w-c); P,F,lab=trim(P,F,lambda p:np.where((p-c)@u>.05,-((p-w)@u)+.012*k,.5),lambda p:np.tile(-u,(len(p),1)),lab,h)
    u,F,first=tidy(P,F); q=P[first][u]; l=lab[first][u]; return dict(P=q,F=F,lab=l,solid=(g,f))
def trousers(b,h=.012,ease=.018,top=1.02,knee=.082,ankle=.092,low=.105,girth=None):
    k=joint(b,'Head')[1]/1.587; g=Grid([-.36,.0,-.32],[.36,1.12*k,.32],.006); V=b.V if girth is None else girth(b.V); hip=part(b,['Pelvis','Spine','Spine1','L Thigh','R Thigh'],least=.6); f=smooth(closing(solid(g,V,hip,.012),g.h,.05*k,.6),g.h,.008)-ease*.8
    legs=[]
    for s in 'LR':
        T=part(b,[s+' Thigh',s+' Calf'],least=.7); q=solid(g,V,T,.012); a,c,w=joint(b,s+' Thigh'),joint(b,s+' Calf'),joint(b,s+' Foot'); q=smooth(closing(q,g.h,.10*k,.35),g.h,.008)-ease
        q=union(q,union(seg(g,a*.35+c*.65,c,knee*k*1.02,knee*k),seg(g,c+[0,0,-.004],w+np.array([0,-.10*k,-.012]),knee*k,ankle*k),.02),.03); legs.append(q)
    # the two legs keep a gap between them: each stays on its side
    side=g.x; l=np.maximum(legs[0],-(side-.004)); r=np.maximum(legs[1],(side+.004)); f=np.maximum(f,-(g.y-.80*k)); f=union(f,np.minimum(l,r),.03); f=smooth(f,g.h,.004)
    G=Grid(g.lo,g.lo+(np.array(g.n)-1)*g.h,h); fc=g.at(f,G.points().reshape(-1,3)).reshape(G.n).astype(np.float32); P,Q=nets(G,fc,8); F=tri(Q); lab=np.where(P[:,1]>.84*k,0,np.where(P[:,0]>0,1,2))
    P,F,lab=trim(P,F,lambda p:top*k-p[:,1],lambda p:np.tile([0,-1.,0],(len(p),1)),lab,h); P,F,lab=trim(P,F,lambda p:p[:,1]-low*k-.25*np.clip(p[:,2]-.02,0,.05)*0,lambda p:np.tile([0,1.,0],(len(p),1)),lab,h)
    u,F,first=tidy(P,F); return dict(P=P[first][u],F=F,lab=lab[first][u],solid=(g,f))
