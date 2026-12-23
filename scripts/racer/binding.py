"""Plate and race binding in the frame of the ski, cm (top of the ski at 1.45, boot sole at 4.4, boot from z = -15.6 to 15.6)."""
import sys,time; sys.path.insert(0,'.'); from vox import *
g=Grid((-5.2,.9,-33),(5.2,12.6,31),.12); x,y,z=g.x,g.y,g.z; ax=np.abs(x)
def prism(x0,y0,y1,z0,z1,r,bev=0): return smax(smax(ax-x0,np.maximum(y0-y,y-y1),r),np.maximum(z0-z,z-z1)+bev*np.maximum(y-y0,0),r)
plate=np.minimum(prism(3.15,1.3,3.25,-31,-2.2,.18,1.3),prism(3.15,1.3,3.25,1.2,28.5,.18,1.3)); plate=np.minimum(plate,prism(1.9,1.3,2.6,-3,2,.1))
for zc in (-27,-23.8,-10,-6.5,6.5,10,23,25.6):
    for s in (-1,1): plate=smax(plate,-np.maximum(np.hypot(x-s*1.75,z-zc)-.42,3.02-y),.05)
plate=smax(plate,-(np.hypot(y-2.35,(ax-3.2)*1.0)-.16),.05)
# toe piece
toe=smax(prism(3.05,3.2,7.9,16.2,25.2,.55),(y-7.9)*.86+(z-20.0)*.52-.2,.5); toe=smax(toe,(y-6.6)*.5+(ax-2.9)*.87,.5); toe=smin(toe,prism(2.1,3.2,8.5,17.2,21.2,.6),.35)
toe=smax(toe,-np.maximum(np.maximum(ax-1.05,np.abs(z-19.0)-1.2),8.15-y),.12)
w=smin(capsule(g,(2.0,6.2,17.4),(3.55,6.0,14.6),1.0,.72),capsule(g,(-2.0,6.2,17.4),(-3.55,6.0,14.6),1.0,.72),.1); w=smin(w,capsule(g,(-3,6.7,15.9),(3,6.7,15.9),.62),.4); w=smax(w,-smax(np.hypot(x*.98,np.maximum(z-12.1,0))-3.62,np.maximum(y-6.45,3-y),.05),.06)
toe=smin(toe,w,.3); afd=prism(2.6,3.2,4.25,10.8,14.6,.15)
# heel piece: slide, housing, jaw over the lug, lever
slide=prism(2.6,3.2,4.3,-29.5,-12.5,.15)
hs=smax(prism(2.75,4.0,9.6,-22.4,-15.7,.6),(y-9.4)*.8-(z+18.5)*.6-.9,.5); hs=smin(hs,smax(np.hypot(y-6.9,z+18.6)-2.75,ax-2.9,.35),.4)
jaw=smax(capsule(g,(-2.3,8.15,-15.6),(2.3,8.15,-15.6),1.0),-(z+17.0),.2); jaw=smax(jaw,-smax(np.hypot(x*.98,np.minimum(z+12.1,0))-3.62,np.maximum(y-7.5,3-y),.05),.05)
lv=smin(capsule(g,(0,9.0,-20.2),(0,10.4,-25.0),1.15,.85),capsule(g,(0,10.4,-25.0),(0,9.6,-28.6),.95,.55),.4); lv=smax(lv,ax-1.35,.3); arm=np.minimum(capsule(g,(1.7,8.6,-19.4),(1.2,10.2,-24.4),.42),capsule(g,(-1.7,8.6,-19.4),(-1.2,10.2,-24.4),.42))
heel=smin(smin(hs,jaw,.4),smin(lv,arm,.2),.15); heel=smax(heel,-np.maximum(np.maximum(ax-.75,np.abs(z+20.2)-1.1),-(y-9.0)),.1)
br=np.minimum(capsule(g,(3.65,3.9,-7.5),(3.9,4.9,-17.5),.27),capsule(g,(-3.65,3.9,-7.5),(-3.9,4.9,-17.5),.27)); br=np.minimum(br,np.minimum(capsule(g,(3.9,4.9,-17.5),(4.05,5.3,-20.2),.52,.42),capsule(g,(-3.9,4.9,-17.5),(-4.05,5.3,-20.2),.52,.42))); br=np.minimum(br,capsule(g,(-3.65,3.9,-7.5),(3.65,3.9,-7.5),.3)); pad=prism(2.4,3.3,4.3,-11.8,-6.6,.2)
fields=[plate,toe,afd,slide,heel,br,pad]; solid=np.minimum.reduce(np.broadcast_arrays(*fields)).astype(np.float32); lab=np.argmin(np.stack(np.broadcast_arrays(*fields)),0).astype(np.float32)
v,f=surface(g,solid); v,f=pieces(v,f,800); print('dense',len(v),len(f)); np.savez('binding_hi.npz',V=v,F=f,lab=np.rint(nd.map_coordinates(lab,((v-g.lo)/g.h).T,order=0)).astype(np.uint8))
