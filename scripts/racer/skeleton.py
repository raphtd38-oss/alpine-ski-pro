"""skeleton.py out.json : the resting skeleton the game needs to move the racer (metres, turns as their three axes)."""
import sys,json; sys.path.insert(0,'.'); from assemble import *
r=lambda a: np.round(np.asarray(a,float),5).tolist(); axes_=lambda M: r(np.asarray(M).T)
main=['pelvis','spine1','spine2','spine3','chest','neck','head']; side=['clavicle','arm','fore','hand','thigh','shin','foot']
f=np.load('gear_low.npz'); g=dict(note='Written by scripts/racer/skeleton.py. Left side; the right one is its mirror image.',bones=BONES,trunk={k:r(J0[k]/100) for k in main},left={k:r(J0[k+'L']/100) for k in side},knee=r([.993,.1164,-.0196]),elbow=r([-.6906,-.5755,.438]),mount=dict(at=r(FR['mountL'][1]/100),turn=axes_(FR['mountL'][0])),pole=dict(at=r(FR['poleL'][1]/100),turn=axes_(FR['poleL'][0])))
from scipy.spatial.transform import Rotation
json.dump(g,open(sys.argv[1],'w'),indent=1); print(open(sys.argv[1]).read()[:200])
