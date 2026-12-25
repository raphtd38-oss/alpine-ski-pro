"""gear.py : what winter people wear besides their clothes: boots, gloves, hats, neck warmers, glasses, helmets. Each piece: P, F, lab (materials of the piece)."""
import numpy as np; from field import *; from wear import joint, part, trim, tidy; from cloth import border
def mesh(g,f,labs=None,relax=5):
    P,Q=nets(g,f,relax); F=tri(Q); l=np.zeros(len(P),int) if labs is None else np.stack([g.at(q.astype(np.float32),P) for q in labs],1).argmin(1); return P,F,l
def frame(b,s):
    """foot: its place on the ground, the way it points, its size"""
    a,t=joint(b,s+' Foot'),joint(b,s+' Toe0'); u=(t-a)*[1,0,1]; L=np.linalg.norm(u); u/=L; return np.array([a[0],0,a[2]]),np.stack([np.cross([0,1.,0],u),[0,1.,0],u],1),L/.137
def boot(b,s,kind='snow',h=.0035,high=.235):
    """a winter boot: sole with its tread, rounded toe, soft shaft; in the frame of the foot, then in space"""
    o,R,k=frame(b,s); sg=1 if s=='L' else -1; g=Grid([-.075,-.045,-.12],[.075,high+.02,.235],h); x=g.x*sg-.004; full=lambda q:np.broadcast_to(q,g.n).astype(np.float32)
    zc=.045; hw=np.interp(g.z,[-.09,-.05,.02,.10,.16,.205],[.030,.037,.0385,.047,.045,.030]); mid=np.interp(g.z,[-.09,.02,.12,.2],[0,0,.004,-.004])
    foot=lambda grow: np.sqrt(np.maximum(np.abs(x-mid)/(hw+grow),0)**3+np.maximum(np.abs(g.z-.055)/(.145+grow),0)**5)-1
    out=foot(.0)*.045; low=foot(.006)*.045
    topz=np.interp(g.z,[-.09,-.02,.05,.10,.15,.205],[.13,.13,.105,.082,.070,.045]); dome=np.sqrt(np.maximum(out+.03,0)**2+np.maximum(g.y-(topz-.03),0)**2)-.03; up=np.maximum(dome,-(g.y+.002))
    kn=((joint(b,s+' Calf')-o)@R)/k; zt=-.022+(kn[2]+0.)*(high-.10)/(kn[1]-.10); shaft=seg(g,[0,.05,-.016],[0,high+.02,zt],.050,.056); shaft=np.maximum(shaft,g.y-high); f=union(up,shaft,.035); f=np.maximum(f,-(g.y+.004))
    cuff=np.maximum(np.maximum(shaft-.004,high-.045-g.y),g.y-high-.004); cap=np.maximum(np.maximum(out-.003,g.y-.028),-(g.y+.0)); toe=np.maximum(dome-.0028,-(g.z-.125)-(g.y-.03)*.4); f1=np.minimum(f,np.minimum(smooth(full(cuff),h,.003),toe))
    lug=np.where((np.sin(g.z*2*np.pi/.022)>-.2),0,.006); sole=np.maximum(np.maximum(low,g.y-.006),-(g.y+.030-lug)); arch=np.maximum(-(np.abs(g.z-.012)-.016),0); sole=np.maximum(sole,-(g.y+.030-.010*(np.abs(g.z-.015)<.022)))
    eye=np.abs(g.z-(.060-.55*(g.y-.06)))-.02; lace=np.full(g.n,1.,np.float32)
    for i in range(5): y=.085+.026*i; z=np.interp(y,[.08,.11,.14,.2],[.083,.052,.036,.034]); lace=np.minimum(lace,seg(g,[-.026,y,z],[.026,y+.004,z],.0032,.0032))
    fs=smooth(full(sole),h,.0012); allf=np.minimum(np.minimum(f1,fs),lace); P,F,l=mesh(g,allf.astype(np.float32),[full(f),fs,full(cuff),full(toe),lace]); P=P*k; return P@R.T+o,F,l
def glove(b,s,Q,Pb,h=.0026,thick=.0055,mitt=False):
    """the hand as it is held, under padded leather, and the cuff that goes in the sleeve. Returned in space, already posed"""
    names=[s+' Hand']+[x[6:] for x in b.bones if x.startswith('Bip01 '+s+' Finger')]; T=part(b,names,least=.45); V=b.skin(Q,Pb); u=np.unique(T); lo,hi=V[u].min(0)-.03,V[u].max(0)+.03; a=Pb[b.ix['Bip01 '+s+' Forearm']]; w=Pb[b.ix['Bip01 '+s+' Hand']]; d=(w-a)/np.linalg.norm(w-a); lo=np.minimum(lo,w-d*.07-.055); hi=np.maximum(hi,w-d*.07+.055); g=Grid(lo,hi,h); f=solid(g,V,T,h*1.6); f=closing(f,h,.0035 if not mitt else .014)-thick; k=joint(b,'Head')[1]/1.587
    c=seg(g,w-d*.075*k,w+d*.012*k,.041*k,.034*k); f=union(f,c,.012); f=smooth(f,h,.0022); band=np.maximum(c-.003,np.abs((g.x-w[0])*d[0]+(g.y-w[1])*d[1]+(g.z-w[2])*d[2]+.004)-.012); f2=np.minimum(f,smooth(np.broadcast_to(band,g.n).astype(np.float32),h,.002)); return mesh(g,f2,[f,np.broadcast_to(band,g.n)])
def headfaces(b): return b.F[b.mat==[i for i,m in enumerate(b.mats) if 'head' in m][0]]
def skull(b,h=.004,pad=.05):
    T=headfaces(b); V=b.V; u=np.unique(T); e=joint(b,'Head'); lo=V[u].min(0)-pad; hi=V[u].max(0)+pad; lo[1]=e[1]-.05; g=Grid(lo,hi,h); return g,solid(g,V,b.F,h*1.6)
def beanie(b,low=-.006,cuff=.052,thick=.006,slouch=.014,pompom=0.,tilt=.34,h=.004):
    """a knitted cap with its edge turned up"""
    g,f=skull(b); k=joint(b,'Head')[1]/1.587; k=k**.35; eye=(joint(b,'LEye')+joint(b,'REye'))/2; c=np.array([0,eye[1]+.045*k,eye[2]-.095*k]); r=nd_open(f,g.h,.016); q0=np.sqrt((g.x/(.083*k))**2+((g.y-eye[1]-.020*k)/(.114*k))**2+((g.z-eye[2]+.088*k)/(.108*k))**2); r=np.maximum(r,((q0-1)*.090*k).astype(np.float32)); f=closing(r,g.h,.05); f=smooth(f,g.h,.006)
    top=g.y-c[1]; f=f-(thick+slouch*np.clip((top-.03)/.09,0,1)**1.5); f=smooth(f.astype(np.float32),g.h,.004)
    pl=(g.y-(eye[1]+.030*k+low))-tilt*(g.z-eye[2]); body=np.maximum(f,-pl); band=np.maximum(np.abs(f-.0010)-.0045,np.abs(pl-cuff/2)-cuff/2); band=smooth(np.broadcast_to(band,g.n).astype(np.float32),g.h,.0028)-.0012
    a=[body,band]; q=np.minimum(body,band)
    if pompom:
        t=np.argmax((f<0)[g.n[0]//2,::-1,int((c[2]-.02-g.lo[2])/g.h)]); y=g.lo[1]+g.h*(g.n[1]-1-t); p=ball(g,[0,y+pompom*.72,c[2]-.02],pompom)
        if y+pompom*1.8>g.lo[1]+g.h*g.n[1]: G=Grid(g.lo,[g.lo[0]+g.h*(g.n[0]-1),y+pompom*2+.01,g.lo[2]+g.h*(g.n[2]-1)],g.h); pad=G.n[1]-g.n[1]; a=[np.pad(np.broadcast_to(z,g.n),((0,0),(0,pad),(0,0)),constant_values=.05) for z in a]; g=G; p=ball(g,[0,y+pompom*.72,c[2]-.02],pompom)
        a.append(np.broadcast_to(p,g.n))
    q=np.minimum.reduce(a).astype(np.float32); P,F,l=mesh(g,q,a); return P,F,l,dict(plane=lambda p:(p[:,1]-(eye[1]+.030*k+low))-tilt*(p[:,2]-eye[2]))
def nd_open(f,h,R): a=edt(f<0,h)+R; return edt(a<0,h)-R
def buff(b,h=.004,top=.0,r=.072):
    """a neck warmer, from under the collar to under the chin"""
    k=joint(b,'Head')[1]/1.587; n0,n1=joint(b,'Neck'),joint(b,'Head'); u=(n1-n0)/np.linalg.norm(n1-n0); a=n0-u*.05*k+[0,0,.004]; e=n1+u*(.018+top)*k+np.array([0,0,.012*k]); g=Grid(np.minimum(a,e)-.12,np.maximum(a,e)+.12,h); f=seg(g,a,e,(r+.008)*k,r*k); t=(g.x-a[0])*u[0]+(g.y-a[1])*u[1]+(g.z-a[2])*u[2]; ang=np.arctan2(g.x,g.z-a[2]); f=f+.0035*np.sin(t*230+2.2*np.sin(ang*2+1)+1.3*np.sin(ang*3))*np.clip((t-.02)/.03,0,1); end=np.linalg.norm(e-a); f=np.maximum(f,t-end); return mesh(g,smooth(np.broadcast_to(f,g.n).astype(np.float32),h,.0025))
def glasses(b,wrap=1.05,drop=.0,size=1.):
    """sports glasses: one curved lens each side, a bar above, arms to the ears"""
    L,R=joint(b,'LEye'),joint(b,'REye'); e=(L+R)/2; k=np.linalg.norm(L-R)/.064; T=headfaces(b); sc=scene(b.V,T); n=49; m=11; ph=np.linspace(-wrap,wrap,n); c=e+np.array([0,0,-.075*k]); P=[]; lab=[]
    top=lambda a:.017-.004*(a/wrap)**2-.006*np.clip(np.abs(a)/wrap-.7,0,1); bot=lambda a:np.where(np.abs(a)<.16,-.004-.018*(np.abs(a)/.16)**1.3,-.022+.017*np.clip((np.abs(a)-.55)/(wrap-.55),0,1)**1.6)
    r=.108; pts=np.zeros((n,m,3))
    for i,a in enumerate(ph):
        for j,t in enumerate(np.linspace(0,1,m)): y=(top(a)*(1-t)+bot(a)*t)*k*size; pts[i,j]=c+np.array([np.sin(a)*r*.86,0,np.cos(a)*r])*k+np.array([0,y-drop+.002,-.10*abs(y)**1.2])
    # pushed clear of the face
    d=np.array([[np.sin(a),0,np.cos(a)] for a in ph]); ray=np.concatenate([np.repeat(c[None],n*m,0)+np.c_[np.zeros(n*m),pts[...,1].ravel()-c[1],np.zeros(n*m)],np.repeat(d,m,0)],1).astype(np.float32); hit=sc.cast_rays(o3d.core.Tensor(ray))['t_hit'].numpy().reshape(n,m); hit=np.where(np.isfinite(hit),hit,0); rad=np.linalg.norm((pts-c)[...,[0,2]],axis=2); need=(hit+.004-rad).max(1); need=np.maximum(np.convolve(np.pad(need,4,'edge'),np.ones(9)/9,'valid'),0)*(np.abs(ph)>.25)
    pts+=d[:,None,:]*need[:,None,None]; F=[]; V=pts.reshape(-1,3)
    ix=np.arange(n*m).reshape(n,m); q=np.stack([ix[:-1,:-1],ix[:-1,1:],ix[1:,1:],ix[1:,:-1]],-1).reshape(-1,4); F=tri(q); inner=V-np.repeat(d,m,0)*.0022; F2=F[:,::-1]+len(V); ring=np.r_[ix[:,0],ix[-1,1:],ix[::-1,-1][1:],ix[0,::-1][1:-1]]; rr=np.r_[ring[1:],ring[0]]; side=np.vstack([np.c_[ring,rr,rr+len(V)],np.c_[ring,rr+len(V),ring+len(V)]]); P=[np.vstack([V,inner])]; FF=[np.vstack([F,F2,side])]; lab=[np.zeros(2*len(V),int)]; at=2*len(V)
    ears=np.array([.074*k,e[1]-.004,e[2]-.085*k])
    for sg,i in ((1,n-1),(-1,0)):
        a=pts[i,2]; z=ears*[sg,1,1]; path=[a,a*.6+z*.4+np.array([sg*.004,0,0]),z,z+np.array([-sg*.004,-.022,-.018])*k]; path=np.array(path); w=np.array([.0045,.0035,.003,.0025]); 
        for j,(p,ww) in enumerate(zip(path,w)): P.append(np.array([p+[sg*.0012,ww,0],p+[sg*.0012,-ww,0],p+[-sg*.0012,-ww,0],p+[-sg*.0012,ww,0]])); lab.append(np.ones(4,int))
        f=[]
        for j in range(3): o=at+4*j; f+=[[o+q,o+(q+1)%4,o+4+(q+1)%4] for q in range(4)]+[[o+q,o+4+(q+1)%4,o+4+q] for q in range(4)]
        f=np.array(f+[[at,at+1,at+2],[at,at+2,at+3],[at+12,at+14,at+13],[at+12,at+15,at+14]]); FF.append(f if sg<0 else f[:,::-1]); at+=16
    return np.vstack(P),np.vstack(FF),np.concatenate(lab)
def smile(b,**k):
    """the face with these expressions, 0 to 1"""
    V=b.V.copy()
    for n,a in k.items():
        for q in [x for x in b.keys if x.split('_',2)[-1]==n or x.endswith(n)]: V+=a*b.keys[q]
    return V
