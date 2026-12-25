"""look.py <out.jpg> <name>[:moves:row]… : baked performers in the light of the workshop, near, middle and far"""
import os,re,sys,pickle,numpy as np; from PIL import Image; from bake import srgb; from scipy.spatial.transform import Rotation as Ro
TINT=np.array([[(.055,.13,.36),(.06,.065,.075),(.62,.42,.05)],[(.48,.05,.06),(.05,.05,.055),(.70,.70,.68)],[(.03,.20,.15),(.09,.08,.07),(.65,.25,.06)],[(.33,.35,.38),(.03,.04,.09),(.05,.25,.45)]])
it=[]; x=0; args=sys.argv[2:]; tilt=[a for a in args if a.startswith('--')]; args=[a for a in args if not a.startswith('--')]; turn=float(next((a[7:] for a in tilt if a.startswith('--turn=')),20)); step=float(next((a[7:] for a in tilt if a.startswith('--step=')),.95)); lod=next((a[6:] for a in tilt if a.startswith('--lod=')),'near').split(','); look=float(next((a[7:] for a in tilt if a.startswith('--look=')),.95)); span=float(next((a[7:] for a in tilt if a.startswith('--span=')),0)); size=[int(v) for v in next((a[7:] for a in tilt if a.startswith('--size=')),'1960x900').split('x')]
# those who work wear the colours that the game gives them
WEAR={w:np.array([[(int(h[i:i+2],16)/255)**2.2 for i in (0,2,4)] for h in c]) for w,*c in re.findall(r'(\w+): \{ jacket: "#(\w+)", trousers: "#(\w+)", hat: "#(\w+)"',open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'../../src/render/people/cast.ts')).read())}
for k,a in enumerate(args):
    n,mv,row=(a.split(':')+['',''])[:3]; r=pickle.load(open(f'out/{n}.pkl','rb')); t=WEAR.get(n,TINT[k%4])
    for l in lod:
        g=r[l]; e=r['near'] if l=='middle' else g; tex=e['tex']; T=tex['tint']; C=tex['color']; c=C*(1-T.sum(2,keepdims=True).clip(0,1))+C*(T@t)*1.; c=c*(.35+.65*tex['ao']); f=os.path.abspath(f'tmp_{n}_{l}'); Image.fromarray(srgb(c)).save(f+'_c.png'); Image.fromarray(((tex['normal']*[1,1 if True else -1,1]*.5+.5)*255).clip(0,255).astype(np.uint8)).save(f+'_n.png')
        P,N=g['P'],g['N']
        if mv:
            G=pickle.load(open(f'out/{n}.moves.pkl','rb')); m=G['moves'][mv]; i=int(row or 0)%len(m['q']); R=Ro.from_quat(m['q'][i]).as_matrix(); tt=m['x'][i]-np.einsum('bij,bj->bi',R,G['rest']); W=g['W']; P=np.einsum('nb,bij,nj->ni',W,R,P)+W@tt; N=np.einsum('nb,bij,nj->ni',W,R,N)
        it.append(dict(P=P,F=g['F'],uv=g['uv'],tex=f+'_c.png',nrm=f+'_n.png',N=N,at=(x,0),turn=turn,rough=.62)); x+=step
W=span or x+.1; pickle.dump(dict(items=it,look=((x-step)/2,look),span=W,sun=.5,rise=.6),open('v.pkl','wb')); print(size)
