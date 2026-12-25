"""make.py <name>… : one performer from A to Z, written to out/<name>.pkl"""
import sys,os,time,pickle,hashlib; from bake import *; import cast,moves,props as pr; from scipy.spatial.transform import Rotation as Ro
def fatten(b,f):
    w=b.W[:,[b.ix['Bip01 '+n] for n in ('Pelvis','Spine','Spine1','Spine2','L Thigh','R Thigh')]].sum(1); y0=joint(b,'Spine')[1]; return lambda V: V+np.c_[V[:,0]*f*.8,np.zeros(len(V)),(V[:,2]+.02)*f*1.5+f*.04]*(w*np.exp(-((V[:,1]-y0-.04)/.17)**2))[:,None]
def loops(p,d):
    """every motion of a performer, from the posture it was dressed in"""
    b=p.b; ids=[b.ix['Bip01 '+n] for n in BONES]; out={}; sole=[p.parts['boot'+s] for s in 'LR']; Q0,P0=p.Q[ids],p.P[ids]-p.base
    for name,m in (d.get('moves') or dict(calm=d['calm'],cheer=d['cheer'])).items():
        clip,a,e,lo,hi=m[:5]; Q,P=moves.play(b,clip); e=e or len(Q)-1
        if name=='walk': q,x,go=moves.loop(b,Q,P,0,len(Q)-1,m=0,walk=True); d_=(P[-1]-P[0])[b.ix['Bip01 Pelvis']]; yaw=np.arctan2(d_[0],d_[2]); R=Ro.from_euler('y',-yaw).as_matrix(); q=R@q; x=x@R.T; o=x[:,b.ix['Bip01 Pelvis']].mean(0)*[1,0,1]; x=x-o; gap=0
        else:
            gap,i,j=moves.find(b,P,a,e,lo,hi); q,x,go=moves.loop(b,Q,P,i,j)
            if len(m)>5: q,x=moves.turned(b,q,x,m[5])
            q,x,_,_=moves.face(b,q,x); q,x=moves.held(b,q,x)
        q,x,sec=moves.sampled(q,x); q,x=q[:,ids],x[:,ids]; D=q@np.transpose(Q0,(0,2,1)); t=x-np.einsum('fbij,bj->fbi',D,P0)
        low=[]
        for s in sole: k=s['R'][:,1]<.02; f=BONES.index(('L' if s is sole[0] else 'R')+' Foot'); v=s['P'][k]-p.base; low.append((np.einsum('fij,vj->fvi',D[:,f],v)+t[:,f][:,None])[...,1].min(1))
        g=np.percentile(np.minimum(*low),12 if name!='walk' else 30); t[...,1]-=g; out[name]=dict(q=Ro.from_matrix(D.reshape(-1,3,3)).as_quat().reshape(len(D),-1,4).astype(np.float32),t=t.astype(np.float32),sec=sec,go=go); print('  ',name,clip,'rows',len(D),'seconds',round(sec,2),'gap cm',round(gap**.5*100,1),'go',round(go,2),flush=True)
    return out
for n in sys.argv[1:]:
    t0=time.time(); staff=n in cast.STAFF; d=(cast.STAFF if staff else cast.CROWD)[n]; B0=Body(d['body']); kw={k:d[k] for k in ('jacket_','trousers_','hat','hat_','eyes','neck','face') if k in d}; clip,frame=d['dress']
    # the cloth is simulated once for a posture and a cut
    key=hashlib.md5((repr([(k,d.get(k)) for k in ('body','head','dress','calm','grips','fat','half')])+repr(sorted(kw.items(),key=lambda v:v[0]))+repr((d.get('moves') or {}).get('idle'))+(repr((d['hold'],pr.SHOULDER)) if 'hold' in d else '')+''.join(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),f)).read() for f in ('cloth.py','wear.py','field.py','gear.py','hat.py','dress.py'))).encode()).hexdigest(); kept=f'out/{n}.dressed.pkl'
    p=next((v for k,v in ([pickle.load(open(kept,'rb'))] if os.path.exists(kept) else []) if k==key),None)
    if p is None: p=Person(d['body'],d['head'],clip,frame,turns=lambda b,Q,P: moves.dressing(b,d),girth=fatten(B0,d['fat']) if d.get('fat') else None,**kw); pickle.dump((key,p),open(kept,'wb'))
    held=[]
    for q in d.get('props',[]): f=getattr(pr,q); held+=f(p) if q=='backpack' else f(p.b,p.Q,p.P,p.base) if q=='rake' else f(p.b,p.Q,p.P)
    print(n,'dressed',round(time.time()-t0,1),flush=True); fin=fine(p,d['look'],text=d.get('text','COURSE'),props=held); r=light(p,fin,CLOSE if staff else NEAR,1024 if staff else 512); mv=loops(p,d); r['look']={k:look_at(r[k]['W'],d.get('aim')) for k in ('near','middle','far')}; r['moves']=mv; r['height']=float(max(q['P'][:,1].max() for q in (r['near'],))); pickle.dump(r,open(f'out/{n}.pkl','wb')); print(n,'triangles',[len(r[k]['F']) for k in ('near','middle','far')],'corners',[len(r[k]['P']) for k in ('near','middle','far')],'seconds',round(time.time()-t0,1),flush=True)
