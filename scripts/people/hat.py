"""hat.py : a knitted cap, modelled as a net around the head: ways around by heights along the wool. The same net, coarse, is the light model; both share their picture."""
import numpy as np; from gear import *; from paint import noise,line,step
TAU=2*np.pi
def under(b,k,eye):
    """the skull with the hair pressed down"""
    g,f=skull(b); r=nd_open(f,g.h,.016); q0=np.sqrt((g.x/(.083*k))**2+((g.y-eye[1]-.020*k)/(.114*k))**2+((g.z-eye[2]+.088*k)/(.108*k))**2); r=np.maximum(r,((q0-1)*.090*k).astype(np.float32)); f=closing(r,g.h,.05); return g,smooth(f,g.h,.006)
class Net:
    """places on the cap: way around (radians, 0 in front), metres of wool up from the edge, metres off the head"""
    def __init__(s,b,low=-.006,tilt=.34,n=144,m=90):
        k=s.k=(joint(b,'Head')[1]/1.587)**.35; eye=s.eye=(joint(b,'LEye')+joint(b,'REye'))/2; g,f=s.under=under(b,k,eye); c=s.c=np.array([0,eye[1]+.045*k,eye[2]-.095*k]); a=np.arange(n)*TAU/n; e=np.radians(np.linspace(-55,90,m)); d=np.stack([np.sin(a)[:,None]*np.cos(e),np.broadcast_to(np.sin(e),(n,m)),np.cos(a)[:,None]*np.cos(e)],-1); t=np.linspace(.03,.21,121); v=g.at(f,(c+d[:,:,None]*t[:,None]).reshape(-1,3)).reshape(n,m,-1); i=np.minimum((len(t)-1)-np.argmax(v[...,::-1]<0,axis=2),len(t)-2); v0=np.take_along_axis(v,i[...,None],2)[...,0]; v1=np.take_along_axis(v,i[...,None]+1,2)[...,0]; r=t[i]+(t[1]-t[0])*np.clip(-v0/np.where(np.abs(v1-v0)<1e-9,1e-9,v1-v0),0,1)
        # as seen from the crown, one radius: then wool lies smooth on it
        r[:,-1]=r[:,-1].mean(); r=nd.gaussian_filter(np.concatenate([r,r[np.arange(n)-n//2][:,::-1][:,1:]],1),(2.4,2.2),mode=('wrap','nearest'))[:,:m]; X=c+d*r[...,None]; plane=lambda p:(p[...,1]-(eye[1]+.030*k+low))-tilt*(p[...,2]-eye[2]); s.plane=plane; h=plane(X); z=np.array([np.interp(0,h[i],e) if (np.diff(h[i])>0).all() else e[np.argmax(h[i]>=0)] for i in range(n)]); z=nd.gaussian_filter1d(z,2.,mode='wrap'); q=np.linspace(0,1,m); s.X=np.array([[np.interp(z[i]+(np.pi/2-z[i])*q,e,X[i,:,j]) for j in range(3)] for i in range(n)]).transpose(0,2,1)
        s.n,s.m=n,m; du=np.roll(s.X,-1,0)-np.roll(s.X,1,0); dv=np.gradient(s.X,axis=1); N=np.cross(du,dv); N/=np.maximum(np.linalg.norm(N,axis=-1,keepdims=True),1e-12); N*=np.sign((N*(s.X-c)).sum(-1,keepdims=True)); N[:,-3:]=np.array([0,1.,0]); s.N=nd.gaussian_filter(N,(2,2,0),mode=('wrap','nearest','nearest')); s.S=np.concatenate([np.zeros((n,1)),np.cumsum(np.linalg.norm(np.diff(s.X,axis=1),axis=2),1)],1); s.L=s.S[:,-1].mean()
    def at(s,a,h,o):
        """a, h, o of one shape. h beyond the crown stays there"""
        a=np.asarray(a,float); u=(a%TAU)/TAU*s.n; i=np.floor(u).astype(int)%s.n; w=(u-np.floor(u)); out=0; nn=0
        for ii,ww in ((i,1-w),((i+1)%s.n,w)):
            y=np.clip(np.asarray(h,float)*s.S[ii,-1]/s.L,0,s.S[ii,-1]); y=np.broadcast_to(y,a.shape); j=np.zeros(a.shape,int); f=np.zeros(a.shape)
            for q in np.unique(ii): m=ii==q; p=np.interp(y[m],s.S[q],np.arange(s.m)); j[m]=np.minimum(p.astype(int),s.m-2); f[m]=p-j[m]
            x=s.X[ii,j]*(1-f)[...,None]+s.X[ii,j+1]*f[...,None]; z=s.N[ii,j]*(1-f)[...,None]+s.N[ii,j+1]*f[...,None]; out=out+x*ww[...,None]; nn=nn+z*ww[...,None]
        nn/=np.maximum(np.linalg.norm(nn,axis=-1,keepdims=True),1e-9); return out+nn*np.asarray(o)[...,None]
def tuck(V,under,plane):
    """the hair goes under the wool: what stands out of the pressed head is laid on it, little by little below the edge"""
    g,f=under; h=plane(V); e=.002; V=V.copy()
    for _ in range(3): d=g.at(f,V); G=np.stack([g.at(f,V+np.eye(3)[c]*e)-g.at(f,V-np.eye(3)[c]*e) for c in range(3)],1); G/=np.maximum(np.linalg.norm(G,axis=1,keepdims=True),1e-9); w=np.clip((h+.016)/.014,0,1); w=w*w*(3-2*w)*np.where(h<0,np.clip((.030-d)/.012,0,1),1.); V-=(w*np.maximum(d+.0025,0))[:,None]*G
    return V
def profile(C,L,thick,slouch):
    """the wool from the inside of the edge, around the turned-up part, to the crown: heights, distances off the head"""
    top=lambda h: thick+slouch*np.clip((h-C)/(L-C),0,1)**1.4*np.clip(1.25-.25*(h-C)/(L-C),0,1); body=[C+.010,C+(L-C)*.22,C+(L-C)*.45,C+(L-C)*.66,C+(L-C)*.84,C+(L-C)*.95,L]
    k=[(.012,.0004),(.002,.0010),(0.,.0045),(.0035,.0098),(C*.5,.0122),(C-.007,.0112),(C-.0005,.0082),(C-.002,.0050)]+[(h,top(h)) for h in body]; return np.array(k)
def cap(b,low=-.006,cuff=.052,thick=.0055,slouch=.014,pompom=0.,tilt=.34,ribs=34,stripes=(),plain=False):
    """the fine cap and its light versions. stripes: (height of the middle as a share of the body, half width in m, tint)"""
    s=Net(b,low,tilt); K=profile(cuff,s.L,thick,slouch); q=np.r_[0,np.cumsum(np.hypot(*np.diff(K,axis=0).T))]; R=.092*s.k; wide=TAU*R
    def grid(ways,where,relief=0.,fold=0.):
        """a net: ways around, places along the profile. The join is behind"""
        a=np.pi+np.arange(ways+1)*TAU/ways; A,V=np.meshgrid(a,where,indexing='ij'); h=np.interp(V,q,K[:,0]); o=np.interp(V,q,K[:,1]); on=np.clip((s.L-h)/.045,0,1)*np.clip((V-q[2])/.004,0,1); w=np.cos(A*ribs); o=o+relief*on*w+fold*on*(h>cuff)*(.5*np.sin(A*5+h*60+1)+.5*np.sin(A*3-h*85))*np.clip((h-cuff)/.04,0,1); P=s.at(A,h,o); i=np.arange((ways+1)*len(where)).reshape(ways+1,-1); Q=np.stack([i[:-1,:-1],i[1:,:-1],i[1:,1:],i[:-1,1:]],-1).reshape(-1,4); F=np.vstack([Q[:,[0,1,2]],Q[:,[0,2,3]]]); P=P.reshape(-1,3); keep=(np.linalg.norm(P[F[:,0]]-P[F[:,1]],axis=1)>1e-6)&(np.linalg.norm(P[F[:,1]]-P[F[:,2]],axis=1)>1e-6)&(np.linalg.norm(P[F[:,2]]-P[F[:,0]],axis=1)>1e-6); uv=np.stack([(A-np.pi)/TAU*wide,V],-1).reshape(-1,2); return P,F[keep],uv,A.ravel(),V.ravel(),h.ravel(),(w*on).ravel()
    fine=np.unique(np.r_[np.linspace(q[0],q[8],46),np.linspace(q[8],q[-1],64)]); P,F,uv,A,V,h,w=grid(272,fine,.0013,.0022)
    if np.mean(((np.cross(P[F[:,1]]-P[F[:,0]],P[F[:,2]]-P[F[:,0]]))*(P[F].mean(1)-s.c)).sum(1)*(V[F[:,0]]>q[4]))<0: flip=True; F=F[:,::-1]
    else: flip=False
    n=len(P); C=np.repeat((.80*(1-.17*(1-w)))[:,None],3,1); C*=(1+.05*noise(P,.004,3))[:,None]; T=np.tile([0,0,1.],(n,1)); share=(h-cuff)/(s.L-cuff); up=V>q[7]
    for at,half,t in stripes:
        m=line((share-at)*(s.L-cuff),half,.002)*up if at>=0 else line(h-cuff*(1+at),half,.002)*~up*(V>q[3]); T=T*(1-m[:,None])+m[:,None]*np.array(t,float) if sum(t) else T*(1-m[:,None])
    lights={}
    for name,ways,at in (('close',30,[1,2,3,4,5,6,7,8,9,10,11,12,13,14]),('near',18,[1,2,3,5,6,8,10,12,13,14]),('middle',11,[2,3,5,8,11,14]),('far',8,[2,5,10,14])):
        grow=R*(1/np.cos(np.pi/ways)-1)*.7; k0=K.copy(); K[:,1]+=grow; p,f,t,*_=grid(ways,q[at]); K[:]=k0; f=f[:,::-1] if flip else f; lights[name]=dict(P=p,F=f,uv=t)
    out=dict(P=P,F=F,uv=uv,C=C,T=T,Ro=np.full(n,.92),light=lights,plane=s.plane,under=s.under); 
    if pompom:
        m=90; u,v=np.meshgrid(np.linspace(0,TAU,m+1),np.linspace(0,np.pi,m//2+1),indexing='ij'); D=np.stack([np.sin(v)*np.sin(u),np.cos(v),np.sin(v)*np.cos(u)],-1).reshape(-1,3); c=s.at(np.zeros(1),np.array([s.L]),np.array([thick+slouch]))[0]+np.array([0,pompom*.70,0]); B=D*(pompom*(1+.13*noise(D*pompom,pompom*.16,5)+.10*noise(D*pompom,pompom*.33,9)))[:,None]+c; i=np.arange(len(D)).reshape(m+1,-1); Q=np.stack([i[:-1,:-1],i[:-1,1:],i[1:,1:],i[1:,:-1]],-1).reshape(-1,4); G=np.vstack([Q[:,[0,1,2]],Q[:,[0,2,3]]]); G=G[(np.linalg.norm(B[G[:,0]]-B[G[:,1]],axis=1)>1e-7)&(np.linalg.norm(B[G[:,1]]-B[G[:,2]],axis=1)>1e-7)&(np.linalg.norm(B[G[:,2]]-B[G[:,0]],axis=1)>1e-7)]
        # one skin: the seam and the poles closed
        _,first,inv=np.unique(np.round(B/1e-6),axis=0,return_index=True,return_inverse=True); B=B[first]; G=inv.reshape(-1)[G]; G=G if ((np.cross(B[G[:,1]]-B[G[:,0]],B[G[:,2]]-B[G[:,0]]))*(B[G].mean(1)-c)).sum()>0 else G[:,::-1]; z=noise(B,pompom*.16,5); out['pom']=dict(P=B,F=G,C=np.repeat((.72*(1+.22*z))[:,None],3,1),T=np.tile([0,0,1.],(len(B),1)),Ro=np.full(len(B),.95))
    return out
