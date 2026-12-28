"""Race plate, binding and ski brake, modelled with Blender in the frame of the
ski, cm: top of the ski at 1.45, sole of the boot at 4.4, boot from z = -15.6 to
15.6, tip of the ski towards +z. Two versions of the same solids: the light one
that the game draws, the dense one that its textures are taken from."""
import bpy, bmesh, math, numpy as np
HI=True; OUT=[]
# what a solid is made of (gearpaint.py) and which bone of the ski carries it (assemble.py)
PLATE,TOE,SLIDE,RAIL,HEEL,WIRE,PEDAL,STEEL,BLACK,LEVER,TIP=range(11)
FIXED,HEELPIECE,BRAKE,PEDALS=range(4)
fine=lambda hi,lo: hi if HI else lo

def solid(bm,name='s'):
    bmesh.ops.recalc_face_normals(bm,faces=bm.faces); me=bpy.data.meshes.new(name); bm.to_mesh(me); bm.free(); o=bpy.data.objects.new(name,me); bpy.context.scene.collection.objects.link(o); return o
def rounded(pts,r,n):
    """outline whose corners are arcs of radius r (one, or one each)"""
    pts=np.asarray(pts,float); k=len(pts); r=np.broadcast_to(r,k); out=[]
    for i,p in enumerate(pts):
        a,b=pts[i-1]-p,pts[(i+1)%k]-p; la,lb=np.linalg.norm(a),np.linalg.norm(b); a,b=a/la,b/lb; half=math.acos(np.clip(a@b,-1,1))/2; q=min(r[i],.49*min(la,lb)*math.tan(half))
        if q<1e-3 or n<2: out+=[p] if q<1e-3 else [p+a*q/math.tan(half),p+b*q/math.tan(half)]; continue
        m=(a+b)/np.linalg.norm(a+b); c=p+m*q/math.sin(half); s,e=p+a*q/math.tan(half)-c,p+b*q/math.tan(half)-c; t=math.pi-2*half
        for j in range(n+1): w=j/n; out.append(c+(s*math.sin((1-w)*t)+e*math.sin(w*t))/math.sin(t) if t>1e-3 else p)
    return np.array(out)
def extrude(pts,lo,hi,axis):
    """outline carried along an axis: (z,y) along x, (x,z) along y, (x,y) along z"""
    bm=bmesh.new(); put={'x':lambda p,q:(q,p[1],p[0]),'y':lambda p,q:(p[0],q,p[1]),'z':lambda p,q:(p[0],p[1],q)}[axis]
    a,b=[[bm.verts.new(put(p,q)) for p in pts] for q in (lo,hi)]; n=len(pts); bm.faces.new(a); bm.faces.new(b)
    for i in range(n): bm.faces.new((a[i],a[(i+1)%n],b[(i+1)%n],b[i]))
    return solid(bm)
def loft(rings):
    bm=bmesh.new(); v=[[bm.verts.new(p) for p in r] for r in rings]; n=len(v[0])
    for a,b in zip(v,v[1:]):
        for i in range(n): bm.faces.new((a[i],a[(i+1)%n],b[(i+1)%n],b[i]))
    bm.faces.new(v[0]); bm.faces.new(v[-1]); return solid(bm)
def curve(pts,n):
    """points along a smooth line (Catmull-Rom)"""
    p=np.asarray(pts,float); p=np.vstack([2*p[0]-p[1],p,2*p[-1]-p[-2]]); out=[]
    for i in range(1,len(p)-2):
        a,b,c,d=p[i-1:i+3]
        for t in np.linspace(0,1,n,endpoint=False): out.append(.5*((2*b)+(c-a)*t+(2*a-5*b+4*c-d)*t*t+(3*b-a-3*c+d)*t**3))
    return np.array(out+[p[-2]])
def sweep(path,section,up=(0,1,0)):
    """a section (width, height) for each point of a line, square to it"""
    path=np.asarray(path,float); t=np.gradient(path,axis=0); t/=np.linalg.norm(t,axis=1,keepdims=True); rings=[]
    for p,d,s in zip(path,t,section): side=np.cross(up,d); side/=np.linalg.norm(side); top=np.cross(d,side); rings.append(p+s[:,:1]*side+s[:,1:]*top)
    return loft(rings)
def disc(r,n): a=np.arange(n)*2*np.pi/n+np.pi/n; return np.c_[np.cos(a),np.sin(a)]*r
def rod(path,r,n=None): n=n or fine(20,7); return sweep(path,[disc(q,n) for q in np.broadcast_to(r,len(path))],(0,1,.0123))
def peg(c,axis,r,l,n=None):
    n=n or fine(40,12); p=disc(r,n); i='xyz'.index(axis); o=extrude({'x':p+[c[2],c[1]],'y':p+[c[0],c[2]],'z':p+[c[0],c[1]]}[axis],c[i]-l/2,c[i]+l/2,axis); return o
def use(o,kind,**k):
    m=o.modifiers.new('m',kind)
    for a,b in k.items(): setattr(m,a,b)
    bpy.context.view_layer.objects.active=o; bpy.ops.object.modifier_apply(modifier=m.name); return o
def bevel(o,w,seg=3,angle=32):
    return use(o,'BEVEL',width=w,segments=fine(seg,1),limit_method='ANGLE',angle_limit=math.radians(angle),profile=.5,use_clamp_overlap=True)
def cut(o,c,op='DIFFERENCE'): use(o,'BOOLEAN',object=c,operation=op,solver='EXACT'); bpy.data.objects.remove(c); return o
def carve(o,*c):
    """relief that only the dense solid has"""
    for q in c:
        if HI: cut(o,q())
    return o
def keep(o,lab,piece=FIXED,both=False,split=34):
    me=o.data; bm=bmesh.new(); bm.from_mesh(me); bmesh.ops.remove_doubles(bm,verts=bm.verts,dist=.004)
    if not HI: bmesh.ops.dissolve_limit(bm,angle_limit=math.radians(4),verts=bm.verts,edges=bm.edges)
    bmesh.ops.recalc_face_normals(bm,faces=bm.faces)
    if not HI: bmesh.ops.delete(bm,geom=[q for q in bm.faces if q.normal.y<-.9 and q.calc_center_median().y<1.5],context='FACES')
    if HI: bmesh.ops.split_edges(bm,edges=[e for e in bm.edges if len(e.link_faces)==2 and e.calc_face_angle(0)>math.radians(split)])
    bmesh.ops.triangulate(bm,faces=bm.faces); bm.verts.index_update(); v=np.array([p.co for p in bm.verts]); f=np.array([[p.index for p in q.verts] for q in bm.faces]); bm.free(); bpy.data.objects.remove(o)
    OUT.append((v,f,lab,piece))
    if both: OUT.append((v*[-1,1,1],f[:,::-1],lab,piece))
def screw(o,c,r,axis='y',deep=.12,slot='cross'):
    """countersunk screw: its hole, then its head with the slot"""
    if not HI: return o
    i='xyz'.index(axis); s=1; a=np.array(c,float); cut(o,peg(a,axis,r*1.16,2*deep)); h=a.copy(); h[i]-=.62*deep; head=peg(h,axis,r,.9*deep); bevel(head,.05*r,2); q=a.copy(); q[i]-=.1*deep
    for k in (0,1) if slot=='cross' else (0,):
        w=[1.25*r,.26*r]; w=w[::-1] if k else w; e=np.array([[-1,-1],[1,-1],[1,1],[-1,1]])*np.array(w)/2; b={'x':e+[q[2],q[1]],'y':e+[q[0],q[2]],'z':e+[q[0],q[1]]}[axis]; cut(head,extrude(b,q[i]-.5*deep,q[i]+.8*deep,axis))
    keep(head,STEEL); return o
slab=lambda hw,z0,z1,r: rounded([(-hw,z0),(hw,z0),(hw,z1),(-hw,z1)],r,fine(8,2))
box=lambda x0,x1,y0,y1,z0,z1: extrude([(x0,z0),(x1,z0),(x1,z1),(x0,z1)],y0,y1,'y')

def plate():
    side=[(-3.15,1.3),(3.15,1.3),(3.15,1.85),(2.93,2.05),(2.93,2.72),(3.15,2.92),(3.15,3.1),(3.0,3.25),(-3.0,3.25),(-3.15,3.1),(-3.15,2.92),(-2.93,2.72),(-2.93,2.05),(-3.15,1.85)]
    for z0,z1,holes in ((-31.,-2.4,(-27.6,-24.2,-10.,-6.4)),(1.4,28.8,(6.4,9.6,22.6,26.0))):
        o=extrude(side,z0,z1,'z'); front=z0>0; e=z1 if front else z0; g=1 if front else -1
        cut(o,extrude([(e-g*2.6,3.3),(e+g*.3,1.62),(e+g*2,1.62),(e+g*2,4),(e-g*2.6,4)],-4,4,'x')); bevel(o,.07,2,25)
        for z in holes:
            for s in (-1,1): screw(o,(s*1.85,3.25,z),.44,deep=.16)
        # long slots that let the plate bend with the ski
        carve(o,*[lambda z=z,l=l: extrude(slab(.42,z-l,z+l,.41),2.75,4,'y') for z,l in (((-17.6,3.4),(-3.9,.9)) if not front else ((3.6,1.3),(12.6,.0+1.2)))])
        keep(o,PLATE)
    o=box(-1.9,1.9,1.35,2.5,-2.7,1.7); keep(o,BLACK)

def toe():
    o=extrude(rounded([(-2.75,10.5),(2.75,10.5),(2.95,16.5),(2.55,23.6),(1.5,26.3),(-1.5,26.3),(-2.55,23.6),(-2.95,16.5)],[.5,.5,2,1.2,.7,.7,1.2,2],fine(8,3)),3.2,3.78,'y'); bevel(o,.09,3); keep(o,BLACK)
    o=extrude(slab(2.3,10.9,14.7,.35),3.7,4.37,'y'); bevel(o,.10,3); carve(o,*[lambda x=x: extrude(slab(.07,11.4,14.2,.06)+[x,0],4.29,4.6,'y') for x in np.linspace(-1.75,1.75,8)]); keep(o,SLIDE)
    # housing: nose with the spring, shoulders, back over the toe of the boot
    n=fine(9,3); ring=lambda z,b,t,y0,y1,r: np.c_[rounded([(-b,y0),(b,y0),(t,y1),(-t,y1)],[.12,.12,r,r],n),np.full(len(rounded([(-b,y0),(b,y0),(t,y1),(-t,y1)],[.12,.12,r,r],n)),z)]
    S=[(16.35,2.30,1.75,3.7,8.05,.55),(16.9,2.42,1.85,3.7,8.35,.6),(18.6,2.50,1.9,3.7,8.42,.7),(20.4,2.45,1.75,3.7,8.0,.8),(22.4,2.2,1.5,3.7,7.05,.8),(24.2,1.85,1.25,3.7,6.05,.75),(25.2,1.6,1.1,3.72,5.55,.7),(25.55,1.4,.95,3.85,5.3,.6)]
    if HI: q=np.array(S); u=np.linspace(0,1,len(S)); w=np.linspace(0,1,60); from scipy.interpolate import PchipInterpolator as P; S=[tuple(r) for r in P(u,q)(w)]
    o=loft([ring(*s) for s in S])
    o=cut(o,extrude(rounded([(-1.15,17.55),(1.15,17.55),(.95,19.9),(-.95,19.9)],.35,fine(6,1)),7.75,9,'y'))      # well of the scale
    carve(o,lambda: extrude([(21.3,8.4),(21.55,8.4),(24.6,3.95),(24.35,3.95)],2.02,3.2,'x'),lambda: extrude([(21.3,8.4),(21.55,8.4),(24.6,3.95),(24.35,3.95)],-3.2,-2.02,'x'))
    bevel(o,.06,2,40); keep(o,TOE,split=40)
    o=extrude(rounded([(-.8,17.8),(.8,17.8),(.68,19.65),(-.68,19.65)],.2,fine(6,1)),7.3,8.0,'y'); carve(o,*[lambda z=z: box(-.5,.5,7.94,8.2,z-.035,z+.035) for z in np.linspace(18.1,19.3,7)]); keep(o,SLIDE)
    # adjusting screw at the nose
    o=peg((0,4.62,25.75),'z',.82,1.0); bevel(o,.1,3); carve(o,lambda: extrude([(-.7,4.52),(.7,4.52),(.7,4.72),(-.7,4.72)],26.05,27,'z')); keep(o,STEEL)
    # roof over the edge of the sole
    o=extrude(rounded([(-2.55,17.0),(2.55,17.0),(2.45,14.9),(1.6,14.15),(-1.6,14.15),(-2.45,14.9)],[.1,.1,.6,.5,.5,.6],fine(8,2)),6.55,7.4,'y'); bevel(o,.14,4); keep(o,BLACK)
    # wings that hold the sides of the sole, on their pins
    path=curve([(1.7,5.75,18.5),(2.85,5.75,17.5),(3.72,5.75,15.9),(3.98,5.75,14.3),(3.9,5.75,13.2)],fine(12,2)); m=len(path); w=np.linspace(0,1,m)
    sec=[rounded([(-a,-b),(a,-b),(a,b),(-a,b)],.26,fine(6,1)) for a,b in zip(np.interp(w,[0,.3,.75,1],[.62,.58,.42,.36]),np.interp(w,[0,.3,.75,1],[1.15,1.12,.92,.78]))]
    o=sweep(path,sec); keep(o,LEVER,both=True,split=40)
    o=peg((1.95,5.9,18.35),'y',.62,4.4); bevel(o,.1,3); screw(o,(1.95,8.1,18.35),.36,deep=.14); keep(o,STEEL,both=True)
    o=peg((3.72,5.62,13.45),'y',.40,1.9,fine(32,8)); bevel(o,.07,2); keep(o,STEEL,both=True)

def heel():
    o=extrude([(-2.45,3.2),(2.45,3.2),(2.45,3.55),(2.2,3.85),(-2.2,3.85),(-2.45,3.55)],-30.4,-12.4,'z'); bevel(o,.06,2); carve(o,*[lambda z=z: box(-.75,.75,3.62,4.2,z-.14,z+.14) for z in np.arange(-29.6,-25.2,.56)]); keep(o,RAIL)
    # carriage on its rail, with the screw that pushes it forward
    o=extrude(rounded([(-24.9,3.55),(-14.9,3.55),(-14.9,4.32),(-16.1,4.75),(-17.0,5.4),(-23.6,5.4),(-24.9,4.7)],[.05,.05,.15,.3,.4,.5,.3],fine(5,1)),-2.72,2.72,'x'); bevel(o,.09,3); keep(o,BLACK)
    o=peg((0,4.28,-25.2),'z',.62,1.3); bevel(o,.08,2); carve(o,lambda: extrude([(-.55,4.2),(.55,4.2),(.55,4.36),(-.55,4.36)],-26.5,-25.6,'z')); keep(o,STEEL)
    # housing: seen from the side a drum over its pivot, narrower at the top
    side=rounded([(-22.7,4.95),(-16.0,4.95),(-15.95,7.3),(-16.35,8.5),(-17.5,9.75),(-20.6,10.05),(-22.9,8.9),(-23.5,6.6)],[.3,.1,.3,.6,1.1,1.6,1.3,1.0],fine(8,3)); o=extrude(side,-2.45,2.45,'x')
    for v in o.data.vertices: v.co.x*=1-.055*max(0,v.co.y-6.4)
    bevel(o,.34,5,50); o=cut(o,extrude(rounded([(-1.6,-24.5),(1.6,-24.5),(1.6,-19.2),(-1.6,-19.2)],.3,fine(6,1)),9.0,11,'y')) if HI else o
    carve(o,lambda: extrude(rounded([(-.62,-18.6),(.62,-18.6),(.62,-17.2),(-.62,-17.2)],.2,6),9.35,11,'y')); keep(o,HEEL,HEELPIECE,split=40)
    o=extrude(rounded([(-.55,-18.5),(.55,-18.5),(.55,-17.3),(-.55,-17.3)],.15,fine(6,1)),9.0,9.5 if HI else 9.72,'y'); keep(o,SLIDE,HEELPIECE)
    # cup over the edge of the heel, and the skirt behind it
    arc=lambda r,hw,n: [(r*math.sin(a),-12.1-r*math.cos(a)) for a in np.linspace(-math.asin(hw/r),math.asin(hw/r),n)]
    cup=[(2.75,-13.6),(2.85,-15.8),(2.5,-17.4),(-2.5,-17.4),(-2.85,-15.8),(-2.75,-13.6)]; o=extrude(np.array(arc(2.72,2.3,fine(24,7))+cup),7.48,8.62,'y'); bevel(o,.2,4,40); keep(o,BLACK,HEELPIECE,split=40)
    o=extrude(np.array(arc(3.70,2.55,fine(24,7))+[(2.6,-16.7),(-2.6,-16.7)]),4.9,7.6,'y'); bevel(o,.06,2,40); keep(o,BLACK,HEELPIECE,split=40)
    # steel links and lever
    link=rounded([(-21.7,6.1),(-20.1,5.8),(-19.5,7.2),(-21.6,10.1),(-23.2,10.2),(-23.2,9.2)],[.7,.7,.7,.7,.5,.5],fine(8,2)); o=extrude(link,2.42,2.78,'x'); bevel(o,.07,2); screw(o,(2.78,6.7,-20.6),.42,'x',.1); keep(o,STEEL,HEELPIECE,both=True)
    path=curve([(0,9.95,-19.4),(0,10.35,-21.6),(0,10.72,-24.0),(0,10.62,-26.6),(0,9.95,-28.9)],fine(14,2)); w=np.linspace(0,1,len(path))
    sec=[rounded([(-a,-b),(a,-b),(a*.86,b),(-a*.86,b)],.3,fine(6,1)) for a,b in zip(np.interp(w,[0,.2,.7,1],[1.5,1.62,1.55,1.25]),np.interp(w,[0,.2,.7,1],[.62,.6,.42,.26]))]
    o=sweep(path,sec); carve(o,lambda: extrude(slab(.62,-26.6,-22.6,.6),10.72,12,'y'),*[lambda z=z: box(-1.7,1.7,10.2-.29*(-z-26.6)+.42,12,z-.09,z+.09) for z in (-27.2,-27.6,-28.0,-28.4)]); keep(o,LEVER,HEELPIECE,split=40)

def brake():
    path=[(0,3.82,-7.5),(2.7,3.82,-7.5),(3.3,3.84,-7.75),(3.55,3.9,-8.5),(3.66,4.2,-12.),(3.8,4.8,-16.2),(3.88,5.05,-18.)]; o=rod(curve(path,fine(8,1)),.255); keep(o,WIRE,BRAKE,both=True)
    path=curve([(3.80,4.80,-16.2),(3.90,5.06,-18.2),(4.02,5.30,-20.0),(4.10,5.48,-21.3)],fine(8,1)); w=np.linspace(0,1,len(path)); sec=[rounded([(-a,-b),(a,-b),(a,b*.8),(-a,b*.8)],.2,fine(6,1)) for a,b in zip(np.interp(w,[0,.4,1],[.40,.46,.40]),np.interp(w,[0,.4,1],[.42,.62,.80]))]
    o=sweep(path,sec); bevel(o,.08,2,50); keep(o,TIP,BRAKE,both=True,split=40)
    o=extrude(slab(2.35,-11.7,-6.7,.5),3.72,4.3,'y'); bevel(o,.1,3); carve(o,*[lambda z=z: box(-1.8,1.8,4.22,4.6,z-.12,z+.12) for z in np.arange(-10.9,-7.3,.55)]); keep(o,PEDAL,PEDALS)

def build(hi):
    global HI; HI=hi; OUT.clear(); bpy.ops.wm.read_factory_settings(use_empty=True); plate(); toe(); heel(); brake()
    n=np.cumsum([0]+[len(v) for v,*_ in OUT]); return np.vstack([v for v,*_ in OUT]),np.vstack([f+k for (_,f,*_),k in zip(OUT,n)]),np.concatenate([np.full(len(v),l,np.uint8) for v,_,l,_ in OUT]),np.concatenate([np.full(len(v),p,np.uint8) for v,*_,p in OUT])
if __name__=='__main__':
    for name,hi in (('binding_low',False),('binding_hi',True)):
        v,f,l,p=build(hi); np.savez(name+'.npz',V=v.astype(np.float32),F=f.astype(np.int32),lab=l,piece=p); print(name,len(v),len(f),v.min(0).round(2),v.max(0).round(2))
