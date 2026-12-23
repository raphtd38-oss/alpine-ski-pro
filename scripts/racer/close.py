"""close.py out.jpg posture 'cx,cy,cz;...' (m, z up, racer facing -y) 'angle,..' fov : details of the textured racer"""
import sys,os; sys.path.insert(0,'.'); import cy,cytex,numpy as np,bpy; from assemble import *
out,p=sys.argv[1],int(sys.argv[2]); tg=[[float(a) for a in q.split(',')] for q in sys.argv[3].split(';')]; an=[float(a) for a in sys.argv[4].split(',')]; w=float(sys.argv[5]); sl='SL' in sys.argv
P_=parts(); S=np.load('keyposes.npz')['S'].astype(float); T=os.path.abspath('tex')+'/'; cy.reset()
mats=dict(suit=cytex.texmat('suit',T+'suit_a.png',T+'suit_n.png',T+'suit_o.png',sheen=.12),gear=cytex.texmat('gear',T+'gear_a.png',T+'gear_n.png',T+'gear_o.png'),bib=cytex.texmat('bib',T+'bib.png',T+'bib_n.png',rough=.62),lens=cy.mat('lens',(.95,.42,.08),.05,1.))
use=['suit','bib','gear','lens','shaft-straight' if sl else 'shaft-bent']+(['slalom'] if sl else []); RR,PP=pose(S,p); base=np.array([PP['pelvis'][0],0,PP['pelvis'][2]]); vs={k:bend(P_[k],RR,PP) for k in use}; base[1]=vs['gear'][:,1].min()
n=len(tg)
for i,(c,a) in enumerate(zip(tg,an)):
    ca,sa=np.cos(np.radians(a)),np.sin(np.radians(a)); R=np.array([[ca,-sa,0],[sa,ca,0],[0,0,1]])
    for k in use:
        v=(cy.ztop(vs[k]-base)-np.array(c))@R.T; F=P_[k]['F']; m=(np.abs(v[:,[0,2]])<w*.62).all(1); f=m[F].any(1); 
        if not f.any(): continue
        o=cy.mesh(k,v,F[f]); cytex.uvs(o,F[f],P_[k]['uv']); o.data.materials.append(mats['gear' if k in('slalom','shaft-bent','shaft-straight') else k]); o.location=((i-(n-1)/2)*w*1.25,0,0)
cy.studio((0,0,0)); W=n*w*1.25; cy.camera((0,-5,.35),(0,0,0),2*np.degrees(np.arctan(W/2/5))); cy.render(out,1900,int(1900/n/1.25*1.0),40)
