"""suitpaint.py : colours, sheen and relief of the two suits. Writes tex/suit_*.png."""
import os
"""Cut and colours of the suit, drawn from the standing shape so that every line runs across the seams of the texture."""
import sys; sys.path.insert(0,'.'); import numpy as np
from PIL import Image,ImageDraw,ImageFont; from scipy import ndimage as nd
d=np.load('texel.npz'); ok=d['ok']; PT=d['P'].astype(float); N=len(ok); at=np.load('texel_at.npz'); fo=np.load('folds.npz'); P=fo['r0'].astype(float); Fd=fo['F']; nd_=len(P)
from scipy.sparse import coo_matrix,diags
e=np.vstack([Fd[:,[0,1]],Fd[:,[1,2]],Fd[:,[2,0]]]); L=coo_matrix((np.ones(len(e)*2),(np.r_[e[:,0],e[:,1]],np.r_[e[:,1],e[:,0]])),shape=(nd_,nd_)).tocsr(); L.data[:]=1; L=(diags(1/np.asarray(L.sum(1)).ravel())@L).tocsr()
def soft(v,n=160):
    v=np.asarray(v,float).copy()
    for _ in range(n): v=L@v
    return v
tex=lambda v: (np.asarray(v,float)[at['f']]*at['c']).sum(1)   # points of the cloth -> texels
side=float(np.load('suit_uv.npz')['side']); PX=side/N; names=[str(n) for n in np.load('suit_uv.npz')['names']]; k=np.load('suit_fit.npz'); J={str(n):v for n,v in zip(k['names'],k['J0'])}
isl=d['isl']; kt=np.array([dict(t=0,l=1,a=2,c=2)[n[0]] for n in names])[isl]; kind=np.zeros(nd_,int); [np.maximum.at(kind,at['f'][:,c],np.where(kt==1,1,np.where(kt==2,2,0))) for c in range(3)]; x,y,z=P.T; sx=np.sign(x); ax=np.abs(x); Q=np.stack([ax,y,z],1)
FONT=os.path.join(os.environ.get('RACER_FONTS') or os.path.join(os.path.dirname(os.path.abspath(__file__)),'../../node_modules/@fontsource/barlow-condensed/files'),'barlow-condensed-latin-%s.woff')
step=lambda v,w=PX: np.clip(.5+v/w,0,1)                 # v in cm, positive inside
line=lambda v,w: np.clip((w/2+PX/2-np.abs(v))/PX,0,1)   # a line of w cm along v = 0
def grid(v,fill=0.): g=np.full((N,N),fill,float); g[ok]=v; return g
idx=nd.distance_transform_edt(~ok,return_distances=False,return_indices=True)
def spread(g): return g[idx[0],idx[1]]
def limb(pts,front):
    """distance along a limb, angle round it (0 = front, 90 = outside), radius"""
    s=np.zeros(len(Q)); C=np.zeros_like(Q); best=np.full(len(Q),1e9); D=np.zeros_like(Q); L=0
    for a,b in zip(pts[:-1],pts[1:]):
        u=(b-a); l=np.linalg.norm(u); u=u/l; t=(Q-a)@u; tt=np.clip(t,-30 if L==0 else 0,l if b is not pts[-1] else l+20); c=a+tt[:,None]*u; e=np.linalg.norm(Q-c,axis=1); m=e<best; best[m]=e[m]; s[m]=L+tt[m]; C[m]=c[m]; D[m]=u; L+=l
    f=front-(D@front)[:,None]*D; f/=np.linalg.norm(f,axis=1,keepdims=True); o=np.cross(D,f); o*=np.sign(o[:,:1]+1e-9) if abs(front[2])>.5 else 1; r=Q-C; return s,np.degrees(np.arctan2((r*o).sum(1),(r*f).sum(1))),np.linalg.norm(r,axis=1)
Ls,Lp,Lr=limb([J['thighL'],J['shinL'],J['footL']],np.array([0,0,1.])); As,Ap,Ar=limb([J['armL'],J['foreL'],J['handL']],np.array([.74,.67,0.]))
leg,arm,tor=kind==1,kind==2,kind==0
rng=np.random.default_rng(11); W_=rng.normal(size=(26,3))*np.array([.055,.042,.055])*1.55; ph=rng.uniform(0,6.28,26); am=1/np.sqrt(26/2)
relief=np.zeros(len(PT))
for w0,p0 in zip(W_,ph): relief+=np.cos(PT@w0+p0)*am+.35*np.cos(PT@(w0*2.3)+p0*1.7)*am
jx=[spread(grid(PT[:,c])) for c in range(3)]; lx=np.sqrt(sum(np.gradient(j,axis=1)**2 for j in jx)); ly=np.sqrt(sum(np.gradient(j,axis=0)**2 for j in jx))
def pergrad(v):
    """v in units per cm of cloth, from its slope over the texels"""
    g=spread(grid(v)); s=np.hypot(np.gradient(g,axis=1)/np.maximum(lx,PX*.3),np.gradient(g,axis=0)/np.maximum(ly,PX*.3)); return np.maximum(nd.median_filter(s,3)[ok],1e-4)
lv=relief*5.2; iso=(lv-np.round(lv))/pergrad(lv); topo=line(iso,.16)
lv5=lv/5; major=line((lv5-np.round(lv5))/pergrad(lv5),.30); topo=np.maximum(topo*.75,major)
# ---- panels (cm, positive inside)
arc=lambda p,c,r: ((p-c+180)%360-180)*np.pi/180*r
hipdrop=np.clip((92-y)/30,0,1)
# outside of the leg: starts as a point at the waist, widens over the thigh, sweeps behind the knee and comes round the calf
s=np.where(leg,Ls,np.clip(89-y,-30,10)); cen=np.interp(s,[-22,-8,10,30,45,60,76],[84,86,88,98,112,100,72]); hw=np.interp(s,[-24,-12,4,22,42,58,76],[-2,3.2,6.4,8.2,6.6,7.0,8.6])
torphi=np.degrees(np.arctan2(ax,z+3.0)); rr=np.where(leg,Lr,np.hypot(ax,z+3)); pp=np.where(leg,Lp,torphi); u=arc(pp,cen,rr); sweep=np.where(arm,-9,hw-np.abs(u)); lead=u+hw  # lead: distance from the front edge
# sleeves: colour over the top of the arm, from the collar to the glove
top=np.interp(As,[-8,6,24,44],[9.5,7.2,5.6,4.6]); sleeve=np.where(arm,top-np.abs(arc(Ap,-6,Ar)),-9)
yoke=np.where(tor,(y-(136.5-.10*(ax-6)**1.0-np.where(z<-2,2.0,0)))*.9,-9); yoke=np.where(tor&(ax>15),np.maximum(yoke,top.max()*0+(y-(133.5-(ax-15)*.55))*.8),yoke)
warm=np.maximum.reduce([sweep,sleeve,yoke]); sharp=(sweep,sleeve)

# dark stretch panels: crotch, inside of the thighs, under the arms, back of the knee
inner=np.where(leg,np.interp(Ls,[-6,4,20,34,45,62],[7.4,6.6,4.0,1.2,-1.5,-6])-np.abs(arc(Lp,-95,Lr)),np.where(tor,(86.5-y)*.9-np.maximum(ax-8,0)*.6,np.interp(As,[-4,3,8,16,30],[-9,3,5.0,2.5,-3])-np.abs(arc(Ap,174,Ar))))
knee=np.where(leg,4.6-np.hypot(arc(Lp,180,Lr)*.8,(Ls-44.6)*.75),-9); dark=np.maximum(inner,knee)
from scipy.spatial import cKDTree
E_=np.unique(np.sort(e,1),axis=0)
def cm(v,far=4.):
    """signed distance on the cloth (cm) to the line where v, given at its points, is zero"""
    a,b=v[E_[:,0]],v[E_[:,1]]; m=(a>0)!=(b>0); t=(a[m]/(a[m]-b[m]))[:,None]; C=P[E_[m,0]]*(1-t)+P[E_[m,1]]*t; w=tex(v); out=np.sign(w)*far; dd,i=cKDTree(C).query(PT,k=2,distance_upper_bound=far,workers=4); q=np.isfinite(dd[:,1])
    A,B=C[i[q,0]],C[i[q,1]]; u=B-A; l=np.maximum((u*u).sum(1),1e-9); k_=((PT[q]-A)*u).sum(1)/l; D=np.linalg.norm(PT[q]-A-np.clip(k_,-1,2)[:,None]*u,axis=1); out[q]=np.sign(w[q]+1e-12)*D; return out
collar=np.where(tor&(ax<11.5),y-(143.5+7.4-.30*(z-.7))+3.4-np.maximum(ax-8.5,0)*2.5,-9)
warm=cm(soft(np.clip(warm,-9,9))); dark=cm(soft(np.clip(dark,-9,9))); collar=cm(soft(np.clip(collar,-9,9),30))
La,Lb=tex(soft(np.where(leg,Ls,0),60)),tex(soft(np.where(leg,arc(Lp,cen,Lr),0),60)); Aa,Ab=tex(soft(np.where(arm,As,0),60)),tex(soft(np.where(arm,arc(Ap,-6,Ar),0),60)); back=tex(np.where(tor&(z<0)&(y>93)&(y<150),1.,0)); inseam=tex(np.where(leg,arc(Lp,-95,Lr),50)); flank=tex(np.where(tor,arc(torphi,92,np.hypot(ax,z+3)),50)); T_,LG,AR=kt==0,kt==1,kt==2; X_,Y_=PT[:,0],PT[:,1]; sx=np.sign(X_)
# ---- lettering down the outside of the thigh and on the upper arm
def text(t,h,face='800-italic',k=40):
    f=ImageFont.truetype(FONT%face,int(h*k/.70)); b=f.getbbox(t); im=Image.new('L',(b[2]-b[0]+8,b[3]-b[1]+8)); ImageDraw.Draw(im).text((4-b[0],4-b[1]),t,font=f,fill=255); return np.asarray(im,float)/255,k
def stamp(a,b,t,h,**kw):
    """a runs along the lettering (cm from its middle), b up"""
    im,k_=text(t,h,**kw); im=nd.gaussian_filter(im,k_*PX*.35); H_,W=im.shape; return nd.map_coordinates(im,[H_/2-b*k_,W/2+a*k_],order=1,cval=0)
word=np.where(LG&(tex(np.where(leg,np.cos(np.radians(Lp-cen)),0))>.35),stamp(-sx*(La-23.5),-Lb,'ALPINE SKI PRO',4.3),0)
def peak(a,b,h):
    """mark of the race: two summits, h cm high"""
    q=lambda x0,w,t: t-b-np.abs(a-x0)*t/w; big=np.minimum(q(-.18*h,.78*h,h),b); small=np.minimum(q(.52*h,.52*h,.62*h),b); cut=.16*h-np.abs(b-(.56*h-.35*np.abs(a+.18*h))); return np.maximum(step(np.where(cut>.09*h,-9,big)*.75),step((np.minimum(small,np.abs(a+.18*h)*1-(h-b)*.78-.10*h))*.75))
mark=np.where(AR&(tex(np.where(arm,np.cos(np.radians(Ap+6)),0))>.5),peak(Ab*-sx,-(Aa-17.5),4.2),0)
# ---- seams, as a height (cm)
def seam(v,on): return np.where(on,np.exp(-(v/.10)**2)*-.035+np.exp(-((np.abs(v)-.28)/.10)**2)*.022,0)
H=np.zeros(len(PT))
for v,on in ((dark,dark>-1),(warm,np.ones(len(PT),bool)),(X_,back>.5),(flank,T_&(Y_>100)&(Y_<128)),(collar,T_)): H=H+seam(v,on)
hx=spread(grid(H)); edge=nd.distance_transform_edt(ok)[ok]<2.5; du=(np.gradient(hx,axis=1)/np.maximum(lx,PX*.4))[ok]; dv=(np.gradient(hx,axis=0)/np.maximum(ly,PX*.4))[ok]
n=d['n'].astype(float).copy(); n/=np.maximum(n[:,2:],.25); sl=np.hypot(n[:,0],n[:,1]); n[:,:2]*=(.62*np.tanh(sl/.62)/np.maximum(sl,1e-6))[:,None]; n[:,2]=1; du[edge]=dv[edge]=0; n[:,0]-=np.clip(du,-.5,.5); n[:,1]+=np.clip(dv,-.5,.5); n/=np.linalg.norm(n,axis=1,keepdims=True)
seamdark=np.clip(-H/.035,0,1)
lin=lambda h: np.array([((int(h[i:i+2],16)/255+.055)/1.055)**2.4 if int(h[i:i+2],16)>10 else int(h[i:i+2],16)/255/12.92 for i in (1,3,5)])
def paint(base,topoc,warmc,warmtopo,darkc,pipe,second,wordc,collarc):
    C=np.tile(lin(base),(len(PT),1)); mix=lambda C,c,a: C*(1-a[:,None])+lin(c)*a[:,None]
    C=mix(C,topoc,topo); D=mix(np.tile(lin(warmc),(len(PT),1)),warmtopo,topo*.9); a=step(warm)[:,None]; C=C*(1-a)+D*a
    C=mix(C,second,line(warm+1.5,.5)); C=mix(C,pipe,line(warm+.1,.75)); C=mix(C,darkc,step(dark)); C=mix(C,wordc,word); C=mix(C,wordc,mark); C=mix(C,collarc,step(collar)); C=mix(C,pipe,line(collar+.0,.5))
    var=1+.05*(nd.gaussian_filter(rng.normal(size=(N,N)),1.2)*4.2)[ok]*.5; C=C*var[:,None]
    lum=np.clip((d['st']-1.05),0,.5)[:,None]; C=C*(1+.28*lum)+.012*lum; C*=(1-.45*seamdark)[:,None]; C*=(.80+.20*d['ao'])[:,None]; return np.clip(C,0,1)
def save(C,f,q=92): g=np.zeros((N,N,3)); g[ok]=C; g=g[idx[0],idx[1]]; s=np.where(g<=.0031308,g*12.92,1.055*np.maximum(g,1e-9)**(1/2.4)-.055); Image.fromarray((s*255+.5).astype(np.uint8)).save(f)
save(paint('#13244f','#27468c','#ff4a22','#e23a14','#0a1226','#ffffff','#43b7e8','#ffffff','#0a1226'),'tex/suit_a.png'); save(paint('#e9eef3','#c3d0dc','#0c8fa6','#0a7d92','#d2dae2','#12202b','#f2a51f','#ffffff','#1a232c'),'tex/suit_b.png')
g=np.zeros((N,N,3)); g[...,2]=1; g[ok]=n; g=g[idx[0],idx[1]]; Image.fromarray(np.clip(g*127.5+128,0,255).astype(np.uint8)).save('tex/suit_n.png')
rough=.60+.06*step(dark)+.03*(nd.gaussian_filter(rng.normal(size=(N,N)),1.0)*3.5)[ok]+.12*seamdark; o=np.zeros((N,N,3)); o[ok]=np.stack([d['ao'],np.clip(rough,.2,.9),0*rough],1); o=o[idx[0],idx[1]]; Image.fromarray(np.clip(o*255+.5,0,255).astype(np.uint8)).save('tex/suit_o.png')
a=Image.open('tex/suit_a.png').resize((900,900)); b=Image.open('tex/suit_n.png').resize((900,900)); c=Image.new('RGB',(1800,900)); c.paste(a,(0,0)); c.paste(b,(900,0)); c.save('tex/sheet.jpg',quality=85)
