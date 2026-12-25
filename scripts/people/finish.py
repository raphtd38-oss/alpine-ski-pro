"""finish.py : the dressed person in full detail: folds told by the cloth, seams, zips, quilting and knit told by paint.py. Pieces: P, F, C colour, T tints (jacket, trousers, second colour), R roughness, W weights or rigid bone."""
import numpy as np; from dress import *; import paint
from cloth import loops
from scipy.spatial import cKDTree
SOFT=dict(boot=[(.085,.066,.050),(.022,.022,.023),(.035,.034,.034),(.020,.020,.021),(.25,.24,.22)],glove=[(.030,.031,.034),(.016,.016,.017)],eyes=[(.010,.011,.014),(.015,.015,.016)])
def rough_(n,l): return {'boot':[.72,.85,.8,.75,.7],'glove':[.62,.7],'eyes':[.12,.35]}[n][l]
def painted(n,b,look,text,second,hem,R,L,like=None):
    """the cut, the seams and the words of a garment at any of its places"""
    if n=='trousers': return paint.breeches(b,R,L),None
    c=paint.Cloth(b,R,L,hem,like); c.lab_collar=L[:,3]>.5; return (paint.shell(c,second) if look=='shell' else paint.quilt(c) if look=='quilt' else paint.team(c) if look=='team' else paint.vest(c,text)),c
def hems(p,skirt=.17,under=.08):
    """a jacket falls over the hips: its skirt follows the thighs, and what it hides of the trousers goes with it (skirt, under: m above the hem)"""
    J,T=p.parts['jacket'],p.parts['trousers']; ring=min(loops(J['F']),key=lambda l:J['R'][l,1].mean()); H=J['P'][ring]; soft=lambda x: np.clip(x,0,1)**2*(3-2*np.clip(x,0,1)); up=lambda P: P[:,1]-H[cKDTree(H[:,[0,2]]).query(P[:,[0,2]],k=6)[1],1].mean(1)
    def near_(A,P,k=12): d,i=cKDTree(A['P']).query(P,k=k); g=np.exp(-.5*((d-d[:,:1])/.02)**2)[...,None]; return (A['W'][i]*g).sum(1)/g.sum(1)
    uJ,uT=up(J['P']),up(T['P']); a=(soft((skirt-uJ)/(skirt-.02))*.92*np.isin(J['lab'],(0,)))[:,None]; W=J['W']*(1-a)+near_(T,J['P'])*a; E=np.unique(np.sort(np.vstack([J['F'][:,[0,1]],J['F'][:,[1,2]],J['F'][:,[2,0]]]),1),axis=0); n=np.ones(len(W)); np.add.at(n,E[:,0],1); np.add.at(n,E[:,1],1)
    for _ in range(25): m=W.copy(); np.add.at(m,E[:,0],W[E[:,1]]); np.add.at(m,E[:,1],W[E[:,0]]); W=np.where(a>0,m/n[:,None],W)
    J['W']=W/W.sum(1,keepdims=True); w=soft((uT+.04)/.05)[:,None]; T['W']=T['W']*(1-w)+near_(J,T['P'])*w; T['P']=T['P']-paint.vn(T['P'],T['F'])*.006*soft((uT+.01)/.03)[:,None]
    keep=T.get('keep',np.ones(len(T['F']),bool)); T['keep']=keep&(uT<under)[T['F']].any(1)
def fine(p,look='shell',levels=2,second=(0,0,1),trousers_='ski',relief=1.,text='COURSE',props=()):
    b=p.b; out={}; hems(p)
    for n in ('jacket','trousers'):
        q=p.parts[n]; lab=np.eye(4)[np.minimum(q['lab'],3)]; P0=paint.even(q['P'],q['F'],3 if n=='jacket' and look=='quilt' else 1,.4); P,F,(R,L,W,D,N)=paint.dense(P0,q['F'],[q['R'],lab,q['W'],inward(P0,q['F']),paint.vn(paint.even(P0,q['F'],6,.5),q['F'])],levels); N/=np.maximum(np.linalg.norm(N,axis=1),1e-9)[:,None]
        paint.PX[0]=.0045; hem=q.get('hem'); (st,c)=painted(n,b,look,text,second,hem,R,L)
        C,T,z,r=st; P2=P+N*(z*relief)[:,None]; N2=paint.vn(P2,F); P3,F3,src=rims(P2,F,N2,D); even_=float(np.median(z)*relief); S3=rims(P+N*even_,F,N2,D)[0]; ring=np.concatenate(loops(F)); edge=np.clip(cKDTree(S3[ring]).query(S3)[0]/.022,0,1); inner=np.arange(len(P3))>=len(P2)+0; C=C[src].copy(); T=T[src].copy(); r=r[src]; C[inner]*=.55; out[n]=dict(P=P3,F=F3,C=C,T=T,Ro=r,W=W[src],R=R[src]+P3-P2[src],S=S3,edge=edge,X0=P[src],Rr=R[src],L=L[src],N0=N[src],inner=inner.astype(float),again=lambda R,L,n=n,hem=hem,c=c: painted(n,b,look,text,second,hem,R,L,c)[0])
        if n=='trousers' and 'keep' in q: k=q['keep']; kk=np.concatenate([np.repeat(k[None],4**levels,0).reshape(-1) if False else fold_keep(k,levels),np.ones(len(F3)-len(F),bool)]); out[n]['keep']=kk
    for n,q in p.parts.items():
        if n in out: continue
        m=n.rstrip('LR') if n[:-1] in ('boot','glove') else n; keep=q.get('keep',np.ones(len(q['F']),bool)); P,F,l=q['P'],q['F'],q['lab']; N=paint.vn(P,F); W=q.get('W')
        if W is None: W=np.zeros((len(P),len(b.bones))); W[:,b.ix['Bip01 '+q['rigid']]]=1
        if 'C' in q: C,T,r=q['C'],q['T'],q['Ro']; keep=np.ones(len(F),bool)
        elif m=='neck': C=np.full((len(P),3),.75); T=np.tile(np.array(second,float),(len(P),1)); r=np.full(len(P),.85)
        else: C=np.array(SOFT[m])[np.minimum(l,len(SOFT[m])-1)]; T=np.zeros((len(P),3)); r=np.array([rough_(m,min(i,len(SOFT[m])-1)) for i in range(l.max()+1)])[l]
        out[n]=dict(P=P,F=F,C=C.astype(float),T=T,Ro=r,W=W,keep=keep)
    for q in props:
        W=np.zeros((len(q['P']),len(b.bones)))
        if q['bone']=='jacket': J=p.parts['jacket']; W=J['W'][cKDTree(J['P']).query(q['P'])[1]]
        else: W[:,b.ix['Bip01 '+q['bone']]]=1
        out[q['name']]=dict(P=q['P'],F=q['F'],C=q['C'],T=q['T'],Ro=q['Ro'],W=W)
    return out
def fold_keep(k,levels):
    for _ in range(levels): k=np.concatenate([k]*4)
    return k
def tinted(q,tints): m=1-q['T'].sum(1,keepdims=True); return q['C']*(m+q['T']@np.array(tints,float))
def items(p,fin,tints,at=(0,0),turn=0):
    it=[]
    for n,q in fin.items(): F=q['F'][q.get('keep',np.ones(len(q['F']),bool))]; it.append(dict(P=q['P']-p.base,F=F,vcol=tinted(q,tints),at=at,turn=turn,rough=float(np.median(q['Ro']))))
    h=[i for i in p.items({},at,turn) if i.get('tex') or i.get('uv') is not None]; return it+h
