"""Original shell, hinged cuff, bindings, poles and helmet; all dimensions in m."""
from math import sin, cos, pi
import numpy as np
from glb_writer import Hardware


def _clear(points, skin, gap):
    """Push each point out of the skin along its nearest-vertex offset until it keeps `gap`."""
    out=[]
    for p in np.asarray(points,float):
        for _ in range(4):
            d=skin-p; dist=np.einsum("ij,ij->i",d,d); q=skin[np.argmin(dist)]
            off=p-q; n=np.linalg.norm(off)
            if n>=gap: break
            p=q+off/max(n,1e-6)*gap
        out.append(p)
    return out


def _dense(path, count):
    path=np.asarray(path,float); seg=np.linalg.norm(np.diff(path,axis=0),axis=1)
    at=np.concatenate(([0],np.cumsum(seg))); u=np.linspace(0,at[-1],count)
    return np.stack([np.interp(u,at,path[:,k]) for k in range(3)],axis=1)


def headgear(g, head, pivot, eye, materials, skin=None):
    """Race helmet whose hard shell covers the ears, fitted over the head skin (head-local metres)."""
    shell, metal, rubber, lens = (materials[k] for k in ("shell","metal","rubber","lens"))
    skin=np.zeros((1,3)) if skin is None else np.asarray(skin,float)
    x,y,z = eye-pivot
    cz = z-.091; cy = y+.021
    rx,ry,rz,phi0 = .105,.122,.128,-.30
    helmet = Hardware(g,g.node("Race helmet",head))
    def shell_point(a,phi):
        # Above phi0 the dome is an ellipsoid; below it the ear covers and nape
        # fall as a near-vertical wall, as on hard-shell race helmets.
        if phi>=phi0: h,yy=np.cos(phi),cy+ry*np.sin(phi)
        else: h,yy=np.cos(phi0)*(1-.10*(phi0-phi)**2),cy+ry*np.sin(phi0)+.11*(phi-phi0)
        return np.array((rx*h*np.sin(a),yy,cz+rz*h*np.cos(a)))
    # Lower edge, by angle from the brow: above the goggles, notched at the
    # temple for the strap, then down over the ear and around the occiput.
    def low(a):
        return float(np.interp(abs(a),[0,.50,.92,1.14,1.36,2.30,np.pi],[.085,.060,-.06,-.30,-.84,-.90,-.95]))
    angles=np.linspace(-pi,pi,73)
    grid=[[shell_point(a,low(a)+(pi/2-low(a))*t) for a in angles] for t in np.linspace(0,1,22)]
    # Keep at least 11 mm of liner between shell and skin everywhere.
    grid=[_clear(row,skin,.011) for row in grid]
    surf=helmet.surfaces[shell]
    rows=[[surf.vertex(tuple(p),color=(.52,.031,.023) if abs(np.sin(a))>.14 else (.66,.052,.026))
           for p,a in zip(row,angles)] for row in grid]
    surf.grid(rows)
    # Rolled elastomer trim hides the single-skin edge, like the bead on real shells.
    helmet.tube(rubber,[tuple(p) for p in grid[0]],.0042,(.10,.11,.12),10)
    # Ear-cover vents: three moulded slots per side, flush with the shell.
    for side in (-1,1):
        for k,dy in enumerate((.010,0.,-.010)):
            a=side*(pi/2+.08); phi=-.55-.08*k
            p=shell_point(a,phi); p=_clear([p],skin,.011)[0]; out=p-np.array((0,cy,cz)); out/=np.linalg.norm(out)
            c=p+.0008*out
            helmet.ellipsoid(rubber,(c[0],c[1]+dy*.2,c[2]),(.0016,.0022,.011),(.05,.055,.06),10,5)
        for k in range(3):
            helmet.ellipsoid(rubber,(side*(.038+.011*k),y+.116-.005*k,cz+.050),
                             (.003,.002,.013),(.20,.20,.23),12,6)
        # Chin strap from inside the ear cover, under the jaw, kept 6 mm off the skin.
        strap=_dense([(side*.084,-.026,cz+.036),(side*.070,-.060,cz+.044),(side*.046,-.086,cz+.052),
                      (side*.022,-.097,cz+.056),(0.,-.099,cz+.058)],16)
        helmet.tube(rubber,[tuple(p) for p in _clear(strap,skin,.0045)],.0030,(.07,.08,.09))
    helmet.finish()
    goggles=Hardware(g,g.node("Goggles frame lens and band",head))
    # Silicone-backed band, 34 mm wide, sitting 3 mm proud of the shell.
    band=[]
    for yy,shade in ((y-.004,0),(y+.030,1)):
        phi=np.arcsin(np.clip((yy-cy)/ry,-1,1)); h=np.cos(phi)
        band.append((yy,rx*h+.003,rz*h+.003,cz,0))
    surface=goggles.surfaces[rubber]; rows=[]
    for i,(yy,brx,brz,_,_) in enumerate(band):
        row=[]
        for a in np.linspace(.80,2*pi-.80,61):
            stripe=(int((a-.80)/.09)%3==0) and .2<(a-.8)/(2*pi-1.6)<.8
            col=(.78,.80,.82) if stripe else (.09,.11,.14)
            row.append(surface.vertex((brx*np.sin(a),yy,cz+brz*np.cos(a)),color=col))
        rows.append(row)
    surface.grid(rows)
    lens_rows={}
    for material,extra,scale in [(rubber,.0,1.055),(lens,.009,1.0)]:
        surface=goggles.surfaces[material]; rows=[]; pts=[]
        for t in np.linspace(-1,1,9):
            row=[]; prow=[]
            for a in np.linspace(-1.15,1.15,45):
                h=.032*(1-.38*abs(a)/1.15)*scale
                nose=.016*np.exp(-(a/.17)**2)*max(0,-t)
                depth=(.134+extra)*cos(a)+.0023*(1-t*t)
                color=(.15,.22,.27) if material==rubber else (.82-.35*(t+1)/2,.23+.24*(t+1)/2,.052+.37*(t+1)/2)
                p=(.108*scale*sin(a),y+.004+t*h+nose,cz+depth)
                row.append(surface.vertex(p,color=color)); prow.append(p)
            rows.append(row); pts.append(prow)
        surface.grid(rows)
        lens_rows[material]=pts
    # Moulded frame bead around the lens outline.
    L=lens_rows[lens]
    outline=L[0]+[r[-1] for r in L[1:]]+L[-1][::-1][1:]+[r[0] for r in L[::-1][1:]]
    goggles.tube(rubber,outline,.0035,(.06,.07,.08),8)
    goggles.finish()


def slab(obj, mat, cz, half_w, half_l, levels, sides=48, n=8.0):
    """Squared plan (super-ellipse) block; levels are (height, scale, colour)."""
    surface=obj.surfaces[mat]; rows=[]
    angles=np.linspace(-pi,pi,sides+1)
    for y,k,color in levels:
        row=[]
        for a in angles:
            sx,cx=np.sin(a),np.cos(a)
            px=half_w*k*np.sign(sx)*abs(sx)**(2/n); pz=half_l*k*np.sign(cx)*abs(cx)**(2/n)
            row.append(surface.vertex((px,y,cz+pz),color=color))
        rows.append(row)
    # Close the top and bottom with a fan to the centre.
    for row,y in ((rows[0],levels[0][0]),(rows[-1],levels[-1][0])):
        c=surface.vertex((0,y,cz),color=levels[-1][2] if row is rows[-1] else levels[0][2])
        for i in range(len(row)-1):
            surface.tris.append((row[i],row[i+1],c) if row is rows[-1] else (row[i+1],row[i],c))
    surface.grid(rows)


def boot_and_binding(g, parent, side, materials):
    shell, metal, rubber = (materials[k] for k in ("shell","metal","rubber"))
    idx = "minus" if side<0 else "plus"
    bindings=Hardware(g,g.node("Binding "+idx,parent))
    # Two short mounting zones and a continuous flexible plate. Local zero is the ski waist base.
    def pad(obj,m,z,width,length,heights,color):
        obj.rings(m,[(y,width*.5*k,length*.5*k,z,0) for y,k in heights],color,20)
    # Race plate: elastomer damping layer under an anodised aluminium plate with
    # squared ends, narrower than the ski waist, then the two mounting zones.
    slab(bindings,rubber,0,.0295,.262,[(.012,.97,(.05,.05,.06)),(.0165,1,(.05,.05,.06))])
    slab(bindings,metal,0,.0300,.265,[(.0165,.97,(.36,.39,.42)),(.018,1,(.48,.51,.55)),
         (.0295,1,(.48,.51,.55)),(.0310,.95,(.62,.65,.68))])
    for z in (-.123,.133):
        slab(bindings,metal,z,.0315,.060,[(.030,1,(.27,.29,.30)),(.044,.96,(.30,.32,.34))])
    # Retracted ski-brake arms lie alongside the plate, rubber-capped.
    for x in (-1,1):
        bindings.tube(metal,[(x*.028,.046,-.150),(x*.036,.036,-.118),(x*.038,.027,-.070),(x*.038,.024,-.050)],
                      .0024,(.62,.64,.66))
        bindings.ellipsoid(rubber,(x*.038,.024,-.046),(.0045,.0042,.011),(.08,.08,.09),10,5)
        for x in (-.022,.022):
            bindings.ellipsoid(metal,(x,.043,z),(.004,.002,.004),(.75,.77,.77),10,5)
    for sidejaw in (-1,1):
        bindings.tube(metal,[(sidejaw*.030,.044,.160),(sidejaw*.039,.060,.155),
                  (sidejaw*.032,.064,.137)],.007,(.48,.46,.43))
    # Toe housing ahead of the welt and heel housing behind it: squared, tapered
    # blocks with a metal cap, the heel cup reaching over the boot heel welt.
    dark,cap=(.10,.11,.13),(.58,.61,.64)
    slab(bindings,shell,.200,.024,.032,[(.030,1,dark),(.050,.97,dark),(.062,.78,dark),(.067,.50,cap)])
    slab(bindings,metal,.191,.016,.016,[(.062,1,cap),(.066,.8,cap)])
    slab(bindings,shell,-.202,.027,.034,[(.030,1,dark),(.064,.97,dark),(.086,.80,dark),(.092,.52,cap)])
    slab(bindings,shell,-.172,.030,.012,[(.058,1,dark),(.066,1,dark),(.070,.85,dark)])
    bindings.tube(metal,[(-.022,.068,-.163),(0.,.068,-.143),(.022,.068,-.163)],.008)
    bindings.finish()
    boot=Hardware(g,g.node("Boot shell "+idx,parent,translation=[0,.044,0]))
    sole=(-.002,.048,.156,.000,0)
    boot.rings(rubber,[sole,(.006,.049,.156,0,0),(.016,.049,.153,.001,0)],(.32,.33,.31))
    # Normalised toe and heel welts that the binding jaws grip, squared off.
    for z,lug in ((.150,.016),(-.150,.016)):
        slab(boot,rubber,z,.029,lug,[(-.003,.96,(.16,.17,.18)),(.000,1,(.21,.22,.23)),(.017,1,(.21,.22,.23)),(.019,.95,(.16,.17,.18))])
    sections=[(.012,.049,.145,.000,0),(.026,.052,.149,-.001,0),(.049,.052,.139,-.008,0),
              (.066,.050,.115,-.024,0),(.095,.049,.082,-.041,0),(.124,.049,.065,-.047,0),
              (.155,.049,.063,-.045,0),(.161,.048,.061,-.045,0)]
    boot.rings(shell,sections,(.78,.185,.030))
    # Each ladder follows the surface under its lever. Teeth lie between a pair of riveted feet.
    def buckle(obj,y,rx,rz,cz):
        def at(a,lift=0,dy=0):
            return (side*(rx+lift)*sin(a),y+dy,cz+(rz+lift)*cos(a))
        angles=np.linspace(.13,1.32,14)
        obj.tube(metal,[at(a,.002) for a in angles],.0028,(.38,.42,.46))
        for a in (.28,.40,.52,.64,.76):
            obj.tube(metal,[at(a,.003,-.004),at(a,.003,.004)],.0015,(.63,.66,.68),6)
        for dy in (-.004,.004):
            obj.tube(metal,[at(a,l,dy) for a,l in ((.51,.005),(.68,.010),(1.15,.011),(1.33,.002))],.0024)
        # Filled lever and hinge bosses on the shell, alongside the wire bail.
        lever=obj.surfaces[metal];rows=[]
        for a,l in ((.67,.008),(.78,.011),(1.17,.010),(1.31,.003)):
            rows.append([lever.vertex(at(a,l,dy),color=(.68,.7,.74)) for dy in (-.005,.005)])
        lever.grid(rows)
        for a in (.23,1.31):
            obj.ellipsoid(metal,at(a,.001),(.0045,.004,.0045),(.72,.74,.77),12,6)
        obj.tube(metal,[at(1.33,.002,-.006),at(1.33,.002,.006)],.003)
    buckle(boot,.067,.050,.114,-.024);buckle(boot,.098,.049,.079,-.041)
    boot.finish()
    # Pivot is coincident with the functional ankle. Cuff-local geometry wraps the lower shell.
    cuff=g.node("Cuff "+idx,parent,translation=[0,.119,-.048])
    upper=Hardware(g,cuff)
    upper.rings(shell,[(-.026,.052,.065,.003,0),(.008,.054,.072,.000,0),(.075,.055,.064,.010,0),
                       (.137,.060,.069,.023,0),(.146,.058,.067,.025,0)],(.77,.15,.022))
    # Leather/foam liner is a separate solid, tapering into the shin. The
    # asymmetric external tongue overlaps the two shell flaps at the instep.
    upper.rings(rubber,[(.060,.047,.056,.014,0),(.137,.055,.064,.023,0),
                        (.167,.054,.061,.029,0),(.177,.048,.052,.030,0),
                        (.174,.033,.039,.032,0),(.140,.031,.038,.023,0)],(.16,.18,.20),44)
    upper.rings(shell,[(.006,.052,.071,.003,0),(.060,.055,.065,.013,0),
                       (.129,.058,.070,.023,0),(.151,.054,.065,.026,0)],
                (.89,.27,.046),24,-.58,.22)
    upper.rings(rubber,[(.127,.057,.066,.023,0),(.145,.059,.069,.025,0),
                        (.154,.056,.065,.026,0),(.154,.046,.054,.026,0)],(.22,.24,.26))
    upper.rings(rubber,[(.100,.060,.070,.019,0),(.123,.061,.071,.023,0)],(.13,.16,.17))
    buckle(upper,.040,.055,.068,.005);buckle(upper,.082,.056,.066,.013)
    # Hook-and-loop power strap closing the top of the cuff, with its metal cam.
    upper.rings(rubber,[(.146,.0605,.0695,.026,0),(.149,.0625,.0715,.026,0),(.169,.0615,.0705,.029,0),
                        (.172,.0595,.0685,.029,0)],(.07,.08,.09),44)
    upper.ellipsoid(metal,(0,.1585,.029+.0715),(.017,.009,.0035),(.66,.68,.70),14,7)
    for sign in (-1,1):
        upper.ellipsoid(metal,(sign*.052,.001,0),(.0035,.009,.009),(.7,.74,.76),16,8)
    upper.finish()


def poles(g,parent,side,materials):
    name="minus" if side<0 else "plus"
    p=Hardware(g,g.node("Pole "+name,parent))
    carbon,metal,rubber=materials["shell"],materials["metal"],materials["rubber"]
    shaft=[(0.,-.065,0.),(0.,-.32,-.009),(side*.016,-.63,-.089),
           (side*.014,-.83,-.105),(side*.004,-1.11,-.050)]
    p.tube(carbon,shaft,[.008,.0085,.0085,.007,.004],(.83,.225,.025),12)
    p.rings(rubber,[(-.082,.014,.017,0,0),(-.066,.018,.018,0,0),(.028,.016,.017,0,0),
                    (.060,.019,.018,0,0),(.064,.013,.012,0,0)],(.22,.24,.25))
    p.rings(carbon,[(-1.054,.031,.034,-.061,side*.006),(-1.050,.032,.035,-.061,side*.006),
                    (-1.038,.011,.014,-.064,side*.007)],(.22,.25,.27))
    p.tube(metal,[shaft[-1],(side*.003,-1.138,-.046)],[.005,.0015],(.7,.73,.75))
    p.tube(rubber,[(0.,.042,.016),(side*.038,.02,.012),(side*.047,-.060,-.010),
                    (side*.018,-.064,-.015),(0.,.022,-.015)],.003)
    p.finish()
    pole_guards(g,p.node,side,materials)



def shin_guards(g, nodes, positions, tights, materials):
    """Slalom shin guards: moulded shells over the front of each shin, fitted
    7 mm proud of the suit in the bind pose; shown only in slalom."""
    shell, rubber = materials["shell"], materials["rubber"]
    for side in ("L", "R"):
        knee, ankle = positions["lowerleg01."+side], positions["foot."+side]
        axis = (knee-ankle)/np.linalg.norm(knee-ankle)
        guard = Hardware(g, g.node("Slalom shin guard "+side, nodes["lowerleg01."+side]))
        near = tights[np.linalg.norm(np.cross(tights-ankle, axis), axis=1) < .09]
        near = near[((near-ankle)@axis > .10) & ((near-ankle)@axis < .47)]
        lateral = np.cross(axis, (0, 0, 1)); lateral /= np.linalg.norm(lateral)
        front = np.cross(lateral, axis)
        if front[2] < 0: front = -front
        rows = []
        for h in np.linspace(.17, .42, 14):
            centre = ankle + axis*h
            row = []
            for a in np.linspace(-1.25, 1.25, 25):
                d = front*np.cos(a) + lateral*np.sin(a)
                # Radius of the suit in this direction, then the shell beyond it.
                cand = near[np.abs((near-ankle)@axis-h) < .02]
                r = max([(q-centre)@d for q in cand if np.linalg.norm(np.cross(q-centre, d)) < .02] or [.05])
                row.append(centre + d*(r+.007+.004*np.cos(a)))
            rows.append([np.asarray(q)-knee for q in _clear(np.array(row), near, .007)])
        surface = guard.surfaces[shell]
        idx = [[surface.vertex(tuple(q), color=(.86, .87, .88) if abs(j-12) > 2 else (.12, .13, .15))
                for j, q in enumerate(row)] for row in rows]
        surface.grid(idx)
        # Elastic straps behind the calf, top and bottom.
        for k in (1, 12):
            row = rows[k]
            ends = [row[0], row[-1]]
            back = (ankle + axis*np.linspace(.17, .42, 14)[k]) - knee - front*.075
            guard.tube(rubber, [tuple(ends[0]), tuple(back+lateral*.02), tuple(back-lateral*.02), tuple(ends[1])], .004, (.08, .08, .09))
        guard.finish()


def pole_guards(g, parent, side, materials):
    """Slalom pole guard: a curved shield over the knuckles, clipped to the
    grip; shown only in slalom."""
    name = "minus" if side < 0 else "plus"
    guard = Hardware(g, g.node("Slalom pole guard "+name, parent))
    surface = guard.surfaces[materials["shell"]]
    rows = []
    for t in np.linspace(0, 1, 12):
        y = -.070 + .16*t
        reach = .050 + .022*np.sin(pi*t)
        row = []
        for a in np.linspace(-1.0, 1.0, 15):
            row.append(surface.vertex((side*.006 + reach*np.sin(a)*.9, y, .012 + reach*np.cos(a)),
                                      color=(.62, .90, .18)))
        rows.append(row)
    surface.grid(rows)
    guard.tube(materials["metal"], [(0, -.072, .004), (side*.004, -.072, .040), (side*.006, -.070, .060)], .004, (.2, .22, .24))
    guard.finish()
