"""head.py : head and neck cut out of the body. Writes head.npz, that the helmet, the goggles and the face are built on."""
import numpy as np
from rigdef import *
d=np.load('samples.npz'); V=d['rest']; F=d['F']; l=np.load(A+'/lod1.npz'); wi,ww=l['skin_indices'],l['skin_weights']
hd=np.array([any(k in n for k in('head','jaw','eye','teeth','tongue')) for n in J]); w=(ww*hd[wi]).sum(1)
np.savez('head.npz',V=V,F=F[(w[F]>.02).all(1)],w=w)
