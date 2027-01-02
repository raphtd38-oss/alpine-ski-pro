"""The pole of a safety net, modelled in Blender: a tube of polycarbonate of 35 mm with a round cap and two clips,
whose hooks hold the ropes of the net on the side of the piste.

    python pole.py ../../src/render/nets/pole.json [picture.png]

Up is +y from the snow; the piste is towards -x. The tube has a ring every quarter of a metre so that it can bend."""
import json
import math
import sys

import bpy
from mathutils import Vector

TALL, RADIUS, SIDES, RING = 2.04, .0175, 10, .255
UNDER = .06                                   # what of it is drawn under the snow (m)
CLIPS = (.075, 1.965)                         # heights of the clips; the net hangs between them
RED, DARK = (.56, .03, .028), (.018, .018, .02)


def lathe(name, profile, sides, closed_top):
    """A round body from a list of (radius, height)."""
    mesh, verts, faces = bpy.data.meshes.new(name), [], []
    for r, y in profile:
        verts += [(r * math.cos(2 * math.pi * k / sides), r * math.sin(2 * math.pi * k / sides), y) for k in range(sides)]
    for j in range(len(profile) - 1):
        faces += [(j * sides + k, j * sides + (k + 1) % sides, (j + 1) * sides + (k + 1) % sides, (j + 1) * sides + k) for k in range(sides)]
    if closed_top:
        verts.append((0, 0, profile[-1][1] + .001))
        faces += [((len(profile) - 1) * sides + k, (len(profile) - 1) * sides + (k + 1) % sides, len(verts) - 1) for k in range(sides)]
    mesh.from_pydata(verts, [], faces)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    for p in mesh.polygons:
        p.use_smooth = True
    return obj


def hook(name, height):
    """From the band out towards the net and up round its rope."""
    curve = bpy.data.curves.new(name, "CURVE")
    curve.dimensions, curve.bevel_depth, curve.bevel_resolution, curve.use_fill_caps = "3D", .0036, 1, True
    line = curve.splines.new("POLY")
    path = [(-.018, 0), (-.030, -.004), (-.041, .001), (-.046, .012), (-.043, .023)]
    line.points.add(len(path) - 1)
    for point, (x, z) in zip(line.points, path):
        point.co = (x, 0, height + z, 1)
    obj = bpy.data.objects.new(name, curve)
    bpy.context.collection.objects.link(obj)
    return obj


def build():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    rings = [(RADIUS, -UNDER)] + [(RADIUS, k * RING) for k in range(int(TALL / RING) + 1)]
    parts = [(lathe("tube", rings, SIDES, False), RED),
             (lathe("cap", [(RADIUS + .0024, TALL - .028), (RADIUS + .0024, TALL), (RADIUS * .85, TALL + .011), (RADIUS * .4, TALL + .017)], SIDES, True), DARK)]
    for i, h in enumerate(CLIPS):
        band = [(RADIUS + .0002, h - .017), (RADIUS + .0036, h - .015), (RADIUS + .0036, h + .015), (RADIUS + .0002, h + .017)]
        parts += [(lathe(f"band{i}", band, SIDES, False), DARK), (hook(f"hook{i}", h), DARK)]
    return parts


def export(parts, path):
    """One list of vertices, those that share place, normal and colour once."""
    places, normals, colours, indices, known = [], [], [], [], {}
    graph = bpy.context.evaluated_depsgraph_get()
    for obj, colour in parts:
        mesh = obj.evaluated_get(graph).to_mesh()
        mesh.calc_loop_triangles()
        for tri in mesh.loop_triangles:
            for corner in tri.loops:
                p, n = mesh.vertices[mesh.loops[corner].vertex_index].co, Vector(mesh.corner_normals[corner].vector)
                # Blender's z is up here, and its y along the net.
                key = tuple(round(v, 4) + 0. for v in (p.x, p.z, -p.y)) + tuple(round(v, 2) + 0. for v in (n.x, n.z, -n.y)) + (colour,)
                if key not in known:
                    known[key] = len(known)
                    places += key[:3]
                    normals += key[3:6]
                    colours.append(0 if colour is RED else 1)
                indices.append(known[key])
    with open(path, "w") as out:
        json.dump({"tall": TALL, "colours": [RED, DARK], "place": places, "normal": normals, "colour": colours, "index": indices}, out, separators=(",", ":"))
        out.write("\n")
    print(len(colours), "points", len(indices) // 3, "triangles")


def picture(parts, path):
    scene = bpy.context.scene
    for obj, colour in parts:
        material = bpy.data.materials.new(obj.name)
        material.use_nodes = True
        shader = material.node_tree.nodes["Principled BSDF"]
        shader.inputs["Base Color"].default_value, shader.inputs["Roughness"].default_value = (*colour, 1), .35
        obj.data.materials.append(material)
    sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
    sun.data.energy, sun.rotation_euler = 4, (math.radians(50), 0, math.radians(-60))
    camera = bpy.data.objects.new("camera", bpy.data.cameras.new("camera"))
    camera.data.type, camera.data.ortho_scale = "ORTHO", .16
    camera.location, camera.rotation_euler = (-.4, -.9, 2.1), (math.radians(82), 0, math.radians(-24))
    for obj in (sun, camera):
        scene.collection.objects.link(obj)
    world = scene.world = bpy.data.worlds.new("sky")
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs[0].default_value = (.5, .6, .8, 1)
    scene.camera, scene.render.engine, scene.cycles.samples = camera, "CYCLES", 48
    scene.render.resolution_x = scene.render.resolution_y = 500
    scene.view_settings.view_transform = "Standard"
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)


if __name__ == "__main__":
    made = build()
    export(made, sys.argv[1])
    if len(sys.argv) > 2:
        picture(made, sys.argv[2])
