"""cy.py : small helpers to draw meshes with Blender (Cycles), for the pictures of the workshop only."""
# cy.py : quick Cycles pictures of numpy meshes. cy.shoot(list of (verts m, faces, x offset, color), out, W, H, views)
import bpy, numpy as np, math
from mathutils import Vector
def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
def mesh(name, v, f, smooth=True):
    me = bpy.data.meshes.new(name); me.from_pydata([tuple(p) for p in v], [], [tuple(int(i) for i in t) for t in f]); me.update()
    if smooth: me.polygons.foreach_set('use_smooth', [True]*len(me.polygons))
    ob = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(ob); return ob
def mat(name, color, rough=.55, metal=0):
    m = bpy.data.materials.new(name); m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*color, 1); b.inputs['Roughness'].default_value = rough; b.inputs['Metallic'].default_value = metal; return m
def light(kind, loc, energy, size=2, target=(0,0,1)):
    l = bpy.data.lights.new('l', kind); l.energy = energy
    if kind == 'AREA': l.size = size
    o = bpy.data.objects.new('l', l); o.location = loc; o.rotation_euler = (Vector(target)-Vector(loc)).to_track_quat('-Z','Y').to_euler(); bpy.context.scene.collection.objects.link(o)
def studio(target=(0,0,1)):
    light('AREA', (-2.5,-3.5,3.4), 260, 1.6, target); light('AREA', (3.4,-1.6,1.8), 70, 2.5, target); light('AREA', (1.5,3.2,2.6), 190, 1.5, target)
    w = bpy.data.worlds.new('w'); bpy.context.scene.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (.32,.36,.42,1); w.node_tree.nodes['Background'].inputs[1].default_value = .55
def camera(loc, target, fov=28, ortho=None):
    c = bpy.data.cameras.new('c'); o = bpy.data.objects.new('c', c); bpy.context.scene.collection.objects.link(o)
    o.location = loc; o.rotation_euler = (Vector(target)-Vector(loc)).to_track_quat('-Z','Y').to_euler(); c.angle = math.radians(fov); c.clip_start = .01
    if ortho: c.type = 'ORTHO'; c.ortho_scale = ortho
    bpy.context.scene.camera = o; return o
def render(out, W=900, H=900, samples=24):
    s = bpy.context.scene; s.render.engine = 'CYCLES'; s.cycles.device = 'CPU'; s.cycles.samples = samples; s.cycles.use_denoising = True
    s.render.resolution_x = W; s.render.resolution_y = H; s.render.image_settings.file_format = 'JPEG'; s.render.image_settings.quality = 90; s.render.filepath = out
    s.view_settings.view_transform = 'AgX' if 'AgX' in [i.identifier for i in s.view_settings.bl_rna.properties['view_transform'].enum_items] else s.view_settings.view_transform
    bpy.ops.render.render(write_still=True)
def ztop(v):  # model data in cm, Y up, facing +Z -> metres, Z up, facing -Y
    v = np.asarray(v)/100; return np.stack([v[:,0], -v[:,2], v[:,1]], 1)
