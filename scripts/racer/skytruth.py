"""skytruth.py <posed.json from skyposed.cjs> <out.npz> [points along a side] [samples]
How much of the sky each point of the snow round the racer sees, by Cycles (docs/OMBRES.md)."""
import json, sys
import bpy, numpy as np

src, out = sys.argv[1:3]
size, samples = (int(v) for v in (sys.argv[3:5] + ['400', '256'][len(sys.argv) - 3:]))
d = json.load(open(src))
n, w, (x, z) = d['n'], d['w'], d['at']

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine, scene.cycles.device, scene.cycles.samples, scene.cycles.use_denoising = 'CYCLES', 'CPU', samples, False
scene.world = bpy.data.worlds.new('sky')
scene.world.light_settings.distance = 20


def solid(name, points, faces):
    """x, y up, z of the game becomes x, -z, y up here."""
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(np.stack([points[:, 0] - x, z - points[:, 2], points[:, 1]], 1).tolist(), [], faces.tolist())
    thing = bpy.data.objects.new(name, mesh)
    scene.collection.objects.link(thing)
    return thing


for k, part in enumerate(d['parts']):
    solid(f"{part['name']} {k}", np.reshape(part['positions'], (-1, 3)), np.reshape(part['indices'], (-1, 3)))
grid = (np.arange(n) / (n - 1) - .5) * w
gx, gz = np.meshgrid(grid, grid)
i = np.arange(n * n).reshape(n, n)
a, b, c, e = i[:-1, :-1].ravel(), i[:-1, 1:].ravel(), i[1:, 1:].ravel(), i[1:, :-1].ravel()
snow = solid('snow', np.stack([gx.ravel() + x, np.array(d['snow']), gz.ravel() + z], 1), np.stack([a, e, c, b], 1))
corner = np.zeros(len(snow.data.loops), int)
snow.data.loops.foreach_get('vertex_index', corner)
snow.data.uv_layers.new(name='uv').data.foreach_set('uv', (np.stack([gx.ravel(), gz.ravel()], 1) / w + .5)[corner].ravel())

picture = bpy.data.images.new('sky', size, size, float_buffer=True)
material = bpy.data.materials.new('snow')
material.use_nodes = True
node = material.node_tree.nodes.new('ShaderNodeTexImage')
node.image, material.node_tree.nodes.active = picture, node
snow.data.materials.append(material)
bpy.context.view_layer.objects.active = snow
snow.select_set(True)
bpy.ops.object.bake(type='AO', margin=0)
pixels = np.zeros(size * size * 4, np.float32)
picture.pixels.foreach_get(pixels)
sky = pixels.reshape(size, size, 4)[:, :, 0]
np.savez(out, sky=sky)
print(out, 'mean', sky.mean().round(3), 'least', sky.min().round(3))
