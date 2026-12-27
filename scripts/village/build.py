"""build.py <pictures folder> <houses.webp> <houses.json>: eight houses of the Alps, modelled here and lit by Cycles under an even sky.
The game draws each of them as a simple shape (walls, gables, roof) that wears five pictures: its two gables, its two long sides and half of its roof.
In a model x goes along the ridge, y across, z up. Needs bpy (Blender 5.3), numpy and pillow."""
import json, sys
from pathlib import Path

import bpy
import numpy as np
from PIL import Image
from scipy.ndimage import distance_transform_edt

OUT, ATLAS, TABLE = Path(sys.argv[1]), Path(sys.argv[2]), Path(sys.argv[3])
ONLY = sys.argv[4:]
FLOOR, PIXELS, SAMPLES = 2.7, 18, 160                                  # metres; pixels per metre of the pictures; rays per pixel
# name: length, width, floors, what each floor is made of, height of the stone foot, roof (rise over width), how far it stands out, balconies (floors, on the gables), (floors, on the sides), shutters
HOUSES = {
    "hut": dict(long=6.5, wide=5.0, walls=["boards"], foot=.5, rise=.30, out=.7, gable=[], side=[], shutters=None, chimneys=0, windows=.5),
    "chalet": dict(long=11, wide=9, walls=["plaster", "timber"], foot=.5, rise=.30, out=1.2, gable=[1], side=[], shutters="green", chimneys=1, windows=1),
    "farm": dict(long=13, wide=10.5, walls=["stone", "timber", "timber"], foot=0, rise=.30, out=1.4, gable=[1, 2], side=[1], shutters="red", chimneys=1, windows=1),
    "house": dict(long=12, wide=9.5, walls=["plaster", "plaster"], foot=.6, rise=.30, out=1.0, gable=[1], side=[], shutters="brown", chimneys=1, windows=1),
    "lodge": dict(long=17, wide=12.5, walls=["plaster", "plaster", "timber"], foot=.8, rise=.30, out=1.4, gable=[1, 2], side=[1, 2], shutters="brown", chimneys=2, windows=1),
    "hotel": dict(long=24, wide=14.5, walls=["plaster", "plaster", "plaster", "timber"], foot=.8, rise=.30, out=1.5, gable=[1, 2, 3], side=[1, 2, 3], shutters=None, chimneys=3, windows=1),
    "garage": dict(long=8, wide=6.5, walls=["plaster"], foot=.3, rise=.30, out=.6, gable=[], side=[], shutters=None, chimneys=0, windows=.6),
    "hall": dict(long=36, wide=24, walls=["bands", "bands"], foot=.6, rise=.08, out=.3, gable=[], side=[], shutters=None, chimneys=2, windows=1),
}
COLOURS = {
    "plaster": (.78, .75, .69), "timber": (.235, .135, .072), "boards": (.17, .115, .075), "stone": (.33, .31, .285), "bands": (.62, .61, .58), "beam": (.13, .07, .036), "trim": (.80, .79, .76),
    "green": (.045, .13, .075), "red": (.27, .035, .028), "brown": (.15, .075, .038), "glass": (.035, .045, .058), "curtain": (.55, .53, .49), "metal": (.30, .31, .32), "snow": (.90, .91, .925), "tile": (.16, .12, .10),
}


class Parts:
    """Boxes and slopes, gathered by matter."""
    def __init__(self):
        self.points, self.faces = {}, {}

    def add(self, matter, points, faces):
        at = sum(len(p) for p in self.points.get(matter, []))
        self.points.setdefault(matter, []).append(np.asarray(points, float))
        self.faces.setdefault(matter, []).append([[at + k for k in f] for f in faces])

    def box(self, matter, x, y, z):
        (a, b), (c, d), (e, f) = x, y, z
        self.add(matter, [(a, c, e), (b, c, e), (b, d, e), (a, d, e), (a, c, f), (b, c, f), (b, d, f), (a, d, f)],
                 [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)])

    def build(self):
        for matter, points in self.points.items():
            mesh = bpy.data.meshes.new(matter)
            mesh.from_pydata(np.concatenate(points).tolist(), [], [f for part in self.faces[matter] for f in part])
            thing = bpy.data.objects.new(matter, mesh)
            bpy.context.scene.collection.objects.link(thing)
            mesh.materials.append(material(matter))
            if matter not in ("snow", "glass", "ground"):
                bevel = thing.modifiers.new("edges", "BEVEL")
                bevel.width, bevel.segments, bevel.limit_method = .012, 1, "ANGLE"


def material(name):
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    tree = m.node_tree
    tree.nodes.clear()
    out, skin = tree.nodes.new("ShaderNodeOutputMaterial"), tree.nodes.new("ShaderNodeBsdfPrincipled")
    tree.links.new(skin.outputs[0], out.inputs[0])
    skin.inputs["Roughness"].default_value = .08 if name == "glass" else .85
    colour = COLOURS.get(name, (.9, .91, .925))
    if name in ("glass", "ground", "snow", "metal"):
        skin.inputs["Base Color"].default_value = (*colour, 1)
        return m
    # Weather: the colour wanders, along the boards for wood, and is darker near the ground.
    place, stretch, noise, ramp = (tree.nodes.new(k) for k in ("ShaderNodeTexCoord", "ShaderNodeMapping", "ShaderNodeTexNoise", "ShaderNodeMapRange"))
    stretch.inputs["Scale"].default_value = (.5, .5, 14) if name in ("timber", "beam") else (9, 9, .5) if name == "boards" else (.9, .9, .6) if name in ("plaster", "bands") else (3, 3, 4)
    noise.inputs["Detail"].default_value, noise.inputs["Scale"].default_value = 8, 1
    deep = {"plaster": .07, "bands": .06, "trim": .04, "stone": .45, "timber": .42, "boards": .5}.get(name, .2)
    ramp.inputs["From Min"].default_value, ramp.inputs["From Max"].default_value = .3, .7
    ramp.inputs["To Min"].default_value, ramp.inputs["To Max"].default_value = 1 - deep, 1 + deep
    paint = tree.nodes.new("ShaderNodeVectorMath")
    paint.operation, paint.inputs[0].default_value = "SCALE", colour
    tree.links.new(place.outputs["Object"], stretch.inputs[0]), tree.links.new(stretch.outputs[0], noise.inputs[0]), tree.links.new(noise.outputs[0], ramp.inputs[0])
    tree.links.new(ramp.outputs[0], paint.inputs["Scale"]), tree.links.new(paint.outputs[0], skin.inputs["Base Color"])
    return m


def house(name, h, rng):
    """One model: its parts, the height of its eaves and that of its ridge."""
    p, L, W = Parts(), h["long"] / 2, h["wide"] / 2
    floors = len(h["walls"])
    eaves, rise = floors * FLOOR + h["foot"], h["rise"] * h["wide"]
    slope = rise / W
    base = [h["foot"] + k * FLOOR for k in range(floors + 1)]
    base[0] = -1.0
    if h["foot"]:
        p.box("stone", (-L - .06, L + .06), (-W - .06, W + .06), (-1, h["foot"]))
    top = h["walls"][-1] if h["walls"][-1] in ("timber", "boards") else "timber" if h["rise"] > .2 and name != "garage" else h["walls"][-1]
    for k, matter in enumerate(h["walls"]):
        p.box(matter, (-L, L), (-W, W), (base[k], base[k + 1]))
        if matter in ("timber", "boards"):                               # planks: a thin shadow between two of them
            if matter == "timber":
                for z in np.arange(base[k] + .2, base[k + 1], .22):
                    p.box("beam", (-L - .012, L + .012), (-W - .012, W + .012), (z, z + .018))
                for x in (-L, L):
                    for y in (-W, W):
                        p.box("beam", (x - .12, x + .12), (y - .12, y + .12), (base[k], base[k + 1]))
            else:
                for x in np.arange(-L + .2, L, .24):
                    p.box("beam", (x, x + .03), (-W - .012, W + .012), (base[k], base[k + 1]))
                for y in np.arange(-W + .2, W, .24):
                    p.box("beam", (-L - .012, L + .012), (y, y + .03), (base[k], base[k + 1]))
    # gables
    for x in (-1, 1):
        a, b = x * L, x * (L - .3)
        p.add(top, [(a, -W, eaves), (a, W, eaves), (a, 0, eaves + rise), (b, -W, eaves), (b, W, eaves), (b, 0, eaves + rise)], [(0, 1, 2), (3, 5, 4), (0, 3, 4, 1), (1, 4, 5, 2), (2, 5, 3, 0)])
        if top == "timber":
            for z in np.arange(.2, rise - .1, .22):
                half = W * (1 - z / rise)
                p.box("beam", (min(a, a + x * .012), max(a, a + x * .012)), (-half, half), (eaves + z, eaves + z + .018))

    def window(face, at, z, wide=1.15, tall=1.35, door=False):
        """`face`: 0 and 1, the gables at the ends of the ridge; 2 and 3, the long sides."""
        def put(matter, u, out, v):
            """u along the wall, out of it, v up."""
            s = 1 if face % 2 else -1
            near, far = sorted((s * ((L if face < 2 else W) + out[0]), s * ((L if face < 2 else W) + out[1])))
            p.box(matter, *(((near, far), u) if face < 2 else (u, (near, far))), v)
        a, b = at - wide / 2, at + wide / 2
        put("trim", (a - .1, b + .1), (0, .05), (z - .1, z + tall + .1))
        put("curtain" if rng.random() < .45 else "glass", (a, b), (.05, .055), (z, z + tall))
        if rng.random() < .5:
            put("glass", (a + .05, b - .05), (.055, .06), (z + .05, z + tall * .55))
        put("trim", (at - .03, at + .03), (.05, .085), (z, z + tall))
        if not door:
            put("trim", (a, b), (.05, .085), (z + tall * .62, z + tall * .62 + .05))
            put("trim", (a - .18, b + .18), (0, .18), (z - .16, z - .1))
            put("snow", (a - .15, b + .15), (.03, .17), (z - .1, z - .1 + rng.uniform(.05, .12)))
        if h["shutters"] and not door:
            for side in (-1, 1):
                c = at + side * (wide / 2 + .1 + wide / 4)
                put(h["shutters"], (c - wide / 4, c + wide / 4), (.02, .07), (z - .04, z + tall + .04))
                for v in np.arange(z + .1, z + tall - .05, .16):
                    put("beam", (c - wide / 4 + .05, c + wide / 4 - .05), (.07, .076), (v, v + .025))

    def balcony(face, z, deep=1.15):
        half = (W if face < 2 else L) - .25
        s, flat = (1 if face % 2 else -1), (L if face < 2 else W)
        def put(matter, u, out, v):
            near, far = sorted((s * (flat + out[0]), s * (flat + out[1])))
            p.box(matter, *(((near, far), u) if face < 2 else (u, (near, far))), v)
        put("beam", (-half, half), (0, deep), (z - .18, z - .02))
        for u in np.arange(-half + .1, half, .19):
            put("timber", (u - .07, u + .07), (deep - .06, deep - .02), (z + .08, z + .92))
        put("beam", (-half, half), (deep - .1, deep + .03), (z + .92, z + 1.02))
        put("snow", (-half, half), (deep - .09, deep + .02), (z + 1.02, z + 1.02 + .12))
        for u in np.linspace(-half + .1, half - .1, max(2, int(half / 1.6))):
            put("beam", (u - .07, u + .07), (deep - .1, deep + .02), (z - .02, z + FLOOR - .35))

    for face in range(4):
        half, floor0 = (W if face < 2 else L), True
        for k, matter in enumerate(h["walls"]):
            z0 = max(0, base[k]) if k else h["foot"]
            balconies = h["gable"] if face < 2 else h["side"]
            many = max(1, int(round(2 * half / (2.9 if matter != "bands" else 3.4) * h["windows"])))
            for n in range(many):
                at = (-half + (n + .5) * 2 * half / many)
                if matter == "bands":
                    window(face, at, z0 + .75, 2 * half / many - .35, 1.5)
                elif k == 0 and face == 1 and n == many // 2:
                    if name in ("garage", "hut"):
                        s = L
                        p.box("beam", (s, s + .06), (at - 1.2, at + 1.2), (0, 2.25))
                        for y in np.arange(at - 1.1, at + 1.2, .3):
                            p.box("timber", (s + .06, s + .08), (y, y + .27), (.05, 2.2))
                    else:
                        p.box("beam", (L, L + .08), (at - .62, at + .62), (0, z0 + 2.1)), p.box("timber", (L + .08, L + .1), (at - .5, at + .5), (.05, z0 + 2.0))
                elif k in balconies:
                    window(face, at, z0 + .08, 1.25, 2.05, True)
                elif rng.random() < (.9 if h["windows"] >= 1 else .6):
                    window(face, at, z0 + .85, *((.7, .75) if name in ("hut", "garage") else (1.15, 1.3)))
            if k in balconies:
                balcony(face, z0)
        if face < 2 and rise > 2.3:
            window(face, 0, eaves + .35, 1.1, min(1.3, rise * .4))
    # roof: boards, then the snow, thick and soft
    out = h["out"]
    along, far = L + out, W + out
    for s in (-1, 1):
        low, high = eaves - slope * out, eaves + rise
        for matter, t0, t1, more in (("beam", 0, .16, 0), ("tile", .16, .24, .04)):
            q = [(x, y, z + t) for t in (t0, t1) for x in (-along - more, along + more) for y, z in ((s * (far + more), low - slope * more), (0, high))]
            p.add(matter, q, [(0, 1, 3, 2), (4, 6, 7, 5), (0, 2, 6, 4), (0, 4, 5, 1), (2, 3, 7, 6)])
        for x in np.arange(-L + .3, L, 1.1):                              # rafters
            p.add("beam", [(a, b, eaves - slope * (abs(b) - W) + c) for c in (-.14, 0) for a in (x, x + .14) for b in (s * W * .98, s * (far - .1))], [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (1, 5, 7, 3)])
    n, m = int(8 * h["long"] / 3), 40
    u, v = np.meshgrid(np.linspace(-1, 1, n), np.linspace(-1, 1, m), indexing="ij")
    bump = sum(np.sin(u * a * along * .5 + b) * np.sin(v * c * far * .5 + d) / 3 for a, b, c, d in rng.uniform((.6, 0, .6, 0), (1.9, 6, 1.9, 6), (6, 4)))
    edge = np.minimum((1 - np.abs(u)) * along, (1 - np.abs(v)) * far)
    thick = (.42 + .07 * bump) * (1 - np.exp(-edge / .16)) ** .7
    x, y = u * (along + .05), v * (far + .05)
    z = eaves + rise + .24 - slope * np.sqrt(y * y + .12)
    grid = np.arange(n * m).reshape(n, m)
    faces = np.stack([grid[:-1, :-1], grid[1:, :-1], grid[1:, 1:], grid[:-1, 1:]], -1).reshape(-1, 4)
    p.add("snow", np.stack([x, y, z + thick], -1).reshape(-1, 3), faces.tolist())
    p.add("snow", np.stack([x, y, z], -1).reshape(-1, 3), faces[:, ::-1].tolist())
    for k in range(h["chimneys"]):
        cx, cy = -L * .5 + k * L * .62, W * (.28 if k % 2 else -.28)
        z = eaves + rise - slope * abs(cy)
        p.box("plaster", (cx - .35, cx + .35), (cy - .35, cy + .35), (z, z + 1.35)), p.box("stone", (cx - .45, cx + .45), (cy - .45, cy + .45), (z + 1.35, z + 1.45)), p.box("snow", (cx - .42, cx + .42), (cy - .42, cy + .42), (z + 1.45, z + 1.62))
    # snow against the walls, and all around
    m = 80
    a, b = np.meshgrid(np.linspace(-L - 9, L + 9, m), np.linspace(-W - 9, W + 9, m), indexing="ij")
    gap = np.hypot(np.maximum(np.abs(a) - L, 0), np.maximum(np.abs(b) - W, 0))
    grid = np.arange(m * m).reshape(m, m)
    p.add("ground", np.stack([a, b, .28 * np.exp(-gap / .7)], -1).reshape(-1, 3), np.stack([grid[:-1, :-1], grid[1:, :-1], grid[1:, 1:], grid[:-1, 1:]], -1).reshape(-1, 4).tolist())
    p.build()
    return eaves, rise, out


def camera(scene, centre, turn, wide, tall):
    """Straight at a wall: from far, without perspective."""
    data = bpy.data.cameras.new("eye")
    data.type, data.ortho_scale, data.clip_end = "ORTHO", max(wide, tall), 200
    eye = bpy.data.objects.new("eye", data)
    scene.collection.objects.link(eye)
    eye.location, eye.rotation_euler = centre, turn
    scene.camera = eye
    scene.render.resolution_x, scene.render.resolution_y = round(wide * scale), round(tall * scale)


OUT.mkdir(parents=True, exist_ok=True)
pictures, table = {}, {}
for number, (name, h) in enumerate(HOUSES.items()):
    if ONLY and name not in ONLY:
        continue
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine, scene.cycles.samples, scene.cycles.use_denoising, scene.cycles.max_bounces = "CYCLES", SAMPLES, True, 5
    scene.render.film_transparent, scene.render.image_settings.file_format, scene.view_settings.view_transform = True, "OPEN_EXR", "Raw"
    scene.world = bpy.data.worlds.new("sky")
    scene.world.color = (1, 1, 1)
    sky = scene.world.node_tree
    sky.nodes.clear()
    light, end = sky.nodes.new("ShaderNodeBackground"), sky.nodes.new("ShaderNodeOutputWorld")
    light.inputs[0].default_value = (1, 1, 1, 1)
    sky.links.new(light.outputs[0], end.inputs[0])
    eaves, rise, out = house(name, h, np.random.default_rng(40 + number))
    L, W, scale = h["long"], h["wide"], PIXELS if h["long"] < 20 else 13 if h["long"] < 30 else 9
    slant = np.arctan2(rise, W / 2)
    width = (W / 2 + out) / np.cos(slant)
    ground = bpy.data.objects.get("ground")
    q = np.pi / 2
    views = {"end-": ((-L / 2 - 30, 0, (eaves + rise) / 2), (q, 0, -q), W, eaves + rise), "end+": ((L / 2 + 30, 0, (eaves + rise) / 2), (q, 0, q), W, eaves + rise),
             "side-": ((0, -W / 2 - 30, eaves / 2), (q, 0, 0), L, eaves), "side+": ((0, W / 2 + 30, eaves / 2), (q, 0, np.pi), L, eaves)}
    middle = np.array([0, -(W / 2 + out) / 2, eaves + rise - np.tan(slant) * (W / 2 + out) / 2])
    views["roof"] = (tuple(middle + 30 * np.array([0, -np.sin(slant), np.cos(slant)])), (slant, 0, 0), L + 2 * out, width)
    for view, (centre, turn, wide, tall) in views.items():
        camera(scene, centre, turn, wide, tall)
        # Straight on, the roof that stands out would hide the top of the walls: it only keeps its shade there.
        for thing in scene.collection.objects:
            if thing.type == "MESH":
                thing.visible_camera = True
        path = OUT / f"{name}{view}.exr"
        scene.render.filepath = str(path)
        bpy.ops.render.render(write_still=True)
        picture = bpy.data.images.load(str(path))
        a = np.empty(len(picture.pixels), np.float32)
        picture.pixels.foreach_get(a)
        pictures[name, view] = a.reshape(picture.size[1], picture.size[0], 4)[::-1]
        bpy.data.images.remove(picture)
    table[name] = {"long": L, "wide": W, "eaves": round(eaves, 3), "rise": round(rise, 3), "out": out, "foot": h["foot"], "floor": FLOOR, "balconies": [h["gable"], h["side"]], "chimneys": h["chimneys"]}
    print(name, "done", flush=True)
np.savez(OUT / "pictures.npz", **{f"{a}|{b}": v for (a, b), v in pictures.items()})


# ---------------------------------------------------------------- all the pictures on one sheet
def shown(a):
    """Colours of the screen; what is outside of the house takes the nearest colour, so that no pale line shows from afar."""
    c, cover = a[..., :3], a[..., 3]
    c = c / np.maximum(cover, .3)[..., None]
    _, (j, i) = distance_transform_edt(cover < .9, return_indices=True)
    c = np.clip(c[j, i], 0, 1)
    return np.where(c <= .0031308, 12.92 * c, 1.055 * np.maximum(c, 1e-9) ** (1 / 2.4) - .055)


WIDE, EDGE = 2048, 4
sheet, x, y, line = np.zeros((WIDE, WIDE, 3), np.float32), EDGE, EDGE, 0
places = {**{k: shown(v) for k, v in pictures.items()}, **{("plain", k): shown(np.tile(np.array([*COLOURS[k], 1.0], np.float32), (24, 24, 1))) for k in ("snow", "beam", "plaster")}}
for (name, view), a in sorted(places.items(), key=lambda q: -q[1].shape[0]):
    tall, wide = a.shape[:2]
    if x + wide + EDGE > WIDE:
        x, y, line = EDGE, y + line + 2 * EDGE, 0
    sheet[y - EDGE:y + tall + EDGE, x - EDGE:x + wide + EDGE] = np.pad(a, ((EDGE, EDGE), (EDGE, EDGE), (0, 0)), "edge")
    table.setdefault(name, {}).setdefault("pictures", {})[view] = [x, y, wide, tall]
    x, line = x + wide + 2 * EDGE, max(line, tall)
rows = next(k for k in (256, 512, 768, 1024, 1536, 2048) if k >= y + line + EDGE)
Image.fromarray((255 * sheet[:rows] + .5).astype(np.uint8)).save(ATLAS, "WEBP", quality=84, method=6)
TABLE.write_text(json.dumps({"width": WIDE, "height": rows, "models": table}, separators=(",", ":")) + "\n")
print("sheet", WIDE, "x", rows, ATLAS.stat().st_size, "bytes")
