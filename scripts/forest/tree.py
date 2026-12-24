"""The trees of the forest: python tree.py <folder of branch.py> <out.glb> <cells.json>

A tree near the piste is a trunk and branches cut out of the pictures of
branch.py, folded along their stem and bent as on the tree. A distant one is a
picture of that same tree. Everything shares one atlas. See docs/FORET.md.
"""
import io
import json
import struct
import sys
import numpy as np
from PIL import Image
from scipy import ndimage
from branch import PX, VIEWS, srgb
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


def sky(mesh, A, thickness):
    """How much light reaches each point through the crown (docs/FORET.md)."""
    cell, low = .16, mesh['v'].min(0) - .4
    size = np.ceil((mesh['v'].max(0) + .4 - low) / cell).astype(int)
    p, uv = mesh['v'][mesh['f']], mesh['uv'][mesh['f']]
    area = np.linalg.norm(np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0]), axis=1) / 2
    grid = np.zeros(size)
    rng = np.random.default_rng(1)
    count = np.ceil(area / .004).astype(int)
    k = np.repeat(np.arange(len(p)), count)
    w = rng.dirichlet([1, 1, 1], len(k))
    q, s = np.einsum('nk,nkj->nj', w, p[k]), np.einsum('nk,nkj->nj', w, uv[k])
    cover = A['a'][np.minimum((s[:, 1] * SIZE).astype(int), SIZE - 1), np.minimum((s[:, 0] * SIZE).astype(int), SIZE - 1)]
    np.add.at(grid, tuple(((q - low) / cell).astype(int).T), cover * (area / count)[k])
    dense = ndimage.gaussian_filter(grid / cell ** 3, .8) * .25 * thickness      # half of the cards are backs, half the light passes between them
    ways = unit(np.array([[x, y, z] for x in (-1, 0, 1) for y in (-1, 0, 1) for z in (-1, 0, 1) if x or y or z], float))
    weight = np.interp(ways[:, 2], [-1, 0, 1], [.30, .55, 1.])
    total = np.zeros(len(mesh['v']))
    for d, g in zip(ways, weight):
        depth = np.zeros(len(total))
        for r in np.arange(.5, 26) * .20:
            depth += ndimage.map_coordinates(dense, ((mesh['v'] + d * r - low) / cell - .5).T, order=1, cval=0) * .20
        total += g * np.exp(-depth)
    return total / weight.sum()


# ---------------------------------------------------------------- the distant trees
def picture(mesh, A, azimuth, box, w, h, ss=4):
    """The tree seen from `azimuth`: right, up and towards the eye."""
    out = np.array([np.cos(azimuth), np.sin(azimuth), 0])
    V = np.stack([np.cross(UP, out), UP, out])
    q = mesh['v'] @ V.T
    px = h * ss / (box[1] - box[0])
    x, y = q[:, 0] * px + w * ss / 2, (box[1] - q[:, 1]) * px
    f = mesh['f']
    p = np.stack([x, y], 1)[f]
    e, g = p[:, 1] - p[:, 0], p[:, 2] - p[:, 0]
    twice = e[:, 0] * g[:, 1] - e[:, 1] * g[:, 0]
    front = np.nonzero(twice < -1e-3)[0]
    count = np.ceil(-twice[front] * 1.3 + 4).astype(int)
    t = np.repeat(front, count)
    k = np.arange(len(t)) - np.repeat(np.cumsum(count) - count, count)
    a, b = (.5 + k * .7548776662466927) % 1, (.5 + k * .5698402909980532) % 1
    flip = a + b > 1
    a, b = np.where(flip, 1 - a, a), np.where(flip, 1 - b, b)
    W = np.stack([1 - a - b, a, b], 1)
    mix = lambda M: np.einsum('nk,nkj->nj', W, M[f[t]])
    s = mix(np.concatenate([x[:, None], y[:, None], q[:, 2:]], 1))
    uv = mix(mesh['uv']) * SIZE
    ui, vi = np.clip(uv.astype(int), 0, SIZE - 1).T
    i, j = np.floor(s[:, 0]).astype(int), np.floor(s[:, 1]).astype(int)
    ok = np.nonzero((A['a'][vi, ui] > .42) & (i >= 0) & (i < w * ss) & (j >= 0) & (j < h * ss))[0]
    cell = (j * w * ss + i)[ok]
    order = np.lexsort((s[ok, 2], cell))
    last = order[np.concatenate([np.diff(cell[order]) > 0, [True]])]
    pick, cell = ok[last], cell[last]
    n, tt = unit(mix(mesh['n'])[pick]), mix(mesh['t'])[pick]
    T = unit(tt[:, :3] - (tt[:, :3] * n).sum(1, keepdims=True) * n)
    m = A['n'][vi[pick], ui[pick]]
    N = unit(m[:, :1] * T + m[:, 1:2] * np.cross(n, T) * np.sign(tt[:, 3:]) + m[:, 2:] * n)
    C, M, cover = np.zeros((h * ss * w * ss, 3)), np.zeros((h * ss * w * ss, 3)), np.zeros(h * ss * w * ss)
    C[cell] = A['c'][vi[pick], ui[pick]] * mix(mesh['c'])[pick]
    M[cell], cover[cell] = N @ V.T, 1
    small = lambda Q: Q.reshape(h, ss, w, ss, -1).mean((1, 3))
    alpha = small(cover)[..., 0]
    safe = np.maximum(alpha, 1e-6)[..., None]
    return dict(c=small(C) / safe, n=unit(small(M) / safe + np.array([0, 0, 1e-3])), a=alpha)


def bleed(A):
    """The colour and the normal of the drawn texels spread over the empty ones."""
    solid = A['a'] > .10
    near = ndimage.distance_transform_edt(~solid, return_distances=False, return_indices=True)
    for k in 'cn':
        A[k] = np.where(solid[..., None], A[k], A[k][near[0], near[1]])


def webp(image, quality):
    f = io.BytesIO()
    Image.fromarray(image).save(f, 'WEBP', quality=quality, method=6, exact=True, alpha_quality=90, use_sharp_yuv=True)
    return f.getvalue()


def write(path, trees, colour, normal):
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
        c = np.concatenate([m['c'], np.ones((len(m['c']), 1))], 1)
        a = {'POSITION': accessor(turn(m['v']).astype('f4'), 'VEC3', bounds=True), 'NORMAL': accessor(n, 'VEC3', True), 'TANGENT': accessor(t, 'VEC4', True),
             'TEXCOORD_0': accessor(m['uv'].astype('f4'), 'VEC2'), 'COLOR_0': accessor(np.round(np.clip(c, 0, 1) * 255).astype('u1'), 'VEC4', True)}
        meshes.append({'name': name, 'primitives': [{'attributes': a, 'indices': accessor(m['f'].reshape(-1).astype('u2'), 'SCALAR', target=34963), 'material': 0}]})
        nodes.append({'name': name, 'mesh': len(meshes) - 1})
    images = [{'bufferView': view(d), 'mimeType': 'image/webp', 'name': k} for k, d in (('Forest', colour), ('Forest relief', normal))]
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


# name, mesh, how much light its crown stops, width of its picture in texels, azimuths seen
def stand():
    return [('spruce-1', spruce(101, 21, 2.9, False), 1, 160, (0, 2.1, 4.2)), ('spruce-2', spruce(102, 18, 2.5, False, .82), 1, 160, (0, 2.1, 4.2)),
            ('spruce-3', spruce(103, 23, 2.6, False, .66), 1, 160, (0, 3.1)), ('snowy-1', spruce(104, 20, 2.8, True), 1, 160, (0, 2.1, 4.2)),
            ('snowy-2', spruce(105, 17, 2.45, True, .82), 1, 160, (0, 2.1, 4.2)), ('snowy-3', spruce(106, 22, 2.55, True, .68), 1, 160, (0, 3.1)),
            ('larch-1', larch(201, 18, 3.0), .5, 192, (0, 1.7)), ('larch-2', larch(202, 20, 2.8), .5, 192, (0, 1.7)),
            ('pine-1', pine(301, 11, 1.75), 1, 256, (0,)), ('pine-2', pine(302, 9, 1.65), 1, 256, (0, 2.6))]


if __name__ == '__main__':
    A = atlas(sys.argv[1])
    trees, cells, place = [], {}, dict.fromkeys([(1024, 160), (1536, 160), (1024, 192), (1536, 256)], 0)
    shelf = {160: [(0, 1024, 1280), (0, 1536, 1280)], 192: [(1280, 1024, 2048)], 256: [(1280, 1536, 2048)]}
    for name, m, thick, w, turns in stand():
        light = sky(m, A, thick)
        m['c'] = np.repeat(np.clip(.30 + .85 * light, 0, 1)[:, None], 3, 1)
        H = m['v'][:, 2].max()
        r = np.hypot(m['v'][:, 0], m['v'][:, 1]).max()
        trees.append((name, m))
        looks = []
        for turn in turns:
            row = next(i for i, s in enumerate(shelf[w]) if s[0] + w <= s[2])
            x, y, end = shelf[w][row]
            shelf[w][row] = (x + w, y, end)
            foot, top = -.25, H * 1.012
            shot = picture(m, A, turn, (foot, top), w, 512)
            for k in 'cna':
                A[k][y:y + 512, x:x + w] = shot[k]
            looks.append(dict(x=x, y=y, turn=round(float(turn), 3), side=round(float(shot['a'][:, [0, -1]].max()), 2)))
        cells[name] = dict(height=round(float(H), 3), radius=round(float(r), 3), foot=foot, top=round(float(top), 3), width=round((top - foot) * w / 512, 3), w=w, h=512, looks=looks)
        print(name, 'height', round(H, 1), 'radius', round(r, 2), len(m['f']), 'triangles', len(m['v']), 'points, light', round(float(light.min()), 2), round(float(light.mean()), 2), [l['side'] for l in looks], flush=True)
    bleed(A)
    rgba = np.concatenate([srgb(A['c']), A['a'][..., None]], -1)
    colour = webp(np.round(rgba * 255).astype(np.uint8), 84)
    relief = webp(np.round((A['n'] * .5 + .5) * 255).astype(np.uint8), 84)
    print('pictures', len(colour) // 1024, len(relief) // 1024, 'KB')
    write(sys.argv[2], trees, colour, relief)
    json.dump(dict(size=SIZE, trees=cells), open(sys.argv[3], 'w'), indent=1)
    blue = lin(96, 140, 196)
    lit = A['c'] * (.35 + .95 * np.clip(A['n'] @ unit(np.array([-.45, .45, .75])), 0, 1))[..., None]
    Image.fromarray(np.round(srgb(lit * A['a'][..., None] + blue * (1 - A['a'][..., None])) * 255).astype(np.uint8)).save(sys.argv[1] + '/atlas.jpg', quality=92)
