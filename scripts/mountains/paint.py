"""paint.py <site> <from> <to> <low> <high> <pixels per turn> <samples> <out> [sun|sky ...]: Blender paints a part of the mountains, seen all round from the painter of prepare.py.
Angles in degrees: from and to on the map (clockwise from the north), low and high over the horizon. 'sun' gives the light of the sun alone and all its reflections,
1 on a white sheet that faces it; 'sky' the light of a white sky, 1 on a white sheet that sees all of it. Writes <out>-sun.npy and <out>-sky.npy (float, red green blue and cover)."""
import json, os, sys, time

import numpy as np

SITE, FROM, TO, LOW, HIGH, TURN, SAMPLES, OUT = sys.argv[1], *map(float, sys.argv[2:7]), int(sys.argv[7]), sys.argv[8]
LIGHTS = sys.argv[9:] or ["sun", "sky"]
PAINTED = "PAINTED" in os.environ                                      # trial: no tree stands, the forests are only a colour
LEAF = float(os.environ.get("LEAF", .085))                              # light that a forest gives back
ALPHA = float(os.environ.get("ALPHA", .2))                              # part of a point of the picture that a twig must cover to stop the light
import bpy
from mathutils import Vector

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "../.."))
WORK = os.path.join(os.environ.get("MOUNTAINS_WORK", os.path.join(ROOT, ".cache/mountains")), SITE)
t0 = time.time()
HOLDS = 48.0                                                            # degrees: snow does not hold on a steeper ground
# The rock of each region: its colour, near what the satellite reads on sunlit walls (red, green, blue), and how much its level beds show.
ROCK = {"cortina": (.330, .297, .262, .42), "adelboden": (.297, .275, .246, .30), "planai": (.300, .278, .250, .30), "wengen": (.292, .272, .246, .20)}
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
data = np.load(os.path.join(WORK, "scene.npz"))


# ---------------------------------------------------------------- materials
class Graph:
    """A few words to write a node graph with."""

    def __init__(self, name):
        self.material = bpy.data.materials.new(name)
        self.material.use_nodes = True
        self.tree = self.material.node_tree
        self.tree.nodes.clear()

    def add(self, kind, **settings):
        node = self.tree.nodes.new(kind)
        inputs = settings.pop("inputs", {})
        for k, v in settings.items():
            setattr(node, k, v)
        for k, v in inputs.items():
            self.put(node.inputs[k], v)
        return node

    def put(self, socket, value):
        if isinstance(value, bpy.types.NodeSocket):
            self.tree.links.new(value, socket)
        else:
            socket.default_value = value

    def math(self, how, a, b=0.0, c=0.0, clamp=False):
        n = self.add("ShaderNodeMath", operation=how, use_clamp=clamp)
        for s, v in zip(n.inputs, (a, b, c)):
            self.put(s, v)
        return n.outputs[0]

    def step(self, a, b, x):
        n = self.add("ShaderNodeMapRange", interpolation_type="SMOOTHSTEP", inputs={"Value": x, "From Min": a, "From Max": b})
        return n.outputs["Result"]

    def mix(self, t, a, b):
        n = self.add("ShaderNodeMix", data_type="RGBA")
        self.put(n.inputs["Factor"], t)
        colours = [s for s in n.inputs if s.type == "RGBA"]
        self.put(colours[0], a)
        self.put(colours[1], b)
        return [s for s in n.outputs if s.type == "RGBA"][0]

    def noise(self, at, scale, detail=6.0, rough=.55, twist=0.0):
        """Between 0 and 1, about as often each value."""
        n = self.add("ShaderNodeTexNoise", inputs={"Vector": at, "Scale": scale, "Detail": detail, "Roughness": rough, "Distortion": twist})
        return self.step(.28, .72, n.outputs[0])

    def stretch(self, at, x, y, z):
        n = self.add("ShaderNodeVectorMath", operation="MULTIPLY")
        self.put(n.inputs[0], at)
        n.inputs[1].default_value = (x, y, z)
        return n.outputs[0]

    def end(self, shader):
        self.tree.links.new(shader, self.add("ShaderNodeOutputMaterial").inputs["Surface"])
        return self.material


def ground(near=False):
    """near: close to the piste, where a finer survey (close.py) says on which ledges and in which gullies the snow holds."""
    g = Graph("ground")
    cover = g.add("ShaderNodeTexImage", interpolation="Cubic", extension="EXTEND")
    cover.image = bpy.data.images.load(os.path.join(WORK, "cover.png"))
    cover.image.colorspace_settings.name = "Non-Color"
    split = g.add("ShaderNodeSeparateColor", inputs={0: cover.outputs[0]})
    wood, bare, under = split.outputs[0], split.outputs[1], split.outputs[2]
    if PAINTED:
        wood, under = g.math("ADD", wood, under), 0.0
    form = g.add("ShaderNodeNewGeometry")
    at = form.outputs["Position"]
    up = g.add("ShaderNodeSeparateXYZ", inputs={0: form.outputs["True Normal"]}).outputs[2]
    # Rock: on the walls, beds that run level and faces cut by upright cracks; on the slopes, blocks and ribs that stand out of the snow.
    beds = g.noise(g.stretch(at, .0022, .0022, .055), 1.0, 5.0, .6, .6)
    cracks = g.noise(g.stretch(at, .045, .045, .0065), 1.0, 5.0, .6, .5)
    blocks = g.noise(at, .035, 8.0, .62)
    ribs = g.noise(at, .012, 7.0, .6, .8)
    r, v, b, beds_ = ROCK[SITE]
    wall = g.math("ADD", g.math("ADD", g.math("MULTIPLY", beds, beds_), g.math("MULTIPLY", cracks, .60 - beds_ * .72)), g.math("MULTIPLY", blocks, .40 - beds_ * .28))
    open_ = g.math("ADD", g.math("MULTIPLY", ribs, .55), g.math("MULTIPLY", blocks, .45))
    upright = g.step(.86, .66, up)
    grain = g.math("ADD", g.math("MULTIPLY", wall, upright), g.math("MULTIPLY", open_, g.math("SUBTRACT", 1.0, upright)))
    streaks = g.noise(g.stretch(at, .030, .030, .0022), 1.0, 5.0, .6, .4)   # what water and falling snow draw on the walls
    tone = g.step(.15, .85, g.math("ADD", g.math("MULTIPLY", g.noise(at, .010, 6.0, .65), .45), g.math("MULTIPLY", streaks, .55)))
    if near:
        # Snow slides off where the ground is steeper than HOLDS, a little before on what stands out and where the satellite saw rock, a little after in the hollows.
        picture = g.add("ShaderNodeTexImage", interpolation="Cubic", extension="EXTEND")
        picture.image = bpy.data.images.load(os.path.join(WORK, "holds.png"))
        picture.image.colorspace_settings.name = "Non-Color"
        west, north, side = map(float, data["square"])
        place_ = g.add("ShaderNodeVectorMath", operation="MULTIPLY_ADD", inputs={0: at, 1: (1 / side, 1 / side, 0), 2: (-west / side, 1 - north / side, 0)})
        g.put(picture.inputs[0], place_.outputs[0])
        holds = g.add("ShaderNodeSeparateColor", inputs={0: picture.outputs[0]})
        out = g.math("SUBTRACT", holds.outputs[1], .5)
        level = g.math("ADD", g.math("MULTIPLY", holds.outputs[0], 90.0), g.math("MULTIPLY", out, 16.0))
        level = g.math("ADD", level, g.math("MULTIPLY", g.math("SUBTRACT", g.noise(at, .16, 6.0, .65), .5), 12.0))
        level = g.math("ADD", level, g.math("MULTIPLY", g.math("SUBTRACT", bare, .5), 8.0))
        stone = g.step(HOLDS - 1.5, HOLDS + 1.5, level)
        tone = g.math("ADD", tone, g.math("MULTIPLY", out, 1.5), clamp=True)
    else:
        # The satellite says how much of ten metres is bare: the beds, the cracks and the blocks say where. Snow stays on the ledges.
        steep = g.step(.80, .52, up)                                 # 37 to 59 degrees
        share = g.math("ADD", g.math("MULTIPLY", bare, .92), g.math("MULTIPLY", steep, .34), clamp=True)
        stone = g.step(-.10, .10, g.math("SUBTRACT", share, g.math("SUBTRACT", 1.0, grain)))

    def joints(n, wide):
        """Thin lines, where a noise crosses its middle."""
        return g.step(wide, 0.0, g.math("ABSOLUTE", g.math("SUBTRACT", n, .5)))

    upright_ = joints(g.noise(g.stretch(at, .040, .040, .010), 1.0, 3.0, .55, .6), .07)
    level_ = g.math("MULTIPLY", joints(g.noise(g.stretch(at, .006, .006, .11), 1.0, 3.0, .5, .3), .10), .8)
    rock = g.mix(tone, (r * .42, v * .43, b * .46, 1), (r * 1.55, v * 1.53, b * 1.48, 1))
    rock = g.mix(g.math("MULTIPLY", g.math("MAXIMUM", upright_, level_), .75), rock, (r * .22, v * .23, b * .25, 1))
    snow = (.90, .905, .92, 1)
    # Between the trees the snow is strewn with needles; far away the trees themselves are only a colour.
    floor = g.mix(g.math("MULTIPLY", under, .30), snow, (.38, .37, .34, 1))
    crowns = g.noise(at, .09, 3.0, .6)
    leaves = g.mix(crowns, (LEAF * .35, LEAF * .39, LEAF * .35, 1), (LEAF * 1.6, LEAF * 1.68, LEAF * 1.6, 1))
    far = g.step(-.16, .16, g.math("SUBTRACT", wood, g.math("ADD", g.math("MULTIPLY", crowns, .50), .22)))
    colour = g.mix(far, g.mix(stone, floor, rock), leaves)
    colour = g.mix(cover.outputs[1], (.11, .11, .115, 1), colour)      # cleared roads
    # Shape finer than the survey: only the light sees it.
    height = g.math("ADD", g.math("MULTIPLY", grain, g.math("MULTIPLY", stone, 9.0)), g.math("MULTIPLY", g.noise(at, .011, 4.0, .5), 1.6))
    height = g.math("ADD", height, g.math("MULTIPLY", g.math("MULTIPLY", crowns, far), 11.0))
    bump = g.add("ShaderNodeBump", inputs={"Height": height, "Strength": 1.0, "Distance": 1.0})
    return g.end(g.add("ShaderNodeBsdfDiffuse", inputs={"Color": colour, "Roughness": .3, "Normal": bump.outputs[0]}).outputs[0])


def painted():
    g = Graph("houses")
    colour = g.add("ShaderNodeVertexColor", layer_name="colour").outputs[0]
    return g.end(g.add("ShaderNodeBsdfDiffuse", inputs={"Color": colour}).outputs[0])


def leaves(image):
    g = Graph("trees")
    picture = g.add("ShaderNodeTexImage")
    picture.image = image
    body = g.add("ShaderNodeBsdfDiffuse", inputs={"Color": picture.outputs[0]}).outputs[0]
    mix = g.add("ShaderNodeMixShader", inputs={0: g.math("GREATER_THAN", picture.outputs[1], ALPHA), 1: g.add("ShaderNodeBsdfTransparent").outputs[0], 2: body})
    return g.end(mix.outputs[0])


# ---------------------------------------------------------------- the ground
def surface(name, place, faces, normal=None, uv=None):
    m = bpy.data.meshes.new(name)
    m.vertices.add(len(place))
    m.vertices.foreach_set("co", place.astype(np.float32).ravel())
    m.loops.add(faces.size)
    m.loops.foreach_set("vertex_index", faces.astype(np.int32).ravel())
    m.polygons.add(len(faces))
    m.polygons.foreach_set("loop_start", np.arange(0, faces.size, 3, dtype=np.int32))
    m.update(calc_edges=True)
    if uv is not None:
        m.uv_layers.new(name="uv").data.foreach_set("uv", uv[faces.ravel()].astype(np.float32).ravel())
    m.polygons.foreach_set("use_smooth", np.ones(len(faces), bool))
    if normal is not None:
        m.normals_split_custom_set_from_vertices(normal.astype(np.float32))
    o = bpy.data.objects.new(name, m)
    scene.collection.objects.link(o)
    return o


faces, place = data["faces"], data["place"]
# Rows go down to the south: turned so that the triangles look up.
a, b, c = place[faces[0, 0]], place[faces[0, 1]], place[faces[0, 2]]
turned = np.cross(b - a, c - a)[2] < 0
if turned:
    faces = faces[:, ::-1]
land = surface("ground", place, faces, data["normal"], data["uv"])
land.data.materials.append(ground())
land.cycles.shadow_terminator_geometry_offset = .2
if "close_faces" in data:
    faces = data["close_faces"]
    land = surface("close", data["close_place"], faces[:, ::-1] if turned else faces, None, data["close_uv"])
    land.data.materials.append(ground(True))
print("ground", len(faces), round(time.time() - t0, 1), "s", flush=True)

# ---------------------------------------------------------------- the houses: walls, and a roof under the snow
def village(h, rng):
    x, y, z, long, short, way, tall = h.T
    n = len(h)
    ux, uy, vx, vy = np.cos(way), np.sin(way), -np.sin(way), np.cos(way)
    big = short > 18
    rise = np.where(big, .08, .30) * short                             # height of the roof
    eaves = np.maximum(2.2, tall - rise)

    def at(a, b, c):
        return np.stack([x + ux * long * a + vx * short * b, y + uy * long * a + vy * short * b, z + c], 1)

    low = np.full(n, -3.0)
    out = np.where(big, 0, .9 / np.maximum(short, 1)) + .5               # the roof stands out from the walls
    far = np.where(big, 0, .9 / np.maximum(long, 1)) + .5
    drop = rise * (2 * out - 1)
    v = [at(a, b, low) for a, b in ((-.5, -.5), (.5, -.5), (.5, .5), (-.5, .5))] + [at(a, b, eaves) for a, b in ((-.5, -.5), (.5, -.5), (.5, .5), (-.5, .5))]
    v += [at(-.5, 0, eaves + rise), at(.5, 0, eaves + rise)]
    v += [at(-far, -out, eaves - drop + .3), at(far, -out, eaves - drop + .3), at(far, 0, eaves + rise + .3), at(-far, 0, eaves + rise + .3), at(far, out, eaves - drop + .3), at(-far, out, eaves - drop + .3)]
    f = np.array([(0, 1, 5), (0, 5, 4), (1, 2, 6), (1, 6, 5), (2, 3, 7), (2, 7, 6), (3, 0, 4), (3, 4, 7), (5, 6, 9), (7, 4, 8), (10, 11, 12), (10, 12, 13), (13, 12, 14), (13, 14, 15)])
    part = np.array([0] * 8 + [1] * 2 + [2] * 4)
    faces = (f[None] + 16 * np.arange(n)[:, None, None]).reshape(-1, 3)
    points = np.stack(v, 1).reshape(-1, 3)
    plaster, timber = np.array([.60, .56, .48]), np.array([.17, .105, .062])
    wood = rng.random(n)
    walls = np.where((wood < .35)[:, None], timber, plaster) * rng.uniform(.8, 1.15, n)[:, None]
    gable = np.where((wood < .75)[:, None], timber, plaster) * rng.uniform(.8, 1.15, n)[:, None]
    roof = np.where((rng.random(n) < .88)[:, None], np.array([.86, .87, .89]), np.array([.13, .11, .10]))
    colour = np.stack([walls, gable, roof], 1)[:, part].reshape(-1, 3)
    o = surface("houses", points, faces)
    o.data.polygons.foreach_set("use_smooth", np.zeros(len(faces), bool))
    layer = o.data.color_attributes.new("colour", "FLOAT_COLOR", "CORNER")
    layer.data.foreach_set("color", np.concatenate([np.repeat(colour, 3, 0), np.ones((len(faces) * 3, 1))], 1).astype(np.float32).ravel())
    o.data.materials.append(painted())


if len(data["houses"]):
    village(data["houses"], np.random.default_rng(7))

# ---------------------------------------------------------------- the trees of the game, only those of this part of the picture
middle, half = (FROM + TO) / 2, (TO - FROM) / 2


def here(wood):
    gap = np.abs((np.degrees(np.arctan2(wood[:, 0], wood[:, 1])) - middle + 180) % 360 - 180)
    reach = np.hypot(wood[:, 0], wood[:, 1])
    return wood[gap * np.radians(1) * np.maximum(reach, 1) < half * np.radians(1) * reach + 120]


wood, shade = here(data["wood"]), here(data["shade"])
known = set(bpy.data.objects)
bpy.ops.import_scene.gltf(filepath=os.path.join(ROOT, "public/assets/forest/forest.glb"))
models = {o.name: o for o in set(bpy.data.objects) - known if o.type == "MESH"}
picture = next(n.image for o in models.values() for n in o.data.materials[0].node_tree.nodes if n.type == "TEX_IMAGE" and n.image.colorspace_settings.name == "sRGB")
paint = leaves(picture)
KINDS = {0: ("spruce-1", "spruce-2", "spruce-3"), 1: ("snowy-1", "snowy-2", "snowy-3"), 2: ("larch-1", "larch-2"), 3: ("pine-1", "pine-2")}
LOOKS = list(json.load(open(os.path.join(ROOT, "src/render/forest/trees.json")))["trees"])


def scatter(name, points, size, turn, model):
    """One small copy of the model on each point."""
    m = bpy.data.meshes.new(name)
    m.vertices.add(len(points))
    m.vertices.foreach_set("co", points.astype(np.float32).ravel())
    for key, values in (("size", size), ("turn", turn)):
        m.attributes.new(key, "FLOAT", "POINT").data.foreach_set("value", values.astype(np.float32))
    o = bpy.data.objects.new(name, m)
    scene.collection.objects.link(o)
    tree = bpy.data.node_groups.new(name, "GeometryNodeTree")
    tree.interface.new_socket("Geometry", in_out="INPUT", socket_type="NodeSocketGeometry")
    tree.interface.new_socket("Geometry", in_out="OUTPUT", socket_type="NodeSocketGeometry")
    new, link = tree.nodes.new, tree.links.new
    start, stop = new("NodeGroupInput"), new("NodeGroupOutput")
    what = new("GeometryNodeObjectInfo")
    what.inputs["Object"].default_value = model
    what.inputs["As Instance"].default_value = True
    points_, copies = new("GeometryNodeMeshToPoints"), new("GeometryNodeInstanceOnPoints")
    big, way, axis = new("GeometryNodeInputNamedAttribute"), new("GeometryNodeInputNamedAttribute"), new("ShaderNodeCombineXYZ")
    big.inputs["Name"].default_value, way.inputs["Name"].default_value = "size", "turn"
    link(start.outputs[0], points_.inputs["Mesh"])
    link(points_.outputs[0], copies.inputs["Points"])
    link(what.outputs["Geometry"], copies.inputs["Instance"])
    link(next(s for s in big.outputs if s.enabled), copies.inputs["Scale"])
    link(next(s for s in way.outputs if s.enabled), axis.inputs[2])
    link(axis.outputs[0], copies.inputs["Rotation"])
    link(copies.outputs[0], stop.inputs[0])
    o.modifiers.new("trees", "NODES").node_group = tree
    return o


rng = np.random.default_rng(5)
planted = 0
if PAINTED:
    wood = wood[:0]
if "ALL" in os.environ:                                                # trial: the trees of the game are painted too
    shade[:, 5] //= 100
    wood, shade = np.concatenate([wood, shade]), shade[:0]
for kind, names in KINDS.items():
    mine = wood[wood[:, 5] == kind]
    which = rng.integers(0, len(names), len(mine))
    for k, name in enumerate(names):
        model, some = models[name], mine[which == k]
        model.data.materials.clear()
        model.data.materials.append(paint)
        model.hide_render = True
        if len(some):
            tall = max(v.co[2] for v in model.data.vertices)
            scatter("wood " + name, some[:, :3], some[:, 3] / tall, some[:, 4], model)
            planted += len(some)
        # Those that the game plants itself are not in the picture: only their shadow is.
        some = shade[shade[:, 5].astype(int) % 100 == LOOKS.index(name)]
        if len(some):
            tall = max(v.co[2] for v in model.data.vertices)
            scatter("shade " + name, some[:, :3], some[:, 3] / tall, some[:, 4], model).visible_camera = False
            planted += len(some)
print("trees", planted, round(time.time() - t0, 1), "s", flush=True)

# ---------------------------------------------------------------- light, camera, picture
sun = bpy.data.lights.new("sun", "SUN")
sun.energy, sun.angle = np.pi, np.radians(.53)
lamp = bpy.data.objects.new("sun", sun)
lamp.rotation_mode = "QUATERNION"
lamp.rotation_quaternion = Vector(data["sun"]).to_track_quat("Z", "Y")
scene.collection.objects.link(lamp)
world = bpy.data.worlds.new("sky")
scene.world = world
world.use_nodes = True
back = world.node_tree.nodes["Background"]
back.inputs[0].default_value = (1, 1, 1, 1)

camera = bpy.data.cameras.new("eye")
camera.type, camera.panorama_type = "PANO", "EQUIRECTANGULAR"
camera.latitude_min, camera.latitude_max = np.radians(LOW), np.radians(HIGH)
camera.longitude_min, camera.longitude_max = np.radians(-half), np.radians(half)
camera.clip_start, camera.clip_end = 1.0, 1e5
eye = bpy.data.objects.new("eye", camera)
eye.rotation_euler = (np.pi / 2, 0, -np.radians(middle))
scene.collection.objects.link(eye)
scene.camera = eye
r = scene.render
r.engine = "CYCLES"
r.resolution_x, r.resolution_y, r.resolution_percentage = round(TURN * (TO - FROM) / 360), round(TURN * (HIGH - LOW) / 360), 100
r.film_transparent, r.use_persistent_data = True, True
r.threads_mode, r.threads = "FIXED", int(os.environ.get("THREADS", 4))
cy = scene.cycles
cy.device, cy.samples, cy.use_adaptive_sampling, cy.adaptive_threshold = "CPU", SAMPLES, True, float(os.environ.get("NOISE", .03))
cy.use_denoising, cy.denoiser, cy.denoising_input_passes, cy.denoising_prefilter = True, "OPENIMAGEDENOISE", "RGB_ALBEDO_NORMAL", "ACCURATE"
cy.max_bounces, cy.diffuse_bounces, cy.transparent_max_bounces = 4, 4, 24
cy.caustics_reflective = cy.caustics_refractive = False
r.image_settings.file_format, r.image_settings.color_depth, r.image_settings.color_mode = "OPEN_EXR", "32", "RGBA"
scene.view_settings.view_transform = "Raw"
for light in LIGHTS:
    lamp.hide_render = light != "sun"
    back.inputs[1].default_value = float(light == "sky")
    r.filepath = f"{OUT}-{light}.exr"
    bpy.ops.render.render(write_still=True)
    im = bpy.data.images.load(r.filepath)
    a = np.empty(len(im.pixels), np.float32)
    im.pixels.foreach_get(a)
    a = a.reshape(im.size[1], im.size[0], 4)[::-1]
    np.save(f"{OUT}-{light}.npy", a)
    bpy.data.images.remove(im)
    os.remove(r.filepath)
    print(light, a.shape, "mean", a[..., :3].mean((0, 1)).round(3), round(time.time() - t0, 1), "s", flush=True)
