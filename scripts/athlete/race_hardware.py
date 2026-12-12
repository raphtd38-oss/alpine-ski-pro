"""Original shell, hinged cuff, bindings, poles and helmet; all dimensions in m."""
from math import sin, cos, pi
import numpy as np
from glb_writer import Hardware


def headgear(g, head, pivot, eye, materials):
    shell, metal, rubber, lens = (materials[k] for k in ("shell","metal","rubber","lens"))
    x,y,z = eye-pivot
    cz = z-.091
    helmet = Hardware(g,g.node("Race helmet",head))
    # Rim descends around the ears and occiput, leaving eyes and jaw exposed.
    surf = helmet.surfaces[shell]
    rows = []
    for t in np.linspace(0,1,18):
        row=[]
        for a in np.linspace(-pi,pi,65):
            low = -.35 + .34*cos(a) + .095*cos(2*a)
            phi = low+(pi/2-low)*t
            radius=cos(phi)
            row.append(surf.vertex((.105*radius*sin(a), y+.021+.122*sin(phi),cz+.128*radius*cos(a)),
                color=(.52,.031,.023) if abs(sin(a))>.14 else (.66,.052,.026)))
        rows.append(row)
    surf.grid(rows)
    for side in (-1,1):
        helmet.ellipsoid(rubber,(side*.091,y-.003,cz-.002),(.016,.053,.041),(.18,.20,.22))
        helmet.tube(rubber,[(side*.086,y-.027,cz+.043),(side*.067,y-.078,cz+.025),
            (side*.037,y-.104,cz+.033),(0.,y-.108,cz+.044)],.0045)
        for k in range(3):
            helmet.ellipsoid(rubber,(side*(.038+.011*k),y+.116-.005*k,cz+.050),
                             (.003,.002,.013),(.20,.20,.23),12,6)
    helmet.finish()
    goggles=Hardware(g,g.node("Goggles frame lens and band",head))
    goggles.rings(rubber,[(y+.000,.104,.128,cz,0),(y+.023,.104,.128,cz,0)],(.23,.24,.28),52,.80,2*pi-.80)
    for material,extra,scale in [(rubber,.0,1.055),(lens,.009,1.0)]:
        surface=goggles.surfaces[material]; rows=[]
        for t in np.linspace(-1,1,9):
            row=[]
            for a in np.linspace(-1.15,1.15,45):
                h=.032*(1-.38*abs(a)/1.15)*scale
                nose=.016*np.exp(-(a/.17)**2)*max(0,-t)
                depth=(.134+extra)*cos(a)+.0023*(1-t*t)
                color=(.15,.22,.27) if material==rubber else (.82-.35*(t+1)/2,.23+.24*(t+1)/2,.052+.37*(t+1)/2)
                row.append(surface.vertex((.108*scale*sin(a),y+.004+t*h+nose,cz+depth),color=color))
            rows.append(row)
        surface.grid(rows)
    goggles.finish()


def boot_and_binding(g, parent, side, materials):
    shell, metal, rubber = (materials[k] for k in ("shell","metal","rubber"))
    idx = "minus" if side<0 else "plus"
    bindings=Hardware(g,g.node("Binding "+idx,parent))
    # Two short mounting zones and a continuous flexible plate. Local zero is the ski waist base.
    def pad(obj,m,z,width,length,heights,color):
        obj.rings(m,[(y,width*.5*k,length*.5*k,z,0) for y,k in heights],color,20)
    pad(bindings,rubber,0,.063,.52,[(.012,.90),(.016,1),(.025,1),(.026,.90)],(.25,.28,.29))
    for z in (-.123,.133):
        pad(bindings,metal,z,.065,.123,[(.025,.9),(.029,1),(.044,.97)],(.27,.29,.30))
        for x in (-.022,.022):
            bindings.ellipsoid(metal,(x,.043,z),(.004,.002,.004),(.75,.77,.77),10,5)
    for sidejaw in (-1,1):
        bindings.tube(metal,[(sidejaw*.030,.044,.160),(sidejaw*.039,.060,.155),
                  (sidejaw*.032,.064,.137)],.007,(.48,.46,.43))
    pad(bindings,shell,.173,.060,.065,[(.028,.77),(.043,1),(.076,.65),(.081,.25)],(.23,.25,.28))
    pad(bindings,shell,-.158,.065,.088,[(.027,1),(.047,.97),(.083,.78),(.092,.6)],(.18,.20,.23))
    bindings.tube(metal,[(-.022,.068,-.163),(0.,.068,-.143),(.022,.068,-.163)],.008)
    bindings.finish()
    boot=Hardware(g,g.node("Boot shell "+idx,parent,translation=[0,.044,0]))
    sole=(-.002,.048,.156,.000,0)
    boot.rings(rubber,[sole,(.006,.049,.156,0,0),(.016,.049,.153,.001,0)],(.32,.33,.31))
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

