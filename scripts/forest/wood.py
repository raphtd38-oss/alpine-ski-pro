"""Branches of the trees, as triangles (docs/FORET.md).

A branch grows along +X from the trunk, +Z up, in metres. Every part is a
dictionary of arrays: `v` places, `f` triangles, `c` colours (linear), `n` the
way each point faces for the light, `kind` 0 wood, 1 needles, 2 snow.
"""
import numpy as np
from scipy import ndimage


def lin(*rgb):
    """sRGB 0-255 to linear."""
    c = np.asarray(rgb, float) / 255
    return np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)


def unit(a):
    return a / np.maximum(1e-9, np.linalg.norm(a, axis=-1, keepdims=True))


def join(parts):
    parts = [p for p in parts if len(p['v'])]
    base = np.cumsum([0] + [len(p['v']) for p in parts[:-1]])
    return dict(v=np.concatenate([p['v'] for p in parts]), f=np.concatenate([p['f'] + b for p, b in zip(parts, base)]),
                c=np.concatenate([p['c'] for p in parts]), n=np.concatenate([p['n'] for p in parts]))


def tubes(lines, radii, colour, rng, sides=4, tint=.12):
    """Round wood along polylines (each n x 3) whose radii are given per point."""
    out = []
    for line, rad in zip(lines, radii):
        n = len(line)
        t = unit(np.gradient(line, axis=0))
        a = unit(np.cross(t, [0, 0, 1.]) + 1e-6)
        b = np.cross(a, t)
        w = np.linspace(0, 2 * np.pi, sides, endpoint=False)
        ring = np.cos(w)[None, :, None] * a[:, None] + np.sin(w)[None, :, None] * b[:, None]
        v = (line[:, None] + ring * np.asarray(rad)[:, None, None]).reshape(-1, 3)
        i = np.arange(n - 1)[:, None] * sides + np.arange(sides)
        j = np.arange(n - 1)[:, None] * sides + (np.arange(sides) + 1) % sides
        f = np.concatenate([np.stack([i, j, i + sides], -1).reshape(-1, 3), np.stack([j, j + sides, i + sides], -1).reshape(-1, 3)])
        c = np.broadcast_to(np.asarray(colour) * (1 + tint * rng.uniform(-1, 1)), v.shape).copy()
        out.append(dict(v=v, f=f, c=c, n=ring.reshape(-1, 3)))
    return join(out)


def resample(line, step):
    """Points every `step` metres along a polyline, their direction and share of the way."""
    d = np.linalg.norm(np.diff(line, axis=0), axis=1)
    s = np.concatenate([[0], np.cumsum(d)])
    n = max(2, int(np.ceil(s[-1] / step)))
    u = np.linspace(0, s[-1], n)
    p = np.stack([np.interp(u, s, line[:, k]) for k in range(3)], 1)
    return p, unit(np.gradient(p, axis=0)), u / max(1e-9, s[-1])


def needles(lines, per_metre, length, width, rng, inner, outer, spread=1.0, start=0.0, frost=0.0, droop=0.0):
    """Needles all around shoots. `spread` (rad) from the shoot; `frost`: share of
    those on top that hold rime; the tips are of the lighter colour `outer`."""
    P, T, U = [], [], []
    for line in lines:
        p, t, u = resample(line, 1 / per_metre)
        keep = u >= start
        P.append(p[keep]); T.append(t[keep]); U.append(u[keep])
    p, t, u = np.concatenate(P), np.concatenate(T), np.concatenate(U)
    m = len(p)
    turn = rng.uniform(0, 2 * np.pi, m)
    a = unit(np.cross(t, [0, 0, 1.]) + 1e-6)
    b = np.cross(a, t)
    r = np.cos(turn)[:, None] * a + np.sin(turn)[:, None] * b
    # Those underneath part to the sides, as on a real shoot.
    r = unit(r + np.where(r[:, 2:3] < -.3, 1, 0) * a * np.sign(np.cos(turn))[:, None] * .9)
    way = spread * rng.uniform(.75, 1.2, m)
    d = unit(np.cos(way)[:, None] * t + np.sin(way)[:, None] * r - np.array([0, 0, droop]))
    size = length * rng.uniform(.7, 1.15, m) * np.clip((1.02 - u) / .12, .45, 1)
    side = unit(np.cross(d, r + rng.normal(0, .5, (m, 3))))
    q = p + rng.normal(0, .001, p.shape)
    v = np.stack([q - side * width / 2, q + side * width / 2, q + d * size[:, None]], 1).reshape(-1, 3)
    f = np.arange(3 * m).reshape(-1, 3)
    tone = rng.uniform(.65, 1.3, m)[:, None]
    colour = (np.asarray(inner) * (1 - u[:, None] ** 2) + np.asarray(outer) * u[:, None] ** 2) * tone
    # Rime dulls a needle, it does not make a white dot of it.
    white = (rng.random(m) < frost * np.clip(r[:, 2] * 1.4 + .35, 0, 1))[:, None] * rng.uniform(.2, .6, m)[:, None]
    colour = lin(206, 216, 226) * white + colour * (1 - white)
    n = unit(r * .8 + np.array([0, 0, .45]))
    return dict(v=v, f=f, c=np.repeat(colour, 3, 0), n=np.repeat(n, 3, 0))


def noise(shape, sigma, rng):
    """Smooth noise between 0 and 1."""
    k = ndimage.gaussian_filter(rng.random(shape), sigma, mode='wrap')
    return ndimage.uniform_filter(np.argsort(np.argsort(k, axis=None)).reshape(shape) / k.size, 3)


def snow(lines, rng, thick=.07, cover=.7, inner=.3, patch=12, sigma=2.3, free=.07, cell=.01, steep=.8):
    """Snow that lies on shoots: pads where they are close together, fingers along
    those that stand alone, nothing on their tips nor where they hang. `cover`:
    share of the branch that has kept it; `inner`: how much more near the trunk."""
    P = np.concatenate([p[u <= 1 - free] for p, _, u in (resample(l, cell) for l in lines)])
    low = P.min(0)[:2] - .12
    size = np.ceil((P.max(0)[:2] + .12 - low) / cell).astype(int)
    i, j = ((P[:, :2] - low) / cell).astype(int).T
    count, top = np.zeros(size), np.full(size, -9.)
    np.add.at(count, (i, j), 1)
    np.maximum.at(top, (i, j), P[:, 2])
    held = (top > -8).astype(float)
    dense = ndimage.gaussian_filter(np.minimum(count, 3), sigma) * sigma * 2.507       # 1 on a shoot alone
    near = ndimage.gaussian_filter(held, 1.8)
    base = ndimage.gaussian_filter(np.where(held > 0, top, 0), 1.8) / np.maximum(near, 1e-5)
    x = (np.arange(size[0]) * cell + low[0]) / P[:, 0].max()
    lost = noise(size, patch, rng) - cover - inner * (.5 - np.clip(x, 0, 1))[:, None]
    over = dense - .42 - 14 * np.clip(lost, 0, 1)
    slope = np.hypot(*np.gradient(ndimage.gaussian_filter(base * (near > 1e-3), 2), cell))
    on = ndimage.binary_opening((over > 0) & (near > 1e-3) & (slope < steep), np.ones((2, 2)))
    round_ = np.sqrt(np.clip(over / 1.5, 0, 1)) * np.sqrt(np.clip(ndimage.distance_transform_edt(on) / 4, 0, 1))
    z = base + .008 + thick * round_ * (.45 + .9 * noise(size, 7, rng)) + .008 * (noise(size, 2, rng) - .5) * round_
    index = np.full(size, -1)
    index[on] = np.arange(on.sum())
    a, b = np.nonzero(on[:-1, :-1] & on[1:, :-1] & on[:-1, 1:] & on[1:, 1:])
    f = np.concatenate([np.stack([index[a, b], index[a + 1, b], index[a, b + 1]], 1), np.stack([index[a + 1, b], index[a + 1, b + 1], index[a, b + 1]], 1)])
    gi, gj = np.nonzero(on)
    gx, gy = np.gradient(np.where(on, z, base), cell)
    n = unit(np.stack([-gx[on], -gy[on], np.ones(len(gi))], 1))
    return dict(v=np.stack([low[0] + gi * cell, low[1] + gj * cell, z[on]], 1), f=f.astype(int), c=np.tile(lin(240, 244, 248), (len(gi), 1)), n=n)
