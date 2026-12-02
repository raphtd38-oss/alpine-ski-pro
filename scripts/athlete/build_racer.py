"""Build equipped glTF LODs from the unmodified game rig and the CC0 HM08 topology."""
import argparse
import gzip
import hashlib
import json
import struct
from pathlib import Path
from urllib.request import urlopen

import numpy as np

ROOT = Path(__file__).resolve().parents[2]
RACERS = ROOT / 'public/assets/racer'
REV = 'a8bc2d54ff0ac92e78ff71431b1023eda42bf482'
HEAD_SOURCE = 'https://raw.githubusercontent.com/makehumancommunity/makehuman/' + REV + '/makehuman/data/3dobjs/base.obj'
DIGEST = '8e761e6624b8f54536409135d1636da63b32486a90d4897f84e121d144f6fb4c'
DTYPES = {5121: 'u1', 5123: '<u2', 5125: '<u4', 5126: '<f4'}
SIZES = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}


class Glb:
    def __init__(self, path):
        raw = path.read_bytes()
        size = struct.unpack_from('<I', raw, 12)[0]
        self.doc = json.loads(raw[20:20 + size])
        self.bin = bytearray(raw[28 + size:28 + size + self.doc['buffers'][0]['byteLength']])

    def array(self, idx):
        a = self.doc['accessors'][idx]
        v = self.doc['bufferViews'][a['bufferView']]
        shape = (a['count'], SIZES[a['type']])
        dt = np.dtype(DTYPES[a['componentType']])
        offset = v.get('byteOffset', 0) + a.get('byteOffset', 0)
        return np.ndarray(shape, dtype=dt, buffer=self.bin, offset=offset,
                          strides=(v.get('byteStride', dt.itemsize * shape[1]), dt.itemsize)).copy()

    def add(self, values, kind='VEC3', component=5126, bounds=False, normalized=False):
        arr = np.asarray(values, dtype=DTYPES[component]).reshape(-1, SIZES[kind])
        self.bin.extend(bytes(-len(self.bin) % 4))
        offset = len(self.bin)
        self.bin.extend(arr.tobytes())
        views = self.doc['bufferViews']
        accessor = {'bufferView': len(views), 'componentType': component, 'count': len(arr), 'type': kind}
        views.append({'buffer': 0, 'byteOffset': offset, 'byteLength': arr.nbytes})
        if bounds:
            accessor.update(min=arr.min(axis=0).tolist(), max=arr.max(axis=0).tolist())
        if normalized:
            accessor['normalized'] = True
        self.doc['accessors'].append(accessor)
        return len(self.doc['accessors']) - 1

    def displacement(self, delta):
        arr = np.asarray(delta, dtype='<f4')
        used = np.flatnonzero(np.max(abs(arr), axis=1) > .000025).astype('<u2')
        values = arr[used]
        views = self.doc['bufferViews']
        def block(data):
            self.bin.extend(bytes(-len(self.bin) % 4))
            views.append({'buffer': 0, 'byteOffset': len(self.bin), 'byteLength': data.nbytes})
            self.bin.extend(data.tobytes())
            return len(views) - 1
        sparse = {'count': len(used), 'indices': {'bufferView': block(used), 'componentType': 5123},
                  'values': {'bufferView': block(values)}}
        self.doc['accessors'].append({'type':'VEC3','componentType':5126,'count':len(arr),
            'min': np.minimum(values.min(0), 0).tolist(), 'max': np.maximum(values.max(0), 0).tolist(),
            'sparse': sparse})
        return len(self.doc['accessors']) - 1

    def write(self, path):
        self.bin.extend(bytes(-len(self.bin) % 4))
        self.doc['buffers'][0]['byteLength'] = len(self.bin)
        header = json.dumps(self.doc, separators=(',', ':')).encode()
        header += b' ' * (-len(header) % 4)
        path.write_bytes(struct.pack('<4sII', b'glTF', 2, 28 + len(header) + len(self.bin)) +
                         struct.pack('<I4s', len(header), b'JSON') + header +
                         struct.pack('<I4s', len(self.bin), b'BIN\x00') + self.bin)


def normals(points, faces):
    cross = np.cross(points[faces[:, 1]] - points[faces[:, 0]], points[faces[:, 2]] - points[faces[:, 0]])
    summed = np.zeros_like(points)
    for col in faces.T:
        np.add.at(summed, col, cross)
    return summed / np.maximum(1e-12, np.linalg.norm(summed, axis=1, keepdims=True))


def smooth(low, high, x):
    t = np.clip((x - low) / (high - low), 0, 1)
    return t * t * (3 - 2 * t)


def head_surface(cache):
    path = cache / 'base.obj'
    if not path.exists():
        cache.mkdir(parents=True, exist_ok=True)
        with urlopen(HEAD_SOURCE, timeout=60) as response:
            path.write_bytes(response.read())
    if hashlib.sha256(path.read_bytes()).hexdigest() != DIGEST:
        raise ValueError('Unexpected revision of the MakeHuman base mesh')
    vertices, faces, group = [], [], ''
    for line in path.read_text().splitlines():
        if line.startswith('v '):
            vertices.append(tuple(map(float, line.split()[1:4])))
        elif line.startswith('g '):
            group = line.split()[1]
        elif line.startswith('f ') and group == 'body':
            polygon = [int(c.split('/')[0]) - 1 for c in line.split()[1:]]
            if min(vertices[i][1] for i in polygon) < 5.72:
                continue
            for k in range(1, len(polygon) - 1):
                faces.append([polygon[0], polygon[k], polygon[k + 1]])
    indices, faces = np.unique(np.array(faces), return_inverse=True)
    points = np.array(vertices)[indices]
    # Fit the eye line to the visor. Positive Z in HM08 faces the camera.
    points = (points - [0, 7.284, 1.245]) * [-.099, .104, -.099] + [0, 1.716, -.346]
    return points, faces.reshape(-1, 3)


def make_face(asset, points, faces):
    x, y, z = points.T
    front = smooth(.31, .355, -z)
    lips = np.exp(-((y - 1.623) / .012) ** 2 - (x / .039) ** 4) * front
    cheeks = np.exp(-((np.abs(x) - .051) / .026) ** 2 - ((y - 1.648) / .035) ** 2) * front
    shade = np.tile([.61, .335, .215], (len(x), 1))
    shade += lips[:, None] * [-.18, -.21, -.13] + cheeks[:, None] * [.04, -.027, -.017]
    skin = {'name': 'Visage • peau et lèvres', 'doubleSided': False,
            'pbrMetallicRoughness': {'metallicFactor': 0, 'roughnessFactor': .61}}
    material = len(asset.doc['materials'])
    asset.doc['materials'].append(skin)
    bone = next(i for i, joint in enumerate(asset.doc['skins'][0]['joints']) if asset.doc['nodes'][joint]['name'] == 'Head')
    joints = np.zeros((len(x), 4), dtype=np.uint8)
    joints[:, 0] = bone
    joints[:, 1] = next(i for i, joint in enumerate(asset.doc['skins'][0]['joints']) if asset.doc['nodes'][joint]['name'] == 'Neck')
    weights = np.zeros((len(x), 4))
    weights[:, 0] = smooth(1.565, 1.635, y)
    weights[:, 1] = 1 - weights[:, 0]
    joints[weights == 0] = 0
    attributes = {'POSITION': asset.add(points, bounds=True), 'NORMAL': asset.add(normals(points, faces)),
                  'COLOR_0': asset.add(np.column_stack([np.clip(shade * 255, 0, 255).round(), np.full(len(x), 255)]), 'VEC4', 5121, normalized=True),
                  'JOINTS_0': asset.add(joints, 'VEC4', 5121), 'WEIGHTS_0': asset.add(weights, 'VEC4')}
    jaw = smooth(1.66, 1.607, y) * smooth(.27, .355, -z) * (1 - smooth(.038, .074, abs(x)))
    blink = np.exp(-((np.abs(x) - .031) / .021) ** 4) * np.exp(-((y - 1.724) / .008) ** 2) * front
    deltas = []
    for weight, direction in [(jaw, [0, -.006, .0015]), (blink, [0, -.010, .001])]:
        delta = weight[:, None] * direction
        deltas.append({'POSITION': asset.add(delta, bounds=True), 'NORMAL': asset.add(normals(points + delta, faces) - normals(points, faces))})
    mesh = {'name': 'Visage de course', 'primitives': [{'attributes': attributes, 'indices': asset.add(faces, 'SCALAR', 5123),
            'material': material, 'targets': deltas}], 'weights': [0, 0], 'extras': {'targetNames': ['Jaw effort', 'Blink']}}
    asset.doc['scenes'][0]['nodes'].append(len(asset.doc['nodes']))
    asset.doc['nodes'].append({'name': 'Visage de course', 'mesh': len(asset.doc['meshes']), 'skin': 0})
    asset.doc['meshes'].append(mesh)


def fit_helmet(asset):
    # Open the lower centre of the shell and its rubber rim at the cheek cutouts.
    # The side/ear guards and rear of the original speed helmet stay intact.
    for mesh in asset.doc['meshes'][:3]:
        p = mesh['primitives'][0]
        pos = asset.array(p['attributes']['POSITION'])
        faces = asset.array(p['indices']).reshape(-1, 3)
        x, y, z = pos[faces].mean(axis=1).T
        if mesh is asset.doc['meshes'][0]:
            remove = (y > 1.604) & (z < -.195) & (abs(x) < .092)
        else:
            opening = 1.630 + .053 * smooth(.245, .344, -z)
            remove = (z < -.264) & (y < opening) & (abs(x) < .095)
        if np.any(remove):
            p['indices'] = asset.add(faces[~remove], 'SCALAR', 5123)


def accessory(asset, name, vertices, faces, material, joints, attrs=None, existing=None):
    pts = np.array(vertices)
    tri = np.array(faces).reshape(-1, 3)
    skin = np.zeros((len(pts), 4), dtype=np.uint8)
    skin[:, 0] = joints
    weights = np.zeros((len(pts), 4))
    weights[:, 0] = 1
    attr = {'POSITION': asset.add(pts, bounds=True), 'NORMAL': asset.add(normals(pts, tri)),
            'JOINTS_0': asset.add(skin, 'VEC4', 5121), 'WEIGHTS_0': asset.add(weights, 'VEC4'), **(attrs or {})}
    prim = {'attributes': attr, 'indices': asset.add(tri, 'SCALAR', 5123), 'material': material}
    if existing is not None:
        asset.doc['meshes'][existing]['primitives'] = [prim]
        return
    asset.doc['scenes'][0]['nodes'].append(len(asset.doc['nodes']))
    asset.doc['nodes'].append({'name': name, 'mesh': len(asset.doc['meshes']), 'skin': 0})
    asset.doc['meshes'].append({'name': name, 'primitives': [prim]})


def head_equipment(asset):
    # The donor goggles were a closed ellipsoid. Fit a curved shield, a bridge
    # relief over the nose, foam backing and a strap following the helmet.
    # A continuous shell and bound rim have a high brow over the lens, lower ear guards
    # and an occipital extension. A raised narrow stripe follows the same crown.
    def shell(theta, elevation, offset=0):
        c, sn = np.cos(theta), np.sin(theta)
        floor = 1.634 + .119*smooth(-.05, .58, c) + .022*max(0, -c)**2
        radius = np.cos(elevation)
        return [(.124+offset)*sn*radius, floor+(1.875+offset-floor)*np.sin(elevation),
                -.248-(.147+offset)*c*radius]
    for idx in (1, 2, 5):
        pts, faces, uv = [], [], []
        angles = np.linspace(-np.pi,np.pi,65) if idx != 5 else np.linspace(-.036,.036,5)
        levels = np.linspace(0,np.pi/2-.001,16) if idx==1 else (
            np.linspace(-.017,.03,4) if idx==2 else np.linspace(.28,np.pi/2-.012,20))
        for row, elevation in enumerate(levels):
            for col, theta in enumerate(angles):
                pts.append(shell(theta,elevation,.001 if idx!=1 else 0))
                uv.append([(theta+np.pi)/(2*np.pi),elevation/(np.pi/2)])
                if row and col:
                    k=row*len(angles)+col; n=len(angles)
                    faces.extend([(k-n-1,k,k-n),(k-n-1,k-1,k)])
        mat=asset.doc['meshes'][idx]['primitives'][0]['material']
        asset.doc['materials'][mat]['doubleSided']=True
        accessory(asset,'',pts,faces,mat,4,{'TEXCOORD_0':asset.add(uv,'VEC2')},idx)
    for idx, width, inset, height in [(3, .107, .006, .038), (4, .102, 0, .034)]:
        pts, faces, uv = [], [], []
        for row in range(5):
            v = row / 4
            for col in range(33):
                u = col / 32
                t = 2*u - 1
                x = width*t
                low = 1.712 - height * (1 - .28 * abs(t)**3) + .019 * np.exp(-(t/.18)**2)
                high = 1.718 + height * (1 - .38 * abs(t)**4)
                pts.append([x, (1-v)*low + v*high, -.393 + .084*t*t + inset - .003*np.sin(v*np.pi)])
                uv.append([u, 1-v])
                if row and col:
                    k = row*33 + col
                    faces.extend([(k-34,k,k-33), (k-34,k-1,k)])
        mat = asset.doc['meshes'][idx]['primitives'][0]['material']
        accessory(asset, '', pts, faces, mat, 4, {'TEXCOORD_0': asset.add(uv,'VEC2')}, idx)
    rubber = len(asset.doc['materials'])
    asset.doc['materials'].append({'name':'Textile du col et sangle de masque', 'doubleSided': True,
        'pbrMetallicRoughness': {'baseColorFactor':[.026,.042,.055,1],'metallicFactor':0,'roughnessFactor':.87}})
    # Tubular collars and straps have circumferential seams, not exposed open triangles.
    for name, joint, width, depth, z0, levels, start, end in [
        ('Col montant de la combinaison', 3, .088, .089, -.218, [1.521,1.535,1.573,1.583],0,2*np.pi),
        ('Sangle du masque de vitesse', 4, .125, .145, -.248, [1.709,1.714,1.738,1.742],.81,2*np.pi-.81)]:
        pts, faces = [], []
        for row, y in enumerate(levels):
            for col, theta in enumerate(np.linspace(start,end,49)):
                radius = 1 if row in (1,2) else .97
                pts.append([width*radius*np.sin(theta),y,z0-depth*radius*np.cos(theta)])
                if row and col:
                    k = row*49+col
                    faces.extend([(k-50,k,k-49),(k-50,k-1,k)])
        accessory(asset, name, pts, faces, rubber, joint)
    # Eye centres use the bilateral HM08 landmarks. Both eyes sit under the shield.
    pts, tri, colors = [], [], []
    for side in (-1, 1):
        start = len(pts)
        for row, a in enumerate(np.linspace(.012,np.pi-.012,19)):
            for col, phi in enumerate(np.linspace(0,2*np.pi,33)):
                pts.append([side*.0305+.012*np.sin(a)*np.cos(phi),
                    1.716+.012*np.sin(a)*np.sin(phi),-.346-.012*np.cos(a)])
                colors.append(([14,15,15,255] if a < .19 else [51,68,59,255] if a < .48 else [217,206,190,255]))
                if row and col:
                    k = start+row*33+col
                    tri.extend([(k-34,k-1,k),(k-34,k,k-33)])
    eye = len(asset.doc['materials'])
    asset.doc['materials'].append({'name':'Yeux et cornées', 'doubleSided': True,
        'pbrMetallicRoughness':{'metallicFactor':0,'roughnessFactor':.22}})
    accessory(asset,'Yeux',pts,tri,eye,4,{'COLOR_0':asset.add(colors,'VEC4',5121,normalized=True)})


def fitted_bib(asset):
    """Cut a vest from the bound torso so its shoulders and number follow the athlete."""
    body = asset.doc['meshes'][0]['primitives'][0]
    a = body['attributes']
    points, normal = asset.array(a['POSITION']), asset.array(a['NORMAL'])
    joints, weights = asset.array(a['JOINTS_0']), asset.array(a['WEIGHTS_0'])
    trunk = np.sum(weights * np.isin(joints, [0, 1, 2, 3, 5, 9, 23, 24]), axis=1)
    triangles = asset.array(body['indices']).reshape(-1, 3)
    x, y, z = points.T
    neck_cut = .066*np.exp(-(x/.079)**2) * smooth(.04, .25, -z)
    arm_cut = .091*smooth(.125,.213,abs(x))
    boundaries = np.column_stack([y-1.135, 1.524-neck_cut-arm_cut-y, .205-abs(x), trunk-.68])
    # Cut triangles at the pattern boundary, retaining interpolated normals and skin weights.
    # Selecting whole faces here gives a visibly serrated neckline in the start close-up.
    pts, norm, bone_ids, influences, out_faces = [], [], [], [], []
    lookup = {}
    def vertex(triangle, bary):
        key = tuple(sorted((int(i),round(float(b),7)) for i,b in zip(triangle,bary) if b>1e-7))
        if key not in lookup:
            lookup[key] = len(pts)
            n = bary @ normal[triangle]
            n /= max(1e-10,np.linalg.norm(n))
            pts.append(bary @ points[triangle] + n*.008)
            norm.append(n)
            distribution = np.bincount(joints[triangle].ravel(),
                weights=(bary[:,None]*weights[triangle]).ravel(),minlength=25)
            bones = np.argsort(-distribution,kind='stable')[:4]
            values = distribution[bones]
            bone_ids.append(np.where(values>0,bones,0))
            influences.append(values/values.sum())
        return lookup[key]
    for triangle in triangles:
        limits = boundaries[triangle]
        if np.any(limits.max(axis=0) < 0):
            continue
        polygon = list(np.eye(3))
        for boundary in limits.T:
            if boundary.min() >= 0 or not polygon:
                continue
            clipped = []
            previous = polygon[-1]
            for current in polygon:
                a, b = previous@boundary, current@boundary
                if (a>=0) != (b>=0):
                    clipped.append(previous + (current-previous)*(a/(a-b)))
                if b>=0:
                    clipped.append(current)
                previous = current
            polygon = clipped
        ids = [vertex(triangle,b) for b in polygon]
        out_faces.extend((ids[0],ids[k],ids[k+1]) for k in range(1,len(ids)-1))
    pts, norm = np.array(pts), np.array(norm)
    # Face and back each receive a full upright number. The join runs under each arm.
    uv = np.stack([np.clip(.5 + np.where(norm[:, 2] < 0, -pts[:,0], pts[:,0]) / .44, 0, 1),
                   np.clip((1.452-pts[:,1]) / .317, 0, 1)], axis=1)
    bib = next(m for m in asset.doc['meshes'] if m['name']=='Race bib overlay front')['primitives'][0]
    bib.update(indices=asset.add(out_faces,'SCALAR',5123), attributes={
        'POSITION':asset.add(pts,bounds=True),'NORMAL':asset.add(norm),'TEXCOORD_0':asset.add(uv,'VEC2'),
        'JOINTS_0':asset.add(bone_ids,'VEC4',5121),'WEIGHTS_0':asset.add(influences,'VEC4')})
    asset.doc['materials'][bib['material']]['doubleSided'] = True


def animation_bounds(asset):
    for animation in asset.doc['animations']:
        for sampler in animation['samplers']:
            index = sampler['input']
            accessor = asset.doc['accessors'][index]
            if 'min' not in accessor:
                time = asset.array(index)
                accessor.update(min=time.min(axis=0).tolist(), max=time.max(axis=0).tolist())


def cuff_hinges(asset):
    nodes = asset.doc['nodes']
    for side in ('Left', 'Right'):
        foot = next(node for node in nodes if node['name'] == side + 'Foot')
        # All boot parts share the foot's bind frame. Move the upper buckles and
        # the cuff together around the ankle, leaving the lower shell on the ski.
        pivot = -np.array(foot['translation'])
        moving = []
        buckle = 0
        for child in foot['children']:
            node = nodes[child]
            part = node['name'].split(' / ')[-1]
            if part.startswith('buckle ') and 'ladder strap' in part:
                buckle = int(part.split()[1])
            if part in ('articulated race cuff', 'soft ankle lining', 'power strap') or (
                    part.startswith('buckle ') and buckle >= 3):
                moving.append(child)
                node['translation'] = (np.asarray(node.get('translation', [0, 0, 0])) - pivot).tolist()
        foot['children'] = [i for i in foot['children'] if i not in moving] + [len(nodes)]
        nodes.append({'name': side + ' cuff hinge', 'translation': pivot.tolist(), 'children': moving})


def muscle_targets(asset):
    mesh = asset.doc['meshes'][0]
    p = mesh['primitives'][0]
    pos = asset.array(p['attributes']['POSITION'])
    normal = asset.array(p['attributes']['NORMAL'])
    x, y, z = pos.T
    # Millimetric garment displacement along the surface normal, no skeletal scale.
    names, targets = [], []
    for sign, side in [(-1, 'L'), (1, 'R')]:
        thigh = np.exp(-((y - .755) / .159) ** 2 - ((x - sign * .16) / .105) ** 2)
        front = smooth(.02, .22, -z)
        quad = thigh * front * (.002 + .005 * smooth(0, .9, -normal[:, 2]))
        posterior = np.exp(-((y - .90) / .17) ** 2 - ((x - sign * .14) / .11) ** 2) * smooth(-.09, .07, z)
        calf = np.exp(-((y - .397) / .103) ** 2 - ((x - sign * .17) / .078) ** 2) * smooth(-.23, -.05, z)
        for name, extent in [('Quadriceps', quad), ('Posterior', posterior * .005 + calf * .003)]:
            names.append(name + ' ' + side)
            targets.append({'POSITION': asset.displacement(normal * extent[:, None])})
    thorax = np.exp(-((y - 1.374) / .117) ** 2) * (1 - smooth(.155, .231, abs(x)))
    names.append('Respiration')
    targets.append({'POSITION': asset.displacement(normal * (thorax * .004)[:, None])})
    for sign, side in [(-1, 'L'), (1, 'R')]:
        medial = np.exp(-((x-sign*.103)/.066)**2 - ((y-.795)/.138)**2 - ((z+.085)/.10)**2)
        shoulder = np.exp(-((x-sign*.247)/.079)**2 - ((y-1.427)/.075)**2 - ((z+.170)/.105)**2)
        for label, extent in [('Adductors', medial*.0035),('Deltoid', shoulder*.003)]:
            names.append(label + ' ' + side)
            targets.append({'POSITION':asset.displacement(normal * extent[:,None])})
    core = np.exp(-(x/.135)**2-((y-1.15)/.125)**2)
    lumbar = np.exp(-(x/.102)**2-((y-1.13)/.115)**2) * smooth(-.045,.045,z)
    names.extend(['Core brace','Lumbar support'])
    targets.extend([{'POSITION':asset.displacement(normal * (extent*.003)[:,None])} for extent in (core,lumbar)])
    mesh.update(weights=[0] * len(names), extras={**mesh.get('extras', {}), 'targetNames': names})
    p['targets'] = targets


def motion_clips(asset, path):
    motion = json.loads(gzip.decompress(path.read_bytes()))
    node = {n['name']: i for i, n in enumerate(asset.doc['nodes'])}
    expected = len(motion['joints'])
    for clip in motion['clips']:
        samples, times = clip['samples'], clip['times']
        if len(samples) != len(times) or any(t1 <= t0 for t0, t1 in zip(times, times[1:])):
            raise ValueError('Invalid sample clock: ' + clip['name'])
        time = asset.add(times, 'SCALAR', bounds=True)
        samplers, channels = [], []
        def channel(name, prop, values, kind):
            output = asset.add(values, kind)
            channels.append({'sampler':len(samplers),'target':{'node':node[name],'path':prop}})
            samplers.append({'input':time,'output':output,'interpolation':'LINEAR'})
        channel('Hips','translation',[s['translation'] for s in samples],'VEC3')
        for j in range(expected):
            q = np.array([s['rotations'][j] for s in samples])
            if np.max(np.abs(q-q[0])) < 1e-5:
                continue
            q /= np.linalg.norm(q, axis=1, keepdims=True)
            for i in range(1,len(q)):
                if np.dot(q[i-1],q[i]) < 0:
                    q[i] = -q[i]
            channel(motion['joints'][j],'rotation',q,'VEC4')
        for j, name in enumerate(('ONE seamless fused skinned athlete body', 'Visage de course')):
            channel(name,'weights',np.array([s['weights'][j] for s in samples]).flatten(),'SCALAR')
        asset.doc['animations'].append({'name':clip['name'],'channels':channels,'samplers':samplers})


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--cache', type=Path, required=True)
    args = parser.parse_args()
    face, indices = head_surface(args.cache)
    for lod in ('mobile', 'full'):
        asset = Glb(RACERS / f'seamless-{lod}.glb')
        fit_helmet(asset)
        fitted_bib(asset)
        animation_bounds(asset)
        head_equipment(asset)
        cuff_hinges(asset)
        muscle_targets(asset)
        make_face(asset, face, indices)
        archive = ROOT / 'artwork/athlete/mouvements.json.gz'
        if archive.is_file():
            motion_clips(asset, archive)
        path = RACERS / f'athlete-{lod}.glb'
        asset.write(path)
        print(path.name, path.stat().st_size, 'bytes,', len(face), 'facial vertices')


if __name__ == '__main__':
    main()
