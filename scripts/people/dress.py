"""dress.py : a person from head to foot: the body in its posture, then everything it wears, in the order one puts it on."""
import time,glob,os,numpy as np; from pose import *; from wear import *; from cloth import *; from gear import *
import hat as caps
TORSO=['Pelvis','Spine','Spine1','Spine2','Neck','L Clavicle','R Clavicle']; ARM=lambda s:[s+' UpperArm',s+' Forearm']; LEG=['Pelvis','L Thigh','R Thigh','L Calf','R Calf']; AV=H+'av/'
def cap(P,F):
    """closes each opening of a cloth with a fan"""
    e=border(F); nx=dict(zip(e[:,0],e[:,1])); P=list(P); Fs=[F]; left=set(nx)
    while left:
        a=left.pop(); loop=[a]; b=nx[a]
        while b!=a and b in left: left.discard(b); loop.append(b); b=nx[b]
        if len(loop)<8: continue
        c=len(P); P.append(np.mean([P[i] for i in loop],0)); l=np.array(loop); Fs.append(np.c_[np.roll(l,-1),l,np.full(len(l),c)])
    return np.array(P),np.vstack(Fs)
def vn_(v,f): N=np.zeros_like(v); c=np.cross(v[f[:,1]]-v[f[:,0]],v[f[:,2]]-v[f[:,0]]); [np.add.at(N,f[:,q],c) for q in range(3)]; return N/np.maximum(np.linalg.norm(N,axis=1),1e-12)[:,None]
def near(g,f,P,F,m=5):
    """adds a small thing to a grid of distances, only around it"""
    a=np.maximum(((P.min(0)-g.lo)/g.h-m).astype(int),0); e=np.minimum(((P.max(0)-g.lo)/g.h+m).astype(int)+1,np.array(g.n)); q=Grid(g.lo+a*g.h,g.lo+(e-1)*g.h-g.h*.5,g.h); assert (q.n==e-a).all(),(q.n,e-a); w=tuple(slice(i,j) for i,j in zip(a,e)); f[w]=np.minimum(f[w],solid(q,P,F))
class Person:
    """body: whose limbs; head: whose face. pose: (clip, image)"""
    def __init__(s,body,head,clip,frame,jacket_={},trousers_={},boots='snow',hat='beanie',hat_={},eyes='glasses',neck=True,face={},jk={},tk={},gloves={},log=False,size=1.,girth=None,turns=None,h=.012,pad=.013):
        t=time.time(); say=lambda *a:print(*a,round(time.time()-t,1),flush=True) if log else None; b=s.b=Body(body); a=s.a=Body(head); s.k=k=joint(b,'Head')[1]/1.587; Q,Pb=Clip(clip).on(b,frame) if clip else b.world({},b.R[0,:3,3]); 
        if turns: Q,Pb=turns(b,Q,Pb)
        s.Q,s.P=Q,Pb; M=Q@np.transpose(b.R[:,:3,:3],(0,2,1)); O=Pb-np.einsum('bij,bj->bi',M,b.R[:,:3,3]); lbs=s.lbs=lambda P,W:np.einsum('vb,bij,vj->vi',W,M,P,optimize=True)+W@O; one=s.one=lambda P,n:P@M[b.ix['Bip01 '+n]].T+O[b.ix['Bip01 '+n]]; s.parts={}
        Vb=b.V if girth is None else girth(b.V); body_=b.skin(Q,Pb,V=Vb); solidF=b.F
        # boots
        bt=[]
        for sd in 'LR':
            P,F,l=boot(b,sd); w=np.clip((P[:,1]/k-.10)/.10,0,1)[:,None]*.85; W=np.zeros((len(P),len(b.bones))); W[:,b.ix['Bip01 '+sd+' Foot']]=1-w[:,0]; W[:,b.ix['Bip01 '+sd+' Calf']]=w[:,0]; s.parts['boot'+sd]=dict(P=lbs(P,W),F=F,lab=l,W=W,R=P); bt.append((s.parts['boot'+sd]['P'],F))
        # what goes under the sleeves and the collar comes first
        d=joint(b,'Head')-joint(a,'Head'); under=[]
        for sd in 'LR':
            P,F,l=glove(b,sd,Q,Pb,**gloves); el,wr=Pb[b.ix['Bip01 '+sd+' Forearm']],Pb[b.ix['Bip01 '+sd+' Hand']]; u=(wr-el)/np.linalg.norm(wr-el); w=np.clip(((P-wr)@u+.034*k)/(.040*k),0,1); W=np.zeros((len(P),len(b.bones))); W[:,b.ix['Bip01 '+sd+' Hand']]=w; W[:,b.ix['Bip01 '+sd+' Forearm']]=1-w; s.parts['glove'+sd]=dict(P=P,F=F,lab=l,W=W); under.append((P,F))
        if neck: P,F,l=buff(a,**(neck if isinstance(neck,dict) else {})); w=np.clip((P[:,1]-joint(a,'Neck')[1])/(.07*k),0,1); W=np.zeros((len(P),len(b.bones))); W[:,b.ix['Bip01 Head']]=w*.7; W[:,b.ix['Bip01 Neck']]=1-w*.7; s.parts['neck']=dict(P=lbs(P+d,W),F=F,lab=l,W=W); under.append((s.parts['neck']['P'],F))
        lo,hi=body_.min(0)-.12,body_.max(0)+.12; g=Grid(lo,hi,.009); f=solid(g,body_,solidF)
        for P,F in bt+under: near(g,f,P,F)
        say('body')
        T=trousers(b,h=h,girth=girth,**trousers_); W=weights(b,T['P'],LEG,F=T['F']); x0=lbs(T['P'],W); y=T['P'][:,1]/k; hold=np.where(y>1.0,1.,0.)
        st=lambda m,d: np.where(m[:,1]<.86*k,1+.075*np.abs(d[:,1]),1.); xt=wear(T['P'],T['F'],x0,(g,f),st,hold,skin=np.where(y<.32,.010,.006),**tk); xt=evenrims(xt,T['F']); s.parts['trousers']=dict(P=xt,F=T['F'],lab=T['lab'],W=W,R=T['P']); say('trousers')
        f2=f.copy(); near(g,f2,*cap(xt,T['F'])); J=jacket(b,h=h,girth=girth,**jacket_); W=weights(b,J['P'],TORSO+ARM('L')+ARM('R'),F=J['F']); x0=lbs(J['P'],W); y=J['P'][:,1]/k; lab=J['lab']; hold=np.where(lab==3,.02,0.); arm={q:(joint(b,q+' UpperArm'),joint(b,q+' Hand')) for q in 'LR'}; ua={q:(v[1]-v[0])/np.linalg.norm(v[1]-v[0]) for q,v in arm.items()}
        for q,l in (('L',1),('R',2)): v=(J['P']-arm[q][1])@ua[q]; hold=np.where((lab==l)&(v>-.045*k),.03,hold)
        hem=J['P'][:,1].min()
        def sj(m,d):
            r=np.ones(len(m)); c=np.abs(m[:,0])/k
            for q in 'LR': r=np.where(m[:,0]*(1 if q=='L' else -1)>.2*k,1+jk_.get('long',.10)*np.abs(d@ua[q]),r)
            r=np.where((c<.2)&(m[:,1]<1.38*k),1+.05*np.abs(d[:,1]),r); return np.where((c<.3)&(m[:,1]<hem+.03),r*(1-jk_.get('gather',.05)*np.abs(1-np.abs(d[:,1]))),r)
        jk_={q:jk[q] for q in ('long','gather') if q in jk}; xj=wear(J['P'],J['F'],x0,(g,f2),sj,hold,skin=np.where(lab==0,.007,.008)+pad*np.exp(-np.minimum(*[((J['P']-joint(b,q+' UpperArm')-np.array([0,.055,-.004])*k)**2).sum(1) for q in 'LR'])/(.058*k)**2),**{q:v for q,v in jk.items() if q not in jk_}); xj=evenrims(xj,J['F']); s.parts['jacket']=dict(P=xj,F=J['F'],lab=lab,W=W,R=J['P'],hem=hem/k); say('jacket')
        # the head sits on this body's neck, whatever body it came with
        V=smile(a,**face); s.head=dict(P=one(V+d,'Head'),F=a.F,mat=a.mat,uv=a.uv,V=V,d=d); cutter=None; nj=joint(a,'Neck'); low=(V[:,1]<nj[1]+.012)&(V[:,2]>nj[2]-.075)
        if hat=='beanie':
            c=caps.cap(a,**hat_); cutter=c['plane']; s.lighthat={q:dict(P=one(v['P']+d,'Head'),F=v['F'],uv=v['uv']) for q,v in c['light'].items()}
            for q,v in (('hat',c),('pom',c.get('pom'))):
                if v: s.parts[q]=dict(P=one(v['P']+d,'Head'),F=v['F'],lab=np.zeros(len(v['P']),int),rigid='Head',R=v['P'],C=v['C'],T=v['T'],Ro=v['Ro'])
            V=caps.tuck(V,c['under'],cutter); s.head['P']=one(V+d,'Head'); s.head['V']=V
        s.head['cut']=((cutter(V)<.016) if cutter else np.ones(len(V),bool))&~low
        if eyes=='glasses': P,F,l=glasses(a); s.parts['eyes']=dict(P=one(P+d,'Head'),F=F,lab=l,rigid='Head')
        s.base=np.array([Pb[0,0],min(q[0][:,1].min() for q in bt),Pb[0,2]]); s.hide(); say('done')
    def __getstate__(s): return {k:v for k,v in s.__dict__.items() if not callable(v)}
    def hide(s,far=.10):
        """drops what the clothes cover: it would come through when the person moves"""
        o=[('jacket',s.parts['jacket']),('trousers',s.parts['trousers'])]+([('neck',s.parts['neck'])] if 'neck' in s.parts else []); rng=np.random.default_rng(1); D=rng.normal(size=(40,3)); D/=np.linalg.norm(D,axis=1)[:,None]
        def seen(P,N,over):
            sc=o3d.t.geometry.RaycastingScene(); [sc.add_triangles(o3d.core.Tensor(q['P'].astype(np.float32)),o3d.core.Tensor(q['F'].astype(np.uint32))) for q in over]; n=len(P); d=np.repeat(D[None],n,0); d=np.where(((d*N[:,None]).sum(2)<.15)[...,None],np.nan,d); r=np.concatenate([np.repeat((P+N*.0005)[:,None],len(D),1),np.nan_to_num(d,nan=1.)],2).astype(np.float32); t=sc.cast_rays(o3d.core.Tensor(r))['t_hit'].numpy(); ok=np.isfinite(d[...,0]); return (ok&(t>far)).sum(1)/np.maximum(ok.sum(1),1)
        for n,p in list(s.parts.items())+[('head',s.head)]:
            over=[q for m,q in o if m!=n and not (n=='jacket')]; 
            if n=='trousers': over=[s.parts['jacket']]
            if n in ('jacket','hat','pom','eyes'): continue
            N=vn_(p['P'],p['F']); v=seen(p['P'],N,over); near_=v>.02; F=p['F']; keep=near_[F].any(1); p['keep']=keep
    def items(s,colors,at=(0,0),turn=0,tex=True):
        it=[]
        for n,p in s.parts.items():
            c=colors.get(n,colors.get(n[:-1],(.3,.3,.3))); c=c if isinstance(c,list) else [c]
            for l in range(p['lab'].max()+1):
                F=p['F'][(p['lab'][p['F'][:,0]]==l)&p.get('keep',np.ones(len(p['F']),bool))]
                if len(F): it.append(dict(P=p['P']-s.base,F=F,color=c[min(l,len(c)-1)],at=at,turn=turn,rough=.1 if n=='eyes' else .7))
        h=s.head; n=s.a.name; keep=h['cut']
        for m,x in enumerate(s.a.mats):
            if 'body' in x: continue
            q=(h['mat']==m)&keep[h['F']].all(1)&h.get('keep',np.ones(len(h['F']),bool)); F=h['F'][q]
            if not len(F): continue
            k='head' if 'head' in x else 'opacity'; f=glob.glob(AV+f'{n}/*_{k}_color.tga'); nr=glob.glob(AV+f'{n}/*_{k}_normal.tga'); it.append(dict(P=h['P']-s.base,F=F,uv=h['uv'][q],tex=os.path.abspath(f[0]) if f else None,nrm=os.path.abspath(nr[0]) if nr and k=='head' else None,alpha=k=='opacity',at=at,turn=turn,rough=.55))
        return it
