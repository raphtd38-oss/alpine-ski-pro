"""How much a net hides and how bright it is, with real strands: what the shader of the netting is held against.

    python twine.py out.json

Cycles renders ten metres of net made of round strands (twine of 3 mm, meshes of 50 mm) from several sides under
several suns, on nothing, without a sky. Out: for each case the share of the picture that it hides and its mean
light (1: a white sheet that faces the sun), beside what src/render/nets/shader.ts works out for the same angles."""
import json
import math
import sys

import bpy
import numpy as np
from mathutils import Vector

TWINE, MESH, MOST = .003, .05, 14
LONG, TALL = 10, 3
VIEWS = [(a, e) for a in (0, 45, 70, 80, 86) for e in (0, 20)]   # from the normal of the net, and from above (degrees)
SUNS = [(a, 33) for a in (-130, -50, 20, 100, 170)]
ALBEDO = (.8, .8, .8)                                            # grey: only the shape counts


def way(azimuth, elevation):
    a, e = math.radians(azimuth), math.radians(elevation)
    return Vector((math.cos(a) * math.cos(e), math.sin(a) * math.cos(e), math.sin(e)))


def shader(view, sun):
    """The sums of shader.ts: the net runs along y and up z, its normal is x."""
    vn, va, vh = max(abs(view.x), .01), view.y, view.z
    wide = [min(math.sqrt(v * v + vn * vn) / vn, MOST) for v in (va, vh)]
    part = [min(1, TWINE * w / MESH) for w in wide]

    def twine(axis):
        s, v = sun - axis * sun.dot(axis), view - axis * view.dot(axis)
        full = s.length
        c = max(-1, min(1, s.dot(v) / max(full * v.length, 1e-4)))
        return full * ((math.pi - math.acos(c)) * c + math.sqrt(1 - c * c)) / 4
    hides = 1 - (1 - part[0]) * (1 - part[1])
    return hides, (twine(Vector((0, 0, 1))) * part[0] + twine(Vector((0, 1, 0))) * part[1]) / sum(part)


def main(path):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    curve = bpy.data.curves.new("net", "CURVE")
    curve.dimensions, curve.bevel_depth, curve.bevel_resolution = "3D", TWINE / 2, 3
    for n in range(int(LONG / MESH) + 1):
        y = n * MESH - LONG / 2
        line = curve.splines.new("POLY"); line.points.add(1)
        line.points[0].co, line.points[1].co = (0, y, -TALL / 2, 1), (0, y, TALL / 2, 1)
    for n in range(int(TALL / MESH) + 1):
        z = n * MESH - TALL / 2
        line = curve.splines.new("POLY"); line.points.add(1)
        line.points[0].co, line.points[1].co = (0, -LONG / 2, z, 1), (0, LONG / 2, z, 1)
    material = bpy.data.materials.new("twine"); material.use_nodes = True
    nodes = material.node_tree; nodes.nodes.clear()
    diffuse, out = nodes.nodes.new("ShaderNodeBsdfDiffuse"), nodes.nodes.new("ShaderNodeOutputMaterial")
    diffuse.inputs[0].default_value = (*ALBEDO, 1); nodes.links.new(diffuse.outputs[0], out.inputs[0])
    curve.materials.append(material); scene.collection.objects.link(bpy.data.objects.new("net", curve))
    lamp = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN")); lamp.data.energy, lamp.data.angle = math.pi, math.radians(.53)
    camera = bpy.data.objects.new("camera", bpy.data.cameras.new("camera")); camera.data.type, camera.data.ortho_scale = "ORTHO", .35
    scene.collection.objects.link(lamp); scene.collection.objects.link(camera)
    scene.camera, scene.render.engine, scene.cycles.samples, scene.render.film_transparent = camera, "CYCLES", 64, True
    scene.render.resolution_x = scene.render.resolution_y = 128
    scene.render.image_settings.file_format, scene.render.use_persistent_data, scene.cycles.use_denoising = "OPEN_EXR", True, False
    rows = []
    for v in VIEWS:
        view = way(*v); camera.location = view * 20; camera.rotation_euler = (-view).to_track_quat("-Z", "Y").to_euler()
        for s in SUNS:
            sun = way(*s); lamp.rotation_euler = (-sun).to_track_quat("-Z", "Y").to_euler()
            scene.render.filepath = path + ".exr"; bpy.ops.render.render(write_still=True)
            image = bpy.data.images.load(path + ".exr"); size = image.size[0] * image.size[1] * 4
            seen = np.empty(size, np.float32); image.pixels.foreach_get(seen); bpy.data.images.remove(image)
            seen = seen.reshape(-1, 4); hides = float(seen[:, 3].mean()); light = float(seen[:, 0].mean() / max(hides, 1e-6) / ALBEDO[0])
            rows.append({"view": v, "sun": s, "cycles": [hides, light], "shader": list(shader(view, sun))})
    with open(path, "w") as file:
        json.dump(rows, file)
    a = np.array([r["cycles"] + r["shader"] for r in rows])
    print("hides: rms", np.sqrt(((a[:, 0] - a[:, 2]) ** 2).mean()).round(3), "light: rms", np.sqrt(((a[:, 1] - a[:, 3]) ** 2).mean()).round(3), "of", a[:, 1].mean().round(3))


if __name__ == "__main__":
    main(sys.argv[1])
