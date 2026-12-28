"""Colours, sheen and fine relief of the gear, painted on the solid shapes (cm)."""
import os, sys; sys.path.insert(0,'.'); import numpy as np
from PIL import Image,ImageDraw,ImageFont; from scipy import ndimage as nd
d=np.load('gear_tex.npz'); N=2048; PID=d['PID']; parts=[str(p) for p in d['parts']]; POS,NTS,NOR,AO,LAB=d['POS'].astype(float),d['NTS'].astype(float),d['NOR'],d['AO'].astype(float),d['LAB']; FONT=os.path.join(os.environ.get('RACER_FONTS') or os.path.join(os.path.dirname(os.path.abspath(__file__)),'../../node_modules/@fontsource/barlow-condensed/files'),'barlow-condensed-latin-%s.woff')
ok=PID>=0; okg=ok.reshape(N,N); PXC=1/15.25
lin=lambda h: np.array([((int(h[i:i+2],16)/255+.055)/1.055)**2.4 if int(h[i:i+2],16)>10 else int(h[i:i+2],16)/255/12.92 for i in (1,3,5)])
step=lambda v,w=.07: np.clip(.5+v/w,0,1); line=lambda v,w: np.clip((w/2+.035-np.abs(v))/.07,0,1)
rng=np.random.default_rng(5); K=rng.normal(size=(24,3)); PHI=rng.uniform(0,6.28,24)
def noise(p,size,seed=0,n=24):
    """smooth noise, about -1..1, wavelength size (cm)"""
    q=np.roll(K,seed,0)[:n]*2.6/size; s=np.zeros(len(p))
    for a,b in zip(q,PHI): s+=np.cos(p@a+b)
    return s/np.sqrt(n/2)*.6
def topo(p,size=9.,k=4.2,w=.12,seed=3):
    v=noise(p,size,seed)*k; e=.05; g=np.sqrt(sum(((noise(p+np.eye(3)[c]*e,size,seed)-v/k)*k/e)**2 for c in range(3))); return line((v-np.round(v))/np.maximum(g,.05),w)
def text(t,h,k=60,face='800-italic'):
    f=ImageFont.truetype(FONT%face,int(h*k/.70)); b=f.getbbox(t); im=Image.new('L',(b[2]-b[0]+8,b[3]-b[1]+8)); ImageDraw.Draw(im).text((4-b[0],4-b[1]),t,font=f,fill=255); return nd.gaussian_filter(np.asarray(im,float)/255,k*PXC*.35),k
def stamp(a,b,t,h,face='800-italic'): im,k=text(t,h,face=face); H,W=im.shape; return nd.map_coordinates(im,[H/2-b*k,W/2+a*k],order=1,cval=0)
def peak(a,b,h):
    q=lambda x0,w,t: t-b-np.abs(a-x0)*t/w; big=np.minimum(q(-.18*h,.78*h,h),b); small=np.minimum(q(.52*h,.52*h,.62*h),b); return np.maximum(step(np.where(np.abs(b-(.56*h-.35*np.abs(a+.18*h)))<.07*h,-9,big)*.75),step(np.minimum(small,np.abs(a+.18*h)-(h-b)*.78-.10*h)*.75))
RED,NAVY,WHITE,SKY,BLACK='#ff4a22','#13244f','#f3f5f7','#43b7e8','#0b0c0f'
def compose(P):
    C=np.zeros((N*N,3)); R=np.full(N*N,.5); M=np.zeros(N*N); H=np.zeros(N*N); red,navy,white,sky,shellc,shell2=[lin(P[k]) for k in ('warm','base','light','second','boot','boot2')]
    for i,n in enumerate(parts):
        m=np.where(PID==i)[0]; p,nn,l,ao=POS[m],NOR[m],LAB[m],AO[m]; x,y,z=p.T; ax=np.abs(x); c=np.zeros((len(m),3)); r=np.full(len(m),.5); mt=np.zeros(len(m)); h=np.zeros(len(m)); X=lambda k: d['x_'+n+'_'+k]
        def put(a,col,ro=None,me=None):
            a=np.clip(np.asarray(a,float),0,1); c[:]=c*(1-a[:,None])+np.asarray(col)*a[:,None]
            if ro is not None: r[:]=r*(1-a)+ro*a
            if me is not None: mt[:]=mt*(1-a)+me*a
        if n=='helmet':
            put(np.ones(len(m)),white,.16); f=(y-160.5)+3.4*np.sin((z+3)/6.5)-.10*(z-2)          # wave from the temple to the nape
            put(topo(p,8,3.6,.10)*.55,white*.62+navy*.18); put(step(-f),red,.16); put(step(-f)*topo(p,7,3.6,.11,5),red*.72); put(line(f-.45,.42),navy); put(line(f-1.15,.22),sky); put(step(-f-4.4-.12*z),navy)
            w=2.0+.10*(z+8); put(step(w-ax)*(y>163),navy); put(step(w-ax)*(y>163)*topo(p,6,3.6,.10,7),sky*.7); put(line(ax-w-.32,.34)*(y>163),red)
            put(step(peak(0*x+(z-3.2)*-np.sign(x)*1.,y-160.8,3.4)-.5,.4)*(ax>6)*(l==0),white)
            vent=X('vent')<.10; inn=(nn[:,0]*x+nn[:,1]*(y-163)+nn[:,2]*(z-1))<-2.; put((l==0)&(vent|(inn&(X('depth')>.25))),lin('#08090b'),.75)
            put(l==1,lin('#0d1016'),.82); ang=np.degrees(np.arctan2(x,z-1.0)); arcx=((ang+45)%90-45)*np.pi/180*11.2; a0=np.round(ang/90)*90; yy=y-np.interp(ang%360,[0,360],[0,0]); s1=l==1
            if s1.any():
                rr=np.hypot(x,z-1.0); mid=np.zeros(len(m)); b_=((ang[s1]+180)//6).astype(int); lo=np.array([y[s1][b_==q].min() if (b_==q).any() else 0 for q in range(61)]); hi=np.array([y[s1][b_==q].max() if (b_==q).any() else 0 for q in range(61)]); mid[s1]=((lo+hi)/2)[b_]; half=np.zeros(len(m)); half[s1]=((hi-lo)/2)[b_]
                for a_ in (0,95,-95,180): t=((ang-a_+180)%360-180)*np.pi/180*rr; put(s1*stamp(t,(y-mid),'ALPINE SKI PRO',1.55)*(np.abs(t)<8),white,.6)
                put(s1*line(np.abs(y-mid)-half+.42,.22),red); h+=s1*.012*np.sin(y*22)*np.sin((ang*rr*np.pi/180)*22)
            put(l==2,lin('#1a1b1e'),.45); put(l==3,lin('#0c0d10'),.32); put((l==3)*line(noise(p,4)*.6,.05)*0,white); put(l==4,lin('#0d0e11'),.8); h+=(l==4)*.012*np.sin((x+z)*20)
        elif n=='face':
            sk=lin('#c58f73'); blush=lin('#b4604e'); lip=lin('#a65a52'); put(np.ones(len(m)),sk,.52); g=lambda cx,cy,cz,s: np.exp(-((ax-cx)**2+(y-cy)**2+(z-cz)**2)/(2*s*s)); put(.55*g(5.4,158.6,11.5,2.4)+.65*g(0,160.6,17,1.3)+.35*g(0,152.2,14.5,1.9),blush)
            put(.16*(noise(p,1.1)+noise(p,.45,5)),blush*.7); beard=np.clip((158.6-y)/2.2,0,1)*np.clip((z-4)/3.,0,1)*(1-g(0,156.4,15.6,1.3)*.9); put(beard*(.22+.12*noise(p,.25,9)),lin('#5a4a45')); q=1-((x/2.75)**2+((y-156.45+.10*ax*0)/1.15)**2); lipm=np.clip(q*2.2,0,1)*(z>11); put(lipm*.85,lip,.38); put(lipm*line(y-156.5,.10),lip*.35)
            h+=.006*noise(p,.16,4)+.004*noise(p,.32,8); w=l==1; put(w,lin('#0c1120'),.86); rib=np.sin(np.arctan2(x,z-2)*7.2*6.5); h+=w*.022*rib; put(w*line(y-(151.6+.44*np.clip(8.5-z,0,17))+.55,.22),red)
        elif n=='glove':
            put(np.ones(len(m)),lin('#121419'),.52); h+=.010*noise(p,.42,2)+.006*noise(p,.2,6); t=X('t'); do=X('dors'); put((l==0)*step(-do-.2,.5)*.8,lin('#23262c'),.68); put(l==1,lin('#2a2e36'),.42); put(l==2,red,.28); q=l==2; put(q*step(noise(p,3.)*0-(X('raw')-1.02),.05)*0,white)
            cu=l==3; put(cu,navy,.5); put(cu*line(t-6.7,.5),red); put(cu*line(t-5.9,.22),white); put(cu*topo(p,6,3.6,.09),sky*.45); put(l==4,lin('#1b1d22'),.8); put(l==5,white,.5); put(l==6,lin('#16171a'),.82); h+=((l==4)|(l==6))*.010*np.sin(p@np.array([17.,13,11]))
            put((l==0)*step(do-1.2,.6)*line(noise(p,5.,3)*1.2,.16)*.0,red)
        elif n in('bootlow','bootcuff'):
            yy=y-4.4; put(np.ones(len(m)),shellc,.32); low=n=='bootlow'
            if low:
                f=yy-(5.0+1.7*np.sin((z+4)/5.2)); put(step(-f),shell2,.26); put(line(f-.4,.34),white); put(line(f-1.0,.18),sky); put(step(-f)*topo(p,6,3.6,.09),shell2*1.9+.01); put(step(2.35+.02*z-yy),lin('#0c0d10'),.55); put(((np.abs(z)>10.6)&(yy<1.95)&(nn[:,1]<-.4)),lin('#1c1d20'),.8)
            put(l==1,shellc,.32); put((l==1)*line(X('cuf')*0+y-14.9-.1*z,.0)*0,white); put(l==2,lin('#0d0e10'),.85); put(l==3,lin('#c9ccd1'),.30,1.); put(l==4,lin('#b7babf'),.32,1.); put(l==5,lin('#1a1b1e'),.42,.6); put(l==6,lin('#a9acb1'),.34,1.); put(l==7,lin('#111216'),.8)
        elif n=='binding':       # solids: binding.py
            along=lambda c: -np.sign(x)*(z-c); flank=np.abs(nn[:,0])>.6; house=(l==1)|(l==4); put(np.ones(len(m)),lin('#141518'),.46)
            put(l==0,lin('#1b1e24'),.40,.45); put((l==0)*topo(p,7,3.6,.09)*(nn[:,1]>.5),lin('#3a5b8c'),.36,.4)
            for c_ in (-15.6,9.): put((l==0)*flank*(ax>2.8)*stamp(along(c_),y-2.39,'ALPINE SKI PRO',.42),white*.8,.4,0.)
            f=np.where(l==1,y-5.35-.19*(z-20.4),y-7.0-.30*(z+19.5)); put(house,white,.22); put(house*step(-f),red,.22); put(house*line(f-.16,.20),navy); put(house*line(f-.44,.12),sky)
            put((l==4)*flank*stamp(along(-18.3),y-8.45,'ASP',.72),navy); put((l==1)*flank*stamp(along(18.4),y-6.75,'ASP',.72),navy); put((l==1)*(nn[:,1]>.45)*stamp(-x,z-22.3,'24',.85),navy)
            put(l==2,lin('#b4b8bd'),.30,1.); scale=(l==2)&(y>7.2); put(scale,lin('#f2c200'),.35,0.); put(scale*line(x,.16),lin('#c81e10'),.35,0.)
            put(l==3,lin('#8d9197'),.34,1.); put(l==5,lin('#8f9398'),.30,1.); put(l==6,lin('#0d0d0f'),.82); put(l==7,lin('#b9bdc3'),.26,1.); put(l==8,lin('#121316'),.50); put(l==9,red,.24); put(l==10,lin('#121316'),.55); put((l==10)*line(z+19.4,.5),red,.4)
        elif n=='grip':
            put(np.ones(len(m)),lin('#0e0f12'),.74); put(step(y-5.55),red,.34); put(step(-7.0-y),lin('#15171c'),.45); h+=.012*np.sin(y*26)*np.sin(np.arctan2(x,z)*26)*(np.abs(y)<4.8)
        elif n=='guard':
            put(l==0,white,.36); f=np.abs(x)-1.9-.35*np.sin(y*.55); put((l==0)*step(f),red,.36); put((l==0)*line(f+.32,.26),navy); put((l==0)*step(np.abs(y-.3)-5.6),navy,.38); put(l==1,lin('#101114'),.5)
        elif n=='shin':
            put(l==0,navy,.26); yy=y-28; f=np.abs((x-18.3)*.97+(y-28)*.10)-1.25; put((l==0)*step(-f),red,.24); put((l==0)*line(f-.22,.24),white); put((l==0)*step(f-.4)*topo(p,6,3.6,.10),sky*.6); put(l==1,lin('#0c0d0f'),.9); put(l==2,lin('#111216'),.85); put(l==3,lin('#24262b'),.4); h+=(l==2)*.012*np.sin(y*24)
        elif n=='chin': put(l==0,white,.2); put((l==0)*step(2.6-ax),red,.2); put((l==0)*line(ax-2.9,.26),navy); put(l==1,lin('#111216'),.4)
        else:
            put(np.ones(len(m)),lin('#0d1017'),.30,.35); b=lambda a,b_: step(np.minimum(-a-(-0) - (-0),0)*0+np.minimum(-a*-1*0+(-y)-a,b_+y)); put(b(11.5,38),red,.28,0.); put(line(y+38.6,.5),white,.3,0.); put(line(y+11.0,.4),white,.3,0.); put(b(39.4,41),sky,.3,0.); put(b(70,84)*(np.abs(((y*.5)%1)-.5)<.2),white*.8,.3,0.); put(step(-y-104.2),lin('#0b0b0d'),.6,0.); put(step(-y-110.2),lin('#b9bcc1'),.3,1.)
        # wear: dull and a little darker in the hollows, dry snow caught on the feet
        cav=np.clip((.80-ao)/.6,0,1); c*=(1-.38*cav)[:,None]; r+=.10*cav; r+=.03*noise(p,1.7,11)
        if n in('bootlow','bootcuff','binding'):       # a dust of dry snow: at the foot of things, in their hollows, none under the cuff
            up=np.clip(nn[:,1]*1.3+.45,0,1); deep=np.clip((.62-ao)*2.4,0,1); foot=np.clip((10.5-y)/6.5,0,1); drift=.5+.5*np.clip(.7*noise(p,2.6,2)+.5*noise(p,.8,7),-1,1); bare=np.clip(X('cuf')/.5,0,1) if n=='bootlow' else 1.
            q=up*bare*(.16+.34*foot+.62*deep)*(.45+.85*drift)*(.78 if n=='binding' else 1.); sn=np.clip((q+.13*noise(p,.24,9)+(.30 if n=='binding' else .14)*(rng.random(len(m))-.5)-.36)/.42,0,1)*.9; put(sn,lin('#e4ebf1'),.74,0.); h+=.02*sn
        C[m]=c; R[m]=np.clip(r,.08,.95); M[m]=mt; H[m]=h
    return C,R,M,H
idx=nd.distance_transform_edt(~okg,return_distances=False,return_indices=True); spread=lambda a: a.reshape(N,N,*a.shape[1:])[idx[0],idx[1]]
def srgb(g): return (np.where(g<=.0031308,g*12.92,1.055*np.maximum(g,1e-9)**(1/2.4)-.055)*255+.5).clip(0,255).astype(np.uint8)
A=dict(warm='#ff4a22',base='#13244f',light='#f3f5f7',second='#43b7e8',boot='#ff4319',boot2='#0f1d40'); B=dict(warm='#0c8fa6',base='#1a232c',light='#eef2f5',second='#f2a51f',boot='#f0f3f5',boot2='#0c8fa6')
for nme,pal in (('a',A),('b',B)):
    C,R,M,H=compose(pal); Image.fromarray(srgb(spread(C*(.86+.14*AO)[:,None]))).save('tex/gear_%s.png'%nme)
    if nme=='a':
        g=spread(H); pid=PID.reshape(N,N); ed=nd.distance_transform_edt(okg)<2.5; gx,gy=np.gradient(g,axis=1)/PXC,np.gradient(g,axis=0)/PXC; gx[ed]=gy[ed]=0; n=NTS.reshape(N,N,3).copy(); n/=np.maximum(n[...,2:],.2); n[...,0]-=np.clip(gx,-.6,.6); n[...,1]+=np.clip(gy,-.6,.6); w=np.clip((np.hypot(n[...,0],n[...,1])-.02)/.05,0,1); n[...,:2]*=(w*w*(3-2*w))[...,None]; n/=np.linalg.norm(n,axis=2,keepdims=True); n=n[idx[0],idx[1]]; Image.fromarray(np.clip(n*127.5+128,0,255).astype(np.uint8)).save('tex/gear_n.png')
        o=spread(np.stack([AO,R,M],1)); Image.fromarray(np.clip(o*255+.5,0,255).astype(np.uint8)).save('tex/gear_o.png')
a=Image.open('tex/gear_a.png').resize((900,900)); b=Image.open('tex/gear_n.png').resize((900,900)); c=Image.new('RGB',(1800,900)); c.paste(a,(0,0)); c.paste(b,(900,0)); c.save('tex/gsheet.jpg',quality=85)
