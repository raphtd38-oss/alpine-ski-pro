"""skipaint.py : colours of the skis, front and sole (invented design). Writes tex/ski_*.png."""
import os
"""Sheet of the race skis: u runs from the tail to the tip; top sheet (rows 0-255), sidewall (256-319, base edge first), base (320-511)."""
import sys; sys.path.insert(0,'.'); import numpy as np
from PIL import Image,ImageDraw,ImageFont; from scipy import ndimage as nd
FONT=os.path.join(os.environ.get('RACER_FONTS') or os.path.join(os.path.dirname(os.path.abspath(__file__)),'../../node_modules/@fontsource/barlow-condensed/files'),'barlow-condensed-latin-800-italic.woff')
W,H=4096,512; L=205.; pw,ph=W/L,256/7.6       # px per cm along and across
hexa=lambda h: np.array([int(h[i:i+2],16) for i in (1,3,5)],float)/255
def text(t,h,w):
    """mask of a lettering of h by w cm, reading along the ski"""
    f=ImageFont.truetype(FONT,400); b=f.getbbox(t); im=Image.new('L',(b[2]-b[0]+8,b[3]-b[1]+8)); ImageDraw.Draw(im).text((4-b[0],4-b[1]),t,font=f,fill=255); return np.asarray(im.resize((int(w*pw),int(h*ph)),Image.LANCZOS))/255.
def sheet(navy,main,light,sky):
    rng=np.random.default_rng(5); y,x=np.mgrid[0:256,0:W]; c=(x+.5)/pw; a=(y+.5)/ph-3.8; im=np.zeros((H,W,3)); im[:]=hexa(navy); rough=np.full((H,W),.34); metal=np.zeros((H,W))
    n=nd.gaussian_filter(rng.standard_normal((64,512)),6.5,mode="wrap"); n=nd.zoom(n/n.std(),(4,8),order=3)[:256,:W]; g=np.abs(((n*3.2)%1)-.5); w=np.clip((g-.44)/.03,0,1)*.42; top=im[:256]; top[:]=top*(1-w[...,None])+hexa(sky)*w[...,None]*.6+top*w[...,None]*.4
    def put(m,col): top[:]=top*(1-m[...,None])+hexa(col)*m[...,None]
    s=lambda d: np.clip(d*pw*.5+.5,0,1)
    sl=c+a*1.6                                            # slanted fields
    put(s(sl-177),main); put(s(28-sl),main); put(s(sl-174.6)*s(176-sl),light); put(s(sl-172)*s(173-sl),sky); put(s(sl-29.4)*s(30.8-sl),light); put(s(sl-32.4)*s(33.4-sl),sky)
    m=text('ALPINE SKI PRO',4.4,46); h_,w_=m.shape; o=np.zeros((256,W)); y0=128-h_//2
    for u in (121,37): x0=int(u*pw); o[y0:y0+h_,x0:x0+w_]=np.maximum(o[y0:y0+h_,x0:x0+w_],m)
    put(o,light)
    for k in range(5): d=(c-(182+k*2.6))+np.abs(a)*.9; put(s(d)*s(1.1-d),light if k%2 else navy)     # chevrons of the shovel
    edge=s(np.abs(a)-3.55); put(edge,'#0b0e16')
    r=np.arange(256,320); im[r]=hexa('#0d1119'); im[256:263]=(.62,.64,.67); metal[256:263]=1; rough[256:263]=.26; rough[263:320]=.5; im[296:304]=hexa(main)
    b=im[320:]; yb,xb=np.mgrid[0:192,0:W]; b[:]=(.035,.036,.04); st=nd.gaussian_filter1d(rng.standard_normal((192,W)),90,axis=1); b*=(1+.35*st/st.std()*.4)[...,None]; b[:8]=(.62,.64,.67); b[-8:]=(.62,.64,.67); metal[320:328]=metal[-8:]=1; rough[320:]=.42; rough[320:328]=rough[-8:]=.26
    m=text('ALPINE SKI PRO',3.6,60); m=np.asarray(Image.fromarray((m*255).astype(np.uint8)).resize((m.shape[1],110)))/255.; x0=int(120*pw); b[41:151,x0:x0+m.shape[1]]=b[41:151,x0:x0+m.shape[1]]*(1-m[...,None])+hexa(main)*m[...,None]
    return im,rough,metal
for k,cols in dict(a=('#13244f','#ff4a22','#f4f6f8','#7fd0ff'),b=('#0d6d78','#f4f6f8','#ffffff','#9fe6df')).items():
    im,r,m=sheet(*cols); Image.fromarray((np.clip(im,0,1)*255+.5).astype(np.uint8)).save(f'tex/ski_{k}.png')
    if k=='a': Image.fromarray((np.stack([np.ones_like(r),r,m],-1)*255+.5).astype(np.uint8)).resize((2048,256),Image.LANCZOS).save('tex/ski_o.png')
