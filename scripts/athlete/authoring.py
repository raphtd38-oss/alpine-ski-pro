"""Blender -b --python scripts/athlete/authoring.py -- [path to BodyParts3D archive directory]."""
import csv
import io
import json
import sys
import zipfile
from collections import defaultdict
from pathlib import Path

import bpy
from mathutils import Vector

ROOT = Path(__file__).resolve().parents[2]
DEST = ROOT / 'artwork/athlete'
DEST.mkdir(parents=True, exist_ok=True)


def collection(name, parent):
    c = bpy.data.collections.new(name)
    parent.children.link(c)
    return c


def make_controls(rig):
    bpy.context.view_layer.objects.active = rig
    rig.show_in_front = True
    rig["IK"] = 0.0
    rig.id_properties_ui("IK").update(min=0, max=1, description="Mix authored IK and the original FK race actions")
    bpy.ops.object.mode_set(mode='EDIT')
    bones = rig.data.edit_bones
    chains = []
    for side in ['Left', 'Right']:
        for proximal, middle, endpoint in [('UpLeg', 'Leg', 'Ankle'), ('UpperArm', 'ForeArm', 'Hand')]:
            start = bones[side + proximal].head.copy()
            mid = bones[side + middle].head.copy()
            end = bones[side + endpoint].head.copy()
            line = (end - start).normalized()
            bend = (mid - start) - line * (mid - start).dot(line)
            for prefix, position in [('Target', end), ('Pole', mid + bend.normalized() * .35)]:
                bone = bones.new(prefix + ' ' + side + endpoint)
                bone.head = position
                bone.tail = position + Vector((0, 0, .065))
                bone.use_deform = False
            chains.append((side + middle, side + endpoint))
    bpy.ops.object.mode_set(mode='POSE')
    for joint, endpoint in chains:
        limb = rig.pose.bones[joint]
        limb.ik_stretch = 0
        limb.parent.ik_stretch = 0
        ik = limb.constraints.new('IK')
        ik.name = 'Contrôle ' + endpoint
        ik.target = ik.pole_target = rig
        ik.subtarget, ik.pole_subtarget = 'Target ' + endpoint, 'Pole ' + endpoint
        ik.chain_count = 2
        ik.use_stretch = False
        d = ik.driver_add('influence').driver
        v = d.variables.new()
        v.name = 'mix'
        v.targets[0].id = rig
        v.targets[0].data_path = '["IK"]'
        d.expression = 'mix'
    bpy.ops.object.mode_set(mode='OBJECT')


def make_racer():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.import_scene.gltf(filepath=str(ROOT / 'public/assets/racer/athlete-full.glb'))
    rig = next(o for o in bpy.context.scene.objects if o.type == 'ARMATURE')
    make_controls(rig)
    bpy.context.scene['Credits'] = 'Equipped Super-G rig supplied to Alpine Ski Pro. Face derived from MakeHuman HM08, CC0 1.0.'
    bpy.ops.wm.save_as_mainfile(filepath=str(DEST / 'Skieur-Super-G.blend'), compress=True)


def make_atlas(folder):
    # Element IDs can occur under many superclasses; instantiate each unique
    # source mesh once. Keep the most specific FMA identity and the native units.
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.preferences.filepaths.save_version = 0
    rows = defaultdict(list)
    concepts = defaultdict(list)
    with (folder / 'isa_element_parts.txt').open() as f:
        for cid, name, fid in list(csv.reader(f, delimiter='\t'))[1:]:
            rows[cid].append(fid)
            concepts[fid].append((cid, name))
    selected = {}
    groups = [('Os', 'FMA5018', (.78, .70, .52)), ('Muscles', 'FMA5022', (.52, .13, .10)),
              ('Tendons', 'FMA9721', (.83, .78, .61)), ('Ligaments', 'FMA25624', (.73, .67, .48)),
              ('Cartilages', 'FMA55107', (.44, .64, .73))]
    for label, root, color in groups:
        c = collection(label, bpy.context.scene.collection)
        mat = bpy.data.materials.new(label)
        mat.diffuse_color = (*color, 1)
        for fid in rows[root]:
            selected.setdefault(fid, (label, c, mat))
    counts = defaultdict(int)
    with zipfile.ZipFile(folder / 'isa_BP3D_4.0_obj_99.zip') as archive:
        entries = {Path(n).stem: n for n in archive.namelist() if n.endswith('.obj')}
        for fid, (label, c, mat) in selected.items():
            name = entries[fid]
            verts, polygons = [], []
            for line in io.TextIOWrapper(archive.open(name), encoding='latin1'):
                if line.startswith('v '):
                    verts.append(tuple(float(i) * .001 for i in line.split()[1:4]))
                elif line.startswith('f '):
                    polygons.append(tuple(int(i.split('/')[0]) - 1 for i in line.split()[1:]))
            cid, title = min(concepts[fid], key=lambda row: (len(rows[row[0]]),
                not row[1].startswith(('left ', 'right ')), -len(row[1])))
            mesh = bpy.data.meshes.new(fid)
            mesh.from_pydata(verts, [], polygons)
            mesh.materials.append(mat)
            obj = bpy.data.objects.new(title + ' · ' + fid, mesh)
            obj['FMA'], obj['BodyParts3D'] = cid, fid
            c.objects.link(obj)
            counts[label] += 1
    bpy.context.scene['Credits'] = 'BodyParts3D, © The Database Center for Life Science licensed under CC Attribution 4.0 International. Converted to metres and organized by Alpine Ski Pro.'
    bpy.ops.wm.save_as_mainfile(filepath=str(DEST / 'Anatomie-de-reference.blend'), compress=True)
    print('BODY_PARTS_COUNTS', json.dumps(counts, ensure_ascii=False))


bpy.context.preferences.filepaths.save_version = 0
arguments = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
if arguments:
    make_atlas(Path(arguments[0]))
else:
    make_racer()
