"""Blender lights the trees (docs/FORET.md): needs its Python module, bpy.

Near the piste a tree is its branches: Cycles finds how much of the light of the
sky each point of them gets, through the crown and back from the snow below.
A distant tree is a picture turned to the eye. Cycles takes it with the sun all
round the tree, 33 degrees high, then under the sky alone: the branches shade
each other and pass the light on. With the sun at the angle f from the side of
the eye, to the right, a point sends back c0 + c1 cos f + c2 sin f of its light,
very nearly, and under a white sky K0 + K1 c0. The game keeps c0, c1 and c2.
"""
import os
import tempfile
import time

import bpy
import numpy as np
from mathutils import Matrix, Vector

SUN_HEIGHT, TURNS = np.radians(33), 8
SAMPLES, THREADS = int(os.environ.get("SAMPLES", 96)), int(os.environ.get("THREADS", os.cpu_count()))
CUT = .25                       # part of a texel that a twig must cover to stop the light
FLOOR = .5                      # half snow in the sun, half forest floor
RAISED = .006                   # metres: where the light is measured, over the branch itself
LUMA = np.array([.2126, .7152, .0722])


class Studio:
    def __init__(self, A):
        bpy.ops.wm.read_factory_settings(use_empty=True)
        self.scene = scene = bpy.context.scene
        size = A['a'].shape[0]
        self.colour = self.image('colour', np.concatenate([A['c'], A['a'][..., None]], -1), size)
        self.relief = self.image('relief', np.concatenate([A['n'] * .5 + .5, np.ones((size, size, 1))], -1), size)
        self.plain, self.lit, self.bare = self.leaves(False), self.leaves(True), self.matt('bare', 1.)
        bpy.ops.mesh.primitive_plane_add(size=400, location=(0, 0, -.3))
        self.floor = bpy.context.object
        self.floor.data.materials.append(self.matt('floor', FLOOR))
        self.floor.visible_camera = False
        sun = bpy.data.lights.new('sun', 'SUN')
        sun.energy, sun.angle = np.pi, np.radians(.53)
        self.sun = self.add('sun', sun)
        scene.world = bpy.data.worlds.new('sky')
        scene.world.use_nodes = True
        self.sky = scene.world.node_tree.nodes['Background'].inputs[1]
        scene.world.node_tree.nodes['Background'].inputs[0].default_value = (1, 1, 1, 1)
        lens = bpy.data.cameras.new('eye')
        lens.type, lens.sensor_fit, lens.clip_end = 'ORTHO', 'VERTICAL', 400
        self.eye = scene.camera = self.add('eye', lens)
        r, c = scene.render, scene.cycles
        r.engine, r.film_transparent, r.use_persistent_data, r.resolution_percentage = 'CYCLES', True, True, 100
        r.threads_mode, r.threads = 'FIXED', THREADS
        c.device, c.max_bounces, c.diffuse_bounces, c.transparent_max_bounces, c.use_adaptive_sampling = 'CPU', 5, 5, 64, False
        c.denoiser, c.denoising_input_passes, c.denoising_prefilter = 'OPENIMAGEDENOISE', 'RGB_ALBEDO_NORMAL', 'ACCURATE'
        c.pixel_filter_type = 'BOX'             # a texel holds its own square and nothing else
        r.image_settings.file_format, r.image_settings.color_depth, r.image_settings.color_mode = 'OPEN_EXR', '32', 'RGBA'
        r.bake.target, r.bake.use_pass_direct, r.bake.use_pass_indirect, r.bake.use_pass_color = 'VERTEX_COLORS', True, True, False
        scene.view_settings.view_transform = 'Raw'
        self.tree = None

    def add(self, name, data):
        o = bpy.data.objects.new(name, data)
        o.rotation_mode = 'QUATERNION'
        self.scene.collection.objects.link(o)
        return o

    def image(self, name, pixels, size):
        im = bpy.data.images.new(name, size, size, alpha=True, float_buffer=True, is_data=True)
        im.alpha_mode = 'CHANNEL_PACKED'
        im.pixels.foreach_set(pixels[::-1].astype(np.float32).ravel())
        im.update()
        im.pack()
        return im

    def matt(self, name, white):
        m = bpy.data.materials.new(name)
        m.use_nodes = True
        t = m.node_tree
        t.nodes.clear()
        body, end = t.nodes.new('ShaderNodeBsdfDiffuse'), t.nodes.new('ShaderNodeOutputMaterial')
        body.inputs[0].default_value = (white, white, white, 1)
        t.links.new(body.outputs[0], end.inputs[0])
        return m

    def leaves(self, lit):
        """What the trees are made of: what Cycles lights, or their colour alone. As in the game a card has one side."""
        m = bpy.data.materials.new('lit' if lit else 'plain')
        m.use_nodes = True
        t = m.node_tree
        t.nodes.clear()
        new = lambda kind: t.nodes.new('ShaderNode' + kind)
        tex, cut, side, both, body, hole, mix, end = map(new, ('TexImage', 'Math', 'NewGeometry', 'Math', 'BsdfDiffuse' if lit else 'Emission', 'BsdfTransparent', 'MixShader', 'OutputMaterial'))
        tex.image, cut.operation, cut.inputs[1].default_value, both.operation = self.colour, 'GREATER_THAN', CUT, 'SUBTRACT'
        both.use_clamp = True
        links = [(tex.outputs[0], body.inputs[0]), (tex.outputs[1], cut.inputs[0]), (cut.outputs[0], both.inputs[0]), (side.outputs['Backfacing'], both.inputs[1]),
                 (both.outputs[0], mix.inputs[0]), (hole.outputs[0], mix.inputs[1]), (body.outputs[0], mix.inputs[2]), (mix.outputs[0], end.inputs[0])]
        if lit:
            bump, way = new('TexImage'), new('NormalMap')
            bump.image = self.relief
            links += [(bump.outputs[0], way.inputs['Color']), (way.outputs[0], body.inputs['Normal'])]
        for a, b in links:
            t.links.new(a, b)
        return m

    def model(self, name, mesh, material, raised=0.):
        m = bpy.data.meshes.new(name)
        f = mesh['f']
        m.vertices.add(len(mesh['v']))
        m.vertices.foreach_set('co', (mesh['v'] + mesh['n'] * raised).astype(np.float32).ravel())
        m.loops.add(f.size)
        m.loops.foreach_set('vertex_index', f.astype(np.int32).ravel())
        m.polygons.add(len(f))
        m.polygons.foreach_set('loop_start', np.arange(0, f.size, 3, dtype=np.int32))
        m.update(calc_edges=True)
        uv = mesh['uv'][f.ravel()] * [1, -1] + [0, 1]
        m.uv_layers.new(name='uv').data.foreach_set('uv', uv.astype(np.float32).ravel())
        m.polygons.foreach_set('use_smooth', np.ones(len(f), bool))
        m.normals_split_custom_set_from_vertices(mesh['n'].astype(np.float32))
        m.materials.append(material)
        return self.add(name, m)

    def show(self, mesh):
        if self.tree:
            bpy.data.objects.remove(self.tree)
        self.tree = self.model('tree', mesh, self.lit)

    def sky_light(self, mesh):
        """Light of a white sky at each point of the tree, 1 where nothing hides it."""
        self.show(mesh)
        twin = self.model('twin', mesh, self.bare, RAISED)
        # Light is measured on it, and no ray sees it.
        for ray in ('camera', 'diffuse', 'glossy', 'transmission', 'volume_scatter', 'shadow'):
            setattr(twin, 'visible_' + ray, False)
        light = twin.data.color_attributes.new('light', 'FLOAT_COLOR', 'POINT')
        twin.data.color_attributes.active_color = light
        self.sun.hide_render, self.sky.default_value = True, 1.
        self.scene.cycles.samples, self.scene.cycles.use_denoising = 256, False
        self.scene.render.use_persistent_data = False       # or it keeps the light of the last picture
        bpy.ops.object.select_all(action='DESELECT')
        twin.select_set(True)
        bpy.context.view_layer.objects.active = twin
        bpy.ops.object.bake(type='DIFFUSE')
        out = np.empty(len(mesh['v']) * 4, np.float32)
        twin.data.color_attributes['light'].data.foreach_get('color', out)
        bpy.data.objects.remove(twin)
        self.scene.render.use_persistent_data = True
        return out.reshape(-1, 4)[:, 0].astype(float)

    def shot(self, samples, denoise):
        c, r = self.scene.cycles, self.scene.render
        c.samples, c.use_denoising = samples, denoise
        r.filepath = os.path.join(tempfile.gettempdir(), f'tree-{os.getpid()}.exr')
        bpy.ops.render.render(write_still=True)
        im = bpy.data.images.load(r.filepath)
        a = np.empty(len(im.pixels), np.float32)
        im.pixels.foreach_get(a)
        a = a.reshape(im.size[1], im.size[0], 4)[::-1].astype(float)
        bpy.data.images.remove(im)
        os.remove(r.filepath)
        return a

    def picture(self, mesh, azimuth, box, w, h):
        """The tree of the last sky_light() seen from `azimuth`: colour, cover, light of each sun and light of the sky, texel by texel."""
        out = Vector((np.cos(azimuth), np.sin(azimuth), 0))
        right = Vector((0, 0, 1)).cross(out)
        self.eye.location = out * 100 + Vector((0, 0, sum(box) / 2))
        self.eye.rotation_quaternion = (-out).to_track_quat('-Z', 'Y')
        self.eye.data.ortho_scale = box[1] - box[0]
        self.scene.render.resolution_x, self.scene.render.resolution_y = w, h
        self.tree.data.materials[0] = self.plain
        self.sun.hide_render, self.sky.default_value = True, 0.
        plain = self.shot(64, False)
        cover = plain[..., 3]
        self.tree.data.materials[0] = self.lit
        self.sun.hide_render = False
        suns = []
        for k in range(TURNS):
            f = 2 * np.pi * k / TURNS
            way = (out * np.cos(f) + right * np.sin(f)) * np.cos(SUN_HEIGHT) + Vector((0, 0, np.sin(SUN_HEIGHT)))
            self.sun.rotation_quaternion = way.to_track_quat('Z', 'Y')
            suns.append(self.shot(SAMPLES, True)[..., :3] @ LUMA)
        self.sun.hide_render, self.sky.default_value = True, 1.
        sky = self.shot(SAMPLES, True)[..., :3] @ LUMA
        own = np.maximum(plain[..., :3] @ LUMA, 1e-5)
        return dict(c=plain[..., :3] / np.maximum(cover, 1e-6)[..., None], a=cover, suns=np.stack(suns) / own, sky=sky / own)
