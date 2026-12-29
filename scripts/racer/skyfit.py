"""skyfit.py <posed.json> <truth.npz> [<posed.json> <truth.npz> ...]
How thick the round limbs of src/render/racer-sky.ts must be to keep as much light of the sky from the snow as the
whole racer does in the pictures of skytruth.py. The sums are those of the shader. Needs numpy and scipy."""
import json, sys
import numpy as np
from scipy.ndimage import map_coordinates
from scipy.optimize import least_squares

STATIONS = np.array([-1, -.996, -.985, *[-.96 + k * .046 for k in range(41)], .9, .925, .945, .96, .972, .982, .99, .995, .998, 1])  # race-ski.ts
GAME = [.087, .074, .079, .081, .035]  # trunk, thigh, shin, upper arm, boot (m), as in racer-sky.ts: found on four other postures
dot = lambda a, b: (a * b).sum(-1)
size = lambda v: np.linalg.norm(v, axis=-1)


def scene(posed, truth):
    d, sky = json.load(open(posed)), np.load(truth)['sky']
    n, w, m = d['n'], d['w'], len(sky)
    height, step = np.reshape(d['snow'], (n, n)), w / (n - 1)
    at = ((np.arange(m) + .5) / m - .5) * w
    x, z = np.meshgrid(at, at)
    read = lambda a: map_coordinates(a, [(z / w + .5) * (n - 1), (x / w + .5) * (n - 1)], order=1)
    slope_z, slope_x = np.gradient(height, step)
    normal = np.stack([-read(slope_x), np.ones_like(x), -read(slope_z)], -1)
    bone = {k: np.reshape(v, (4, 4)).T for k, v in d['bones'].items()}
    place = lambda name, h=0, along=0: (bone[name] @ [0, h, along, 1])[:3]
    limbs = [(place('pelvis'), place('neck'), 0)]
    for s in 'RL':
        limbs += [(place('thigh' + s), place('shin' + s), 1), (place('shin' + s), place('cuff' + s), 2),
                  (place('arm' + s), place('fore' + s), 3), (place('mount' + s, .05, -.13), place('mount' + s, .05, .19), 4)]
    skis = []
    for part in d['parts']:
        if part['name'] == 'Race ski':
            q = np.reshape(part['positions'], (-1, 12, 3))
            middle, wide = (q[:, 0] + q[:, 1] + q[:, 6] + q[:, 7]) / 4, (q[:, 1] - q[:, 0]) / 2
            tail, foot, front = (int(np.argmin(abs(STATIONS - t))) for t in (-.94, 0, .88))
            a, b = STATIONS[tail], STATIONS[front]
            half, bend = np.linalg.solve([[a, a * a], [b, b * b]], [middle[tail] - middle[foot], middle[front] - middle[foot]])
            broad = size(wide[foot])
            skis.append((middle[foot], half, bend, wide[foot], (size(wide[tail]) / broad + size(wide[front]) / broad - 2) / (a * a + b * b),
                         size(q[foot, 6] + q[foot, 7] - q[foot, 0] - q[foot, 1]) / 4))
    return dict(sky=sky, points=np.stack([x + d['at'][0], read(height), z + d['at'][1]], -1), normal=normal / size(normal)[..., None], limbs=limbs, skis=skis)


def past_limb(p, n, start, end, radius):
    way, long = (end - start) / size(end - start), size(end - start)
    down = np.clip(-((start - p) @ way), 0, long)
    d = start - p + down[..., None] * way
    far, rest = np.maximum(size(d), radius), long - down
    q, tube = radius / far, .5 * (down / np.hypot(down, far) + rest / np.hypot(rest, far))
    return (q * q + (q - q * q) * tube) * np.maximum(0, dot(d, n) / far)


def past_ski(p, n, middle, half, bend, wide, grows, thick):
    long = size(half)
    on, d = half / long, middle - p
    along = -(d @ on)
    u = np.clip(along / long, -1, 1)
    c = d + u[..., None] * half + (u * u)[..., None] * bend
    c = c - (c @ on)[..., None] * on
    up = n - (n @ on)[..., None] * on
    up /= size(up)[..., None]
    side, over = np.cross(up, on), np.cross(on, wide) / size(wide) * thick
    seen = []
    for s in (1, -1):
        for t in (1, -1):
            e = c + (s * (1 + grows * u * u))[..., None] * wide + t * over
            x, y = dot(e, side), np.maximum(dot(e, up), .001)
            seen.append(x / np.hypot(x, y))
    f, a, b = size(c) + 1e-6, .98 * long - along, .98 * long + along
    return .5 * (np.max(seen, 0) - np.min(seen, 0)) * np.clip(.5 * (a / np.hypot(a, f) + b / np.hypot(b, f)), 0, 1)


def left(o, thick):
    sky = np.ones(o['sky'].shape)
    for start, end, k in o['limbs']:
        sky *= 1 - past_limb(o['points'], o['normal'], start, end, thick[k])
    for ski in o['skis']:
        sky *= 1 - past_ski(o['points'], o['normal'], *ski)
    return sky


if __name__ == '__main__':
    scenes = [scene(*pair) for pair in zip(sys.argv[1::2], sys.argv[2::2])]
    # Points under the skis and in the boots see nothing at all: nobody sees them either.
    off = lambda thick: np.concatenate([((left(o, thick) - o['sky']) * (o['sky'] > .02))[::4, ::4].ravel() for o in scenes])
    found = least_squares(off, GAME, bounds=(.02, .3)).x
    print('trunk, thigh, shin, upper arm, boot:', found.round(3))
    for name, o in zip(sys.argv[1::2], scenes):
        seen = o['sky'] > .02
        for label, thick in [('as in the game', GAME), ('as found', found), ('nobody', None)]:
            d = ((1 if thick is None else left(o, thick)) - o['sky'])[seen]
            print(name, label, 'off by', np.sqrt((d * d).mean()).round(3), 'mean', d.mean().round(4))
