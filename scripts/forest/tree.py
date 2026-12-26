"""The trees of the forest: python tree.py <folder of branch.py> <out.glb> <cells.json>

A tree near the piste is a trunk and branches cut out of the pictures of
branch.py, folded along their stem and bent as on the tree. A distant one is a
picture of that same tree. Blender lights both (light.py). Everything shares one
atlas. See docs/FORET.md.
"""
import io
import json
import os
import struct
import sys
import numpy as np
from PIL import Image
from scipy import ndimage
from branch import srgb
from light import FLOOR, LUMA, TURNS, Studio
from wood import lin, noise, unit

SIZE = 2048
LONG, HALF = 2.56, .64          # metres that a picture of a branch covers
UP = np.array([0, 0, 1.])

# ---------------------------------------------------------------- the atlas
TOPS = ['spruceA-light', 'spruceB-light', 'spruceA-heavy', 'spruceB-heavy', 'pine', 'larchA', 'larchB']
CELL = {}
for k, name in enumerate(['spruceA-light/top', 'spruceB-light/top', 'spruceA-heavy/top', 'spruceB-heavy/top',
                          'spruceA-light/under', 'spruceB-light/under', 'pine/top', 'pine/under', 'larchA/top', 'larchB/top']):
    CELL[name] = (512 * (k % 4), 256 * (k // 4), 512, 256)
for k, name in enumerate(['spruce/bark', 'larch/bark']):
    CELL[name] = (1024 + 512 * k, 512, 512, 256)
for k, name in enumerate(TOPS):
    CELL[name + '/side'] = (512 * (k % 4), 768 + 128 * (k // 4), 512, 128)
SPAN = {name: ((.20, .44) if name == 'pine' else (.44, .20)) for name in TOPS}


# In the smaller pictures that a graphics card makes of the atlas, a cell takes
# some of its neighbours: a line would run along the branches. Around the needles
# GAP texels stay empty, and the bark, which is full, stops WIDE before its edge
# and is used from 8 texels further in.
GAP, WIDE = 6, 16


def bark(rng, colour, furrow, plate, tone):
    """Bark along x, closed around y."""
    size = (512 - 2 * WIDE - 16, 256 - 2 * WIDE - 16)
    h = noise(size, plate, rng) * .6 + noise(size, [p * .35 for p in plate], rng) * .4
    cut = np.clip((h - .30) / .25, 0, 1)
    c = (furrow * (1 - cut[..., None]) + colour * cut[..., None]) * (1 + tone * (noise(size, 2.2, rng) - .5))[..., None]
    g = np.gradient(ndimage.gaussian_filter(np.minimum(h, .62), 1, mode='wrap') * 14)
    n = unit(np.stack([-g[0], g[1], np.ones_like(h)], -1))
    turn = lambda a: np.swapaxes(np.pad(a, [(WIDE + 8, WIDE + 8)] * 2 + [(0, 0)] * (a.ndim - 2), mode='wrap'), 0, 1)
    a = np.zeros((256, 512))
    a[WIDE:-WIDE, WIDE:-WIDE] = 1
    return dict(c=turn(c), n=turn(n), a=a)


def paste(into, name, shot):
    x, y, w, h = CELL[name]
    assert shot['a'].shape == (h, w), (name, shot['a'].shape)
    for k in 'cna':
        into[k][y:y + h, x:x + w] = shot[k]
    if not name.endswith('bark'):
        clear = np.zeros((h, w))
        clear[GAP:-GAP, GAP:-GAP] = 1
        into['a'][y:y + h, x:x + w] *= clear


def atlas(folder):
    A = dict(c=np.zeros((SIZE, SIZE, 3)), n=np.tile([0, 0, 1.], (SIZE, SIZE, 1)), a=np.zeros((SIZE, SIZE)))
    for name in TOPS:
        d = np.load(f'{folder}/{name}.npz')
        for view in ('top', 'under', 'side'):
            if f'{name}/{view}' in CELL:
                paste(A, f'{name}/{view}', {k: d[f'{view}_{k}'] for k in 'cna'})
    rng = np.random.default_rng(3)
    paste(A, 'spruce/bark', bark(rng, lin(112, 94, 82), lin(48, 38, 33), [5, 4], .5))
    paste(A, 'larch/bark', bark(rng, lin(120, 103, 92), lin(50, 39, 34), [13, 3.4], .5))
    return A


# ---------------------------------------------------------------- the meshes
class Mesh:
    def __init__(self):
        self.p, self.n, self.t, self.uv, self.f, self.count = [], [], [], [], [], 0

    def strip(self, points, normals, tangents, uv, flip=False):
        """A grid of points (along x across)."""
        a, b = points.shape[:2]
        i = (np.arange(a - 1)[:, None] * b + np.arange(b - 1)).ravel() + self.count
        f = np.stack([i, i + b, i + 1, i + 1, i + b, i + b + 1], 1).reshape(-1, 3)
        self.f.append(f[:, ::-1] if flip else f)
        for store, value, k in ((self.p, points, 3), (self.n, normals, 3), (self.t, tangents, 4), (self.uv, uv, 2)):
            store.append(np.broadcast_to(value, (a, b, k)).reshape(-1, k))
        self.count += a * b

    def done(self):
        return dict(v=np.concatenate(self.p), n=unit(np.concatenate(self.n)), t=np.concatenate(self.t), uv=np.concatenate(self.uv), f=np.concatenate(self.f))


def cell_uv(name, u, v):
    """u, v from 0 to 1 in a cell, half a texel inside it."""
    x, y, w, h = CELL[name]
    if name.endswith('bark'):
        x, y, w, h = x + WIDE + 8, y + WIDE + 8, w - 2 * WIDE - 16, h - 2 * WIDE - 16
    return np.stack(np.broadcast_arrays((x + .5 + u * (w - 1)) / SIZE, (y + .5 + v * (h - 1)) / SIZE), -1)


def branch(mesh, kind, foot, azimuth, rise, sag, lift, size, roll, fold, crown):
    """One branch: `rise` its slope at the trunk, `sag` how much it bends down on the
    way, `lift` how much its end turns up again (radians)."""
    s = np.array([0, 1.]) if size < .30 else np.array([0, .48, 1.]) if size < .62 else np.array([0, .30, .64, 1.])
    many = len(s)
    fine = np.linspace(0, 1, 25)
    slope = rise - sag * np.sin(np.pi * np.minimum(fine * .9, 1) / 1.8) + lift * fine ** 2.5
    out = np.array([np.cos(azimuth), np.sin(azimuth), 0])
    step = (np.cos(slope)[:, None] * out + np.sin(slope)[:, None] * UP) * LONG * size / 24
    way = foot + np.concatenate([[np.zeros(3)], np.cumsum((step[1:] + step[:-1]) / 2, 0)])
    c = np.stack([np.interp(s, fine, way[:, k]) for k in range(3)], 1)
    a = np.interp(s, fine, slope)
    t = np.cos(a)[:, None] * out + np.sin(a)[:, None] * UP
    side = np.cross(UP, out)
    lean = np.cos(roll) * side + np.sin(roll) * UP
    b = unit(lean - (t @ lean)[:, None] * t)
    n = np.cross(t, b)
    away = unit(c - crown)[:, None]
    w = HALF * size
    grid = lambda ys, drop: c[:, None] + b[:, None] * (ys * w * np.cos(fold))[None, :, None] - n[:, None] * (np.abs(ys) * w * np.sin(fold) + drop)[None, :, None]
    tan = lambda sign: np.concatenate([t[:, None], np.full((many, 1, 1), sign)], -1)
    ys = np.array([1., 0, -1.])
    under = kind.replace('heavy', 'light') + '/under' if kind.startswith('spruce') or kind == 'pine' else kind + '/top'
    mesh.strip(grid(ys, 0), n[:, None] * .75 + b[:, None] * (ys * np.sin(fold))[None, :, None] + away * .45, tan(1.), cell_uv(kind + '/top', s[:, None], (1 - ys)[None] / 2), True)
    ys = np.array([1., -1.])
    if kind.startswith('larch'):
        mesh.strip(grid(ys, .01), -n[:, None] + away * .45, tan(-1.), cell_uv(under, s[:, None], (1 - ys)[None] / 2))
    else:
        mesh.strip(grid(ys, .02), -n[:, None] + away * .45, tan(1.), cell_uv(under, s[:, None], (1 + ys)[None] / 2))
    low, high = SPAN[kind]
    zs = np.array([high, -low])
    face = c[:, None] + n[:, None] * (zs * size)[None, :, None]
    for sign in (1, -1):
        mesh.strip(face, -b[:, None] * sign + away * .45, tan(sign * 1.), cell_uv(kind + '/side', s[:, None], np.array([0, 1.])[None]), sign > 0)


def curtain(mesh, kind, foot, r, turn, crown):
    """The hanging twigs close to the trunk, which hide it: the fuller half of the
    side picture of a branch, four times around, one time out of two turned over."""
    low, high = SPAN[kind]
    many = 8
    w = turn + np.linspace(0, 2 * np.pi, many + 1)
    out = np.stack([np.cos(w), np.sin(w), 0 * w], -1)
    wide = .05, .35                                   # part of the length of the picture
    size = np.pi / 2 * r / ((wide[1] - wide[0]) * LONG)
    tall = 1.35 * low * size
    points = foot + np.stack([out * r * .45, out * r - UP * tall * .55, out * r * 1.25 - UP * tall], 0)
    u = np.interp(np.arange(many + 1) % 4, [0, 1, 2, 3], [wide[0], sum(wide) / 2, wide[1], sum(wide) / 2])
    v = high / (low + high) + np.array([0, .55, 1]) * low / (low + high)
    along = np.stack([-np.sin(w), np.cos(w), 0 * w, np.where(np.arange(many + 1) % 4 < 2, 1., -1.)], -1)
    away = unit(points - crown)
    mesh.strip(points, unit(out[None] + UP * .35) + away * .45, along[None], cell_uv(kind + '/side', u[None], v[:, None]))
    return tall


def trunk(mesh, H, r0, rows, name, lean, top=1.0):
    f = np.linspace(0, top, rows + 1)
    w = np.linspace(0, 2 * np.pi, 8)
    r = r0 * (1 - f) ** .85 + .012 + r0 * .35 * np.exp(-f * H / .5)
    around = np.stack([np.cos(w), np.sin(w), 0 * w], -1)
    for k in range(rows):                       # each piece takes the whole height of the picture
        i = [k, k + 1]
        c = np.stack([lean[0] * f[i] ** 2 * H, lean[1] * f[i] ** 2 * H, f[i] * H - (.6 if k == 0 else 0) * np.array([1, 0])], 1)
        mesh.strip(c[:, None] + around[None] * r[i][:, None, None], around[None], np.array([0, 0, 1, 1.]),
                   cell_uv(name, np.array([0, 1.])[:, None], (w / 2 / np.pi)[None]), True)


def spruce(seed, H, wide, heavy, shape=.74):
    rng = np.random.default_rng(seed)
    m, lean = Mesh(), rng.normal(0, .006, 2)
    trunk(m, H, H / 118, 8, 'spruce/bark', lean)
    h, turn = rng.uniform(.6, 1.1), rng.uniform(0, 6)
    load = '-heavy' if heavy else '-light'
    while h < H - .25:
        f = h / H
        reach = wide * (1 - f) ** shape * min(1, .70 + f * 3) + .14
        many = 5 if f < .75 else 4 if f < .93 else 3
        turn += 2.4 + rng.normal(0, .25)
        for b in range(many):
            if rng.random() < .05:
                continue
            size = max(.12, reach * rng.uniform(.70, 1.18) / LONG)
            g = np.clip(f + rng.normal(0, .16) / H, .02, 1 - .12 / H)
            rise = np.interp(g, [0, .35, .75, 1], np.radians([-18, -6, 16, 55])) + rng.normal(0, .08) - (.16 if heavy else 0)
            sag = np.interp(g, [0, .5, 1], [.55, .42, .05]) + (.14 if heavy else 0)
            kind = ('spruceA' if size > .30 and rng.random() < .8 else 'spruceB') + load
            foot = np.array([lean[0] * g * g * H, lean[1] * g * g * H, g * H])
            branch(m, kind, foot, turn + b * 2 * np.pi / many + rng.normal(0, .18), rise, sag, np.interp(g, [0, .5, 1], [.66, .46, .1]), size,
                   rng.normal(0, .14), np.radians(24), np.array([0, 0, foot[2] - reach * .55]))
        h += (.27 + .27 * (1 - f)) * rng.uniform(.8, 1.2)
    h = 1.
    while h < H * .94:
        f = h / H
        reach = wide * (1 - f) ** shape * min(1, .70 + f * 3)
        h += .62 * curtain(m, ['spruceA-light', 'spruceB-light'][rng.integers(2)], np.array([lean[0] * f * f * H, lean[1] * f * f * H, h]), .30 * reach * rng.uniform(.8, 1.2), rng.uniform(0, 6),
                           np.array([0, 0, h - reach * .55]))
    return m.done()


def larch(seed, H, wide):
    rng = np.random.default_rng(seed)
    m, lean = Mesh(), rng.normal(0, .012, 2)
    trunk(m, H, H / 105, 8, 'larch/bark', lean)
    h, turn = rng.uniform(1.6, 2.4), rng.uniform(0, 6)
    while h < H - .2:
        f = h / H
        reach = wide * (1 - f) ** .70 * min(1, .5 + f * 1.9) + .14
        size = max(.10, reach * rng.uniform(.30, 1.18) / LONG)
        rise = np.interp(f, [0, .3, .75, 1], np.radians([-6, 8, 28, 60])) + rng.normal(0, .24)
        turn += 2.4 + rng.normal(0, .5)
        foot = np.array([lean[0] * f * f * H, lean[1] * f * f * H, h])
        branch(m, rng.choice(['larchA', 'larchB']), foot, turn, rise, np.interp(f, [0, 1], [.66, .1]) * rng.uniform(.5, 1.4), np.interp(f, [0, 1], [.95, .15]) * rng.uniform(.4, 1.5), size, rng.normal(0, .35), np.radians(18),
               np.array([0, 0, foot[2] - reach * .4]))
        h += (.055 + .060 * (1 - f)) * rng.uniform(.2, 1.8)
    return m.done()


def pine(seed, H, wide):
    rng = np.random.default_rng(seed)
    m, lean = Mesh(), rng.normal(0, .015, 2)
    trunk(m, H, H / 62, 6, 'larch/bark', lean, .97)
    h, turn = .7, rng.uniform(0, 6)
    while h < H - .1:
        f = h / H
        reach = wide * np.sin(np.pi * min(1, .24 + f * .74)) ** .6 + .25
        turn += 2.4 + rng.normal(0, .3)
        for b in range(5):
            size = max(.22, reach * rng.uniform(.55, 1.12) / 2.2)
            g = np.clip(f + rng.normal(0, .14) / H, .03, 1 - .05 / H)
            foot = np.array([lean[0] * g * g * H, lean[1] * g * g * H, g * H])
            branch(m, 'pine', foot, turn + b * 2 * np.pi / 5 + rng.normal(0, .25), np.interp(g, [0, .5, 1], np.radians([-6, 16, 66])) + rng.normal(0, .22), .20, .95, size,
                   rng.normal(0, .45), np.radians(-4), np.array([0, 0, foot[2] - reach * .5]))
        h += .20 * rng.uniform(.75, 1.25)
    return m.done()


# ---------------------------------------------------------------- the pictures
def three(suns):
    """The light of a picture as three numbers a texel (light.py): c0, c1 and c2."""
    f = 2 * np.pi * np.arange(TURNS) / TURNS
    return np.moveaxis(np.tensordot(np.linalg.pinv(np.stack([np.ones(TURNS), np.cos(f), np.sin(f)], 1)), np.clip(suns, 0, 2), 1), 0, -1)


half = lambda q: q.reshape(q.shape[0] // 2, 2, q.shape[1] // 2, 2, -1).mean((1, 3))


def spread(v, cover):
    """What is drawn, and around it, where the picture is empty, the mean of what is drawn nearby: the smaller pictures of the atlas mix both."""
    v, w = v * cover[..., None], cover[..., None]
    levels = []
    while v.shape[0] % 2 == v.shape[1] % 2 == 0:
        levels.append((v, w))
        v, w = half(v), half(w)
    out = np.where(w > 1e-3, v / np.maximum(w, 1e-3), v.sum((0, 1)) / w.sum())
    for v, w in levels[::-1]:
        wide = ndimage.zoom(out, (2, 2, 1), order=1, mode='nearest', grid_mode=True)
        out = wide + np.clip(w * 10, 0, 1) * (v / np.maximum(w, 1e-3) - wide)
    return out


def small(colour, light, cover):
    """What the smaller pictures of a tree lose: snow lies where the light comes, and the mean of the colours times the mean of the light
    is less than the mean of both. True light over drawn light at each size."""
    q, out = [(colour @ LUMA)[..., None], light[..., :1], cover[..., None]], []
    true = (q[0] * q[1] * q[2]).mean()
    for _ in range(6):
        out.append(true / (q[0] * q[1] * q[2]).mean())
        q = list(map(half, q)) if q[0].shape[1] % 2 == 0 else q
    return out


def webp(image, quality):
    f = io.BytesIO()
    Image.fromarray(image).save(f, 'WEBP', quality=quality, method=6, exact=True, alpha_quality=90, use_sharp_yuv=True)
    return f.getvalue()


def write(path, trees, colour, relief):
    blob, views, accessors, meshes, nodes = bytearray(), [], [], [], []

    def view(data, stride=None, target=None):
        blob.extend(b'\0' * (-len(blob) % 4))
        views.append({'buffer': 0, 'byteOffset': len(blob), 'byteLength': len(data), **({'byteStride': stride} if stride else {}), **({'target': target} if target else {})})
        blob.extend(data)
        return len(views) - 1

    def accessor(a, kind, norm=False, target=34962, bounds=False):
        code = {'f4': 5126, 'u2': 5123, 'u1': 5121, 'i1': 5120}[a.dtype.str[1:]]
        accessors.append({'bufferView': view(a.tobytes(), a.itemsize * (a.shape[1] if a.ndim > 1 else 1) if target == 34962 else None, target), 'componentType': code, 'count': len(a), 'type': kind,
                          **({'normalized': True} if norm else {}), **({'min': a.min(0).tolist(), 'max': a.max(0).tolist()} if bounds else {})})
        return len(accessors) - 1

    turn = lambda v: np.stack([v[:, 0], v[:, 2], -v[:, 1]], 1)            # Z up to Y up
    for name, m in trees:
        n = np.zeros((len(m['v']), 4), 'i1')
        n[:, :3] = np.round(turn(unit(m['n'])) * 127)
        t = np.round(np.concatenate([turn(unit(m['t'][:, :3])), np.sign(m['t'][:, 3:])], 1) * 127).astype('i1')
        c = np.concatenate([np.ones((len(m['v']), 3)), m['light'][:, None]], 1)
        a = {'POSITION': accessor(turn(m['v']).astype('f4'), 'VEC3', bounds=True), 'NORMAL': accessor(n, 'VEC3', True), 'TANGENT': accessor(t, 'VEC4', True),
             'TEXCOORD_0': accessor(m['uv'].astype('f4'), 'VEC2'), 'COLOR_0': accessor(np.round(np.clip(c, 0, 1) * 255).astype('u1'), 'VEC4', True)}
        meshes.append({'name': name, 'primitives': [{'attributes': a, 'indices': accessor(m['f'].reshape(-1).astype('u2'), 'SCALAR', target=34963), 'material': 0}]})
        nodes.append({'name': name, 'mesh': len(meshes) - 1})
    images = [{'bufferView': view(d), 'mimeType': 'image/webp', 'name': k} for k, d in (('Forest', colour), ('Forest relief', relief))]
    g = {'asset': {'version': '2.0', 'generator': 'Alpine Ski Pro, scripts/forest'}, 'extensionsUsed': ['EXT_texture_webp', 'KHR_mesh_quantization'], 'extensionsRequired': ['EXT_texture_webp', 'KHR_mesh_quantization'],
         'scene': 0, 'scenes': [{'nodes': list(range(len(nodes)))}], 'nodes': nodes, 'meshes': meshes, 'accessors': accessors, 'images': images,
         'textures': [{'extensions': {'EXT_texture_webp': {'source': k}}} for k in (0, 1)],
         'materials': [{'name': 'Forest', 'pbrMetallicRoughness': {'baseColorTexture': {'index': 0}, 'metallicFactor': 0, 'roughnessFactor': .85}, 'normalTexture': {'index': 1}, 'alphaMode': 'MASK', 'alphaCutoff': .5}],
         'bufferViews': views}
    blob.extend(b'\0' * (-len(blob) % 4))
    g['buffers'] = [{'byteLength': len(blob)}]
    j = json.dumps(g, separators=(',', ':')).encode()
    j += b' ' * (-len(j) % 4)
    with open(path, 'wb') as f:
        f.write(struct.pack('<III', 0x46546C67, 2, 28 + len(j) + len(blob)) + struct.pack('<II', len(j), 0x4E4F534A) + j + struct.pack('<II', len(blob), 0x004E4942) + bytes(blob))
    print(path, len(blob) // 1024, 'KB', sum(len(m['f']) for _, m in trees), 'triangles')


# name, mesh, width of its picture in texels, azimuths seen
def stand():
    return [('spruce-1', spruce(101, 21, 2.9, False), 160, (0, 2.1, 4.2)), ('spruce-2', spruce(102, 18, 2.5, False, .82), 160, (0, 2.1, 4.2)),
            ('spruce-3', spruce(103, 23, 2.6, False, .66), 160, (0, 3.1)), ('snowy-1', spruce(104, 20, 2.8, True), 160, (0, 2.1, 4.2)),
            ('snowy-2', spruce(105, 17, 2.45, True, .82), 160, (0, 2.1, 4.2)), ('snowy-3', spruce(106, 22, 2.55, True, .68), 160, (0, 3.1)),
            ('larch-1', larch(201, 18, 3.0), 192, (0, 1.7)), ('larch-2', larch(202, 20, 2.8), 192, (0, 1.7)),
            ('pine-1', pine(301, 11, 1.75), 256, (0,)), ('pine-2', pine(302, 9, 1.65), 256, (0, 2.6))]


# How the three numbers of the light are kept in the second picture, 0 to 1 each.
KEPT = np.array([1 / .8, 1 / 1.2, 1 / 1.2]), np.array([0, .5, .5])


def lights(A, folder):
    """What Blender finds: for each tree the light of the sky at its points, and its pictures with their light. A quarter of an hour: kept in light.npz."""
    path = f'{folder}/light.npz'
    if os.path.exists(path):
        return dict(np.load(path))
    studio, out, over, under = Studio(A), {}, [], []
    for name, m, w, turns in stand():
        open_sky = .5 * (1 + FLOOR) + .5 * (1 - FLOOR) * m['n'][:, 2]
        out[name] = np.clip(studio.sky_light(m) / open_sky, 0, 1)
        for k, turn in enumerate(turns):
            shot = studio.picture(m, turn, frame(m), w, 512)
            c = three(shot['suns'])
            seen = shot['a'] > .3
            weight = (shot['a'] * (shot['c'] @ LUMA))[seen] ** .5
            over.append(np.stack([weight, c[seen][:, 0] * weight], 1))
            under.append(np.clip(shot['sky'], 0, 2)[seen] * weight)
            out |= {f'{name}/{k}/c': shot['c'], f'{name}/{k}/a': shot['a'], f'{name}/{k}/light': c}
        print(name, 'lit', flush=True)
    # The light under the sky alone goes with c0.
    out['sky'] = np.linalg.lstsq(np.concatenate(over), np.concatenate(under), rcond=None)[0]
    print('light of the sky', out['sky'].round(3), 'left out', round(float(np.std(np.concatenate(over) @ out['sky'] - np.concatenate(under)) / np.std(np.concatenate(under))), 3))
    np.savez_compressed(path, **{k: v.astype(np.float32) for k, v in out.items()})
    return out


def frame(m):
    """Foot and top of the pictures of a tree."""
    return -.25, m['v'][:, 2].max() * 1.012


if __name__ == '__main__':
    A = atlas(sys.argv[1])
    lit = lights(A, sys.argv[1])
    for x, y, w, h in CELL.values():
        box = np.s_[y:y + h, x:x + w]
        for k in 'cn':
            A[k][box] = spread(A[k][box], A['a'][box])
    trees, cells, lost = [], {}, []
    shelf = {160: [(0, 1024, 1280), (0, 1536, 1280)], 192: [(1280, 1024, 2048)], 256: [(1280, 1536, 2048)]}
    for name, m, w, turns in stand():
        m['light'] = lit[name]
        (foot, top), H, r = frame(m), m['v'][:, 2].max(), np.hypot(m['v'][:, 0], m['v'][:, 1]).max()
        trees.append((name, m))
        looks = []
        for i, turn in enumerate(turns):
            row = next(i for i, s in enumerate(shelf[w]) if s[0] + w <= s[2])
            x, y, end = shelf[w][row]
            shelf[w][row] = (x + w, y, end)
            c, a, light = (lit[f'{name}/{i}/{k}'].astype(float) for k in ('c', 'a', 'light'))
            c, light = spread(c, a), spread(light, a)
            lost.append(small(c, light, a))
            # The trees of the upper row stand on their heads: the smaller pictures mix neighbours, and the foot
            # of one tree would show over the top of the next. The snow hides what the feet take from theirs.
            over = y == 1024
            box = np.s_[y:y + 512, x:x + w]
            A['c'][box], A['a'][box], A['n'][box] = (v[::-1] if over else v for v in (c, a, np.clip(light * KEPT[0] + KEPT[1], 0, 1) * 2 - 1))
            looks.append(dict(x=x, y=y + 512 * over, turn=round(float(turn), 3), side=round(float(a[:, [0, -1]].max()), 2)))
        cells[name] = dict(height=round(float(H), 3), radius=round(float(r), 3), foot=foot, top=round(float(top), 3), width=round(float(top - foot) * w / 512, 3), w=w, h=-512 if over else 512, looks=looks)
        print(name, 'height', round(H, 1), 'radius', round(r, 2), len(m['f']), 'triangles', len(m['v']), 'points, light', round(float(m['light'].mean()), 2), [l['side'] for l in looks])
    # What the smaller pictures lose, as 1 + least x size x size.
    lost, size = np.mean(lost, 0), np.arange(6)
    least = float((size ** 2 * (lost - 1)).sum() / (size ** 4).sum())
    print('smaller pictures', lost.round(2), round(least, 4))
    colour = webp(np.round(np.concatenate([srgb(np.clip(A['c'], 0, 1)), A['a'][..., None]], -1) * 255).astype(np.uint8), 84)
    relief = webp(np.round((np.clip(A['n'], -1, 1) * .5 + .5) * 255).astype(np.uint8), 88)
    print('pictures', len(colour) // 1024, len(relief) // 1024, 'KB')
    write(sys.argv[2], trees, colour, relief)
    json.dump(dict(size=SIZE, light=dict(sky=[round(float(v), 3) for v in lit['sky']], small=round(least, 4)), trees=cells), open(sys.argv[3], 'w'), indent=1)
    Image.fromarray(np.concatenate([np.round(srgb(np.clip(A['c'], 0, 1)) * 255), np.round((np.clip(A['n'], -1, 1) * .5 + .5) * 255)], 1).astype(np.uint8)).save(sys.argv[1] + '/atlas.jpg', quality=92)
