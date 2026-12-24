"""whole racer in sampled postures: python show.py out.jpg 'p,p,p' 'angle,angle'"""
import sys; sys.path.insert(0,'.'); import cy, numpy as np, bpy
from rigdef import *; from meshcut import clip; import open3d as o3d
d=np.load('samples.npz'); S=d['S'].astype(float); names,R,P=bones(S); k=np.load('suit_fit.npz'); B=[str(b) for b in k['B']]
M=np.stack([R[b].as_matrix() for b in B],1); T=np.stack([P[b] for b in B],1); O=T-np.einsum('nbij,bj->nbi',M,T[0]); X,W,F,keep=k['X'],k['W'],k['F'],k['keep']
Fc,(Xc,Wc)=clip(F,keep,[X,W])
exec(open('suit.py').read()[open('suit.py').read().index('def shin_frame'):open('suit.py').read().index('PIV=')])
PIV=np.array([0,11.9,-4.8])
def dec(f,n):
    m=np.load(f); o=o3d.geometry.TriangleMesh(o3d.utility.Vector3dVector(m['V']),o3d.utility.Vector3iVector(m['F'])).simplify_quadric_decimation(n); v,t=np.asarray(o.vertices),np.asarray(o.triangles)
    from scipy.spatial import cKDTree; return v,t,m['lab'][cKDTree(m['V']).query(v)[1]] if 'lab' in m.files else np.zeros(len(v),int)
H=dec('helmet_hi.npz',30000); GL=dec('glove_hi.npz',16000); BO=dec('boot_hi.npz',40000); BI_=dec('binding_hi.npz',20000); Le=np.load('lens.npz'); hd=np.load('head.npz'); g=np.load('glove_hi.npz')
cy.reset(); mat=lambda n,*q: cy.mat(n,q[:3],*(q[3:]))
suit=mat('suit',.05,.13,.42,.42); white=mat('w',.8,.8,.8,.25); black=mat('b',.02,.02,.025,.6); red=mat('r',.75,.12,.04,.35); metal=mat('m',.6,.6,.62,.3,1.); skin=mat('s',.62,.38,.28,.5); lens=mat('l',.75,.33,.06,.06,1.)
pal=dict(h=[white,black,black,black,black],g=[black,black,red,black,black,white],b=[red,red,black,metal,metal,black,metal,black],k=[black,red,metal,metal,red,metal,black])
def add(v,f,ms,lab,x,a,base):
    q=cy.ztop(v-base); o=cy.mesh('m',q,f); [o.data.materials.append(m) for m in ms]
    if lab is not None: o.data.polygons.foreach_set('material_index',lab[f[:,0]].astype(np.int32))
    o.location=(x,0,0); o.rotation_euler[2]=np.radians(a)
ps=[int(a) for a in sys.argv[2].split(',')]; an=[float(a) for a in sys.argv[3].split(',')]; x=-(len(ps)*len(an)-1)/2*1.15
for p in ps:
    lbs=lambda X,W: np.einsum('vb,bij,vj->vi',W,M[p],X,optimize=True)+W@O[p]
    v=lbs(Xc,Wc); parts=[(v,Fc,[suit],None)]; q=B.index('head'); fh=lambda v: v@M[p,q].T+O[p,q]
    parts+=[(fh(H[0]),H[1],pal['h'],H[2]),(fh(Le['V']),Le['F'],[lens],None),(fh(hd['V']),hd['F'],[skin],None)]
    for s,sg in (('L',1),('R',-1)):
        m=np.array([sg,1,1.]); gv=GL[0]*m; t=((GL[0]-g['W'])@g['fore']); w=np.clip((t+1.5)/5,0,1)[:,None]; a,b=B.index('hand'+s),B.index('fore1'+s); gv=(gv@M[p,a].T+O[p,a])*(1-w)+(gv@M[p,b].T+O[p,b])*w; parts.append((gv,GL[1][:,::sg],pal['g'],GL[2]))
        A_,o=shin_frame(p,s)
        for q_,ms in ((BO,pal['b']),(BI_,pal['k'])): parts.append(((q_[0]*m-PIV)@A_.T+o,q_[1][:,::sg],ms,q_[2]))
    base=np.array([P['pelvis'][p][0],min(q[0][:,1].min() for q in parts),P['pelvis'][p][2]])
    for a in an: [add(q[0],q[1],q[2],q[3],x,a,base) for q in parts]; x+=1.15
cy.studio((0,0,0)); n=len(ps)*len(an); cy.camera((0,-16,1.1),(0,0,.85),2*np.degrees(np.arctan(n*1.15/2/16))+1); cy.render(sys.argv[1],1900,int(1900*2.1/(n*1.15+.2)),20)
