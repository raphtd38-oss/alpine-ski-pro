"""look.py out.jpg 'posture,posture' 'angle,angle' [SL] [width m] [height m] [centre y m] [W] : the textured racer in the key postures"""
import sys,os; sys.path.insert(0,'.'); import cy,cytex,numpy as np,bpy; from assemble import *
out,ps,an=sys.argv[1],[int(a) for a in sys.argv[2].split(',')],[float(a) for a in sys.argv[3].split(',')]; sl='SL' in sys.argv; nums=[float(a) for a in sys.argv[4:] if a.replace('.','').isdigit()]; step_,hgt,cyy,Wp=(nums+[1.25,2.0,.95,1900][len(nums):])
P_=parts(); S=np.load('keyposes.npz')['S'].astype(float); T=os.path.abspath('tex')+'/'; cy.reset()
mats=dict(suit=cytex.texmat('suit',T+'suit_a.png',T+'suit_n.png',T+'suit_o.png',sheen=.12),gear=cytex.texmat('gear',T+'gear_a.png',T+'gear_n.png',T+'gear_o.png'),bib=cytex.texmat('bib',T+'bib.png',T+'bib_n.png',rough=.62),lens=cy.mat('lens',(.95,.42,.08),.05,1.))
use=['suit','bib','gear','lens','shaft-straight' if sl else 'shaft-bent']+(['slalom'] if sl else []); n=len(ps)*len(an); x=-(n-1)/2*step_
for p in ps:
    RR,PP=pose(S,p); vs={k:bend(P_[k],RR,PP) for k in use}; base=np.array([PP['pelvis'][0],vs['gear'][:,1].min(),PP['pelvis'][2]+ (12 if p in (1,2) else 0)])
    for a in an:
        for k in use:
            o=cy.mesh(k,cy.ztop(vs[k]-base),P_[k]['F']); cytex.uvs(o,P_[k]['F'],P_[k]['uv']); o.data.materials.append(mats['gear' if k in('slalom','shaft-bent','shaft-straight') else k]); o.location=(x,0,0); o.rotation_euler[2]=np.radians(a)
        x+=step_
cy.studio((0,0,.9)); W=n*step_; cy.camera((0,-14,cyy+.6),(0,0,cyy),2*np.degrees(np.arctan(W/2/14))); cy.render(out,int(Wp),int(Wp*hgt/W),32)
