"""helmet.py : helmet, goggles and strap over the head. Writes helmet_hi.npz and lens.npz."""
import sys,time; sys.path.insert(0,'.'); from vox import *
t0=time.time(); d=np.load('head.npz'); g=Grid((-13,146,-13),(13,181,25),.13); x,y,z=g.x,g.y,g.z; ax=np.abs(x)
head=mesh_sdf(g,d['V'],d['F'],3)
def ss(a,b,t): t=np.clip((t-a)/(b-a),0,1); return t*t*(3-2*t)
# --- shell: a rounded box of revolution, tapered below the ears
y0=165.; t=np.clip((y0-y)/11,0,1.6); a=10.95*(1-.15*t**2); zc=3.2; bf=13.15*(1-.05*t**2); bb=12.7*(1-.36*t**2.4); b=np.where(z>zc,bf,bb); n=2.25
r=((ax/a)**n+(np.abs(z-zc)/b)**n)**(1/n); up=np.clip((y-y0-.16*(3.2-z)*.5)/12.0,0,None); f=(r**2.3+up**2.15)**(1/2.2)-1
outer=dist(g,f.astype(np.float32)); print('shell',g.n,round(time.time()-t0,1),flush=True)
# two creases running back from the brow
cr=.17*np.exp(-((ax-(4.9-.05*(z-3)))/.38)**2)*ss(166,170,y)*ss(17,13,z)
outer=outer+cr
# --- face opening and lower edge
edge=np.interp(y.ravel(),[150,154.0,156,158.5,161,163.5,166,169],[2.0,6.4,8.9,10.3,10.9,11.6,12.3,12.6]).reshape(y.shape).astype(np.float32)
opening=smax(edge-z,y-(168.25+.35*np.clip(ax/9,0,1)**2),1.1)
low=np.interp(z.ravel(),[-12,-9,-6,-2,2,5,9],[160.0,158.8,157.5,156.1,154.7,154.0,154.6]).reshape(z.shape).astype(np.float32)-y
shell=smax(outer,-opening,.35); shell=smax(shell,low,1.4); hollow=smin(head-.12,outer+3.6 if False else head-.12,.1)
# vents: slots through the outer skin, front, crown and back
def slot(c,axis,l,w,depth):
    n=np.array(c,float)-np.array([0,163.,3.2]); n/=np.linalg.norm(n); u=np.array(axis,float); u-=u@n*n; u/=np.linalg.norm(u); v=np.cross(n,u); return box(g,c,(l,w,depth),min(w,.33),np.stack([u,v,n],1))
vents=g.full(9)
for s in (-1,1):
    for c,u,l,w in (((s*2.6,172.6,13.4),(s*.25,.5,-1),1.25,.34),((s*6.6,171.2,11.4),(s*.5,.6,-1),1.3,.34),((s*2.6,177.2,5.2),(0,0,1),1.7,.36),((s*2.6,176.4,-1.6),(0,-.3,-1),1.6,.36),((s*3.0,172.6,-7.0),(0,-1,-.5),1.3,.36),((s*7.4,172.6,-1.5),(0,-.2,-1),1.6,.32)):
        vents=np.minimum(vents,slot(c,u,l,w,1.1))
shell=smax(shell,-vents,.12)
# --- goggles: lens on a torus, frame and foam behind its outline
R,Rz,zc2,yc=9.55,17.,8.05,164.0; qx=np.arctan2(x,z-zc2); rad=np.sqrt(x*x+(z-zc2)**2)
def lens_r(y): return R-(Rz-np.sqrt(np.maximum(Rz**2-(y-yc)**2,1)))
arc=qx*R; top=168.5-.055*np.abs(arc)**1.35*.35-ss(8.3,11.4,np.abs(arc))*3.3; bot=158.55+2.35*np.exp(-(arc/1.75)**2)+ss(8.2,11.4,np.abs(arc))*3.6+.02*np.clip(np.abs(arc)-3,0,None)**1.6*.25
inside=smax(y-top,bot-y,1.6); inside=smax(inside,np.abs(arc)-10.9,1.2)      # <0 within the outline
depth=lens_r(y)-rad                                                       # >0 behind the lens
ring=smax(smax(inside-.15,-(inside+.95),.25),smax(-(depth+.28),depth-9,.2),.25)
frame=smax(ring,-(head-.02),.1); frame=np.maximum(frame,-(z-6.5)); frame=np.maximum(frame,-(outer-.0)*np.where(depth>1.4,1,-9)-(np.where(depth>1.4,0,9)))
# --- strap round the shell, and its clips
ys=163.6-.05*(z-10); band=smax(np.abs(outer-.12)-.12,np.abs(y-ys)-2.05,.08); band=np.maximum(band,z-12.6)
ribs=.035*np.cos((y-ys)*2*np.pi/.42)*(np.abs(y-ys)<1.9)
strap=band+ribs*(outer>.05)
clip=smax(np.abs(outer-.18)-.24,smax(np.abs(y-ys)-2.5,np.abs(z-11.9)-1.15,.3),.15)
# --- chin strap along the jaw
chin=smax(np.abs(head-.13)-.13,np.abs((y-150.4)*.60+(z-8.9)*.80)-.8,.08); chin=np.maximum(chin,y-158.)
hard=smin(shell,g.full(9),.01)
solid=np.maximum(np.minimum(np.minimum(shell,np.minimum(strap,clip)),np.minimum(frame,chin)),-(head-.1))
lab=np.argmin(np.stack([shell,strap,clip,frame,chin]),0).astype(np.uint8)
print('solids',round(time.time()-t0,1),flush=True)
v,f=surface(g,solid); v,f=pieces(v,f,3000); print('dense',len(v),len(f),round(time.time()-t0,1),flush=True)
np.savez('helmet_hi.npz',V=v,F=f,lab=np.rint(nd.map_coordinates(lab.astype(np.float32),((v-g.lo)/g.h).T,order=0)).astype(np.uint8),outer=g.at(outer,v),head=g.at(head,v),depth=g.at((depth*np.ones(g.n)).astype(np.float32),v),vent=g.at(vents,v),opening=g.at((opening*np.ones(g.n)).astype(np.float32),v),low=g.at((low*np.ones(g.n)).astype(np.float32),v))
# lens surface as a grid
A=np.linspace(-1,1,73); Bv=np.linspace(0,1,25); L=[]
for u in A:
    s=u*10.75; q=np.linspace(155,171,1600); tp=168.5-.055*np.abs(s)**1.35*.35-ss(8.3,11.4,np.abs(s))*3.3; bt=158.55+2.35*np.exp(-(s/1.75)**2)+ss(8.2,11.4,np.abs(s))*3.6+.02*np.clip(np.abs(s)-3,0,None)**1.6*.25
    tp-=.55; bt+=.55; m=(tp+bt)/2; hh=(tp-bt)/2; k=min(1,(10.75-abs(s))/1.0+.0); hh*=np.sqrt(max(0,1-(1-k)**2)) if k<1 else 1
    for w in Bv:
        yy=m+hh*(2*w-1); rr=lens_r(yy)-.02; th=s/R; L.append((rr*np.sin(th),yy,zc2+rr*np.cos(th)))
L=np.array(L); q=[]; W_=len(Bv)
for i in range(len(A)-1):
    for j in range(W_-1): a0=i*W_+j; q+=[(a0,a0+W_,a0+1),(a0+1,a0+W_,a0+W_+1)]
np.savez('lens.npz',V=L,F=np.array(q)); print('done',round(time.time()-t0,1))
