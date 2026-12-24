"""The branches the trees are built from: python branch.py <folder>

Each one is modelled shoot by shoot and needle by needle, then seen from above,
from below and from the side. Writes <folder>/<name>.npz (colour, normal, cover)
and <folder>/branches.jpg to look at. See docs/FORET.md for the sources.
"""
import sys
import numpy as np
from scipy import ndimage
from wood import join, lin, needles, snow, tubes, unit

PX = 200                    # pixels per metre of the pictures
VIEWS = dict(top=np.array([[1, 0, 0], [0, 1, 0], [0, 0, 1.]]), under=np.array([[1, 0, 0], [0, -1, 0], [0, 0, -1.]]),
             side=np.array([[1, 0, 0], [0, 0, 1], [0, -1, 0.]]))


def shoot_line(p, d, length, droop, rng, wobble=.05, n=9):
    """A shoot from `p` towards `d` which bends down by `droop` radians on its way."""
    pts, d = [np.asarray(p, float)], unit(np.asarray(d, float))
    for _ in range(n):
        d = unit(d - np.array([0, 0, droop / n]) + rng.normal(0, wobble / np.sqrt(n), 3))
        pts.append(pts[-1] + d * length / n)
    return np.array(pts)


def at(line, s):
    k = np.clip(s, 0, 1) * (len(line) - 1)
    i = int(min(k, len(line) - 2))
    return line[i] + (line[i + 1] - line[i]) * (k - i), unit(line[i + 1] - line[i])


def twigs(parents, step, angle, share, longest, droop, rng, first=.1, last=.97, down=.15, keep=1.0):
    """Shoots on both sides of `parents`, shorter towards the tip."""
    out = []
    for line in parents:
        size = np.linalg.norm(np.diff(line, axis=0), axis=1).sum()
        s, side = first, rng.choice([-1, 1])
        while s < last:
            if rng.random() < keep:
                p, d = at(line, s)
                across = unit(np.cross([0, 0, 1.], d) + 1e-6) * side
                a = angle * rng.uniform(.8, 1.2)
                go = np.cos(a) * d + np.sin(a) * across + np.array([0, 0, -down * rng.uniform(.2, 1.8)])
                out.append(shoot_line(p, go, min(longest, share * (1.05 - s) * size) * rng.uniform(.65, 1.2) + .02, droop * rng.uniform(.5, 1.5), rng, n=5))
            side = -side
            s += step / size * rng.uniform(.6, 1.4)
    return out


def spruce(seed, L, hang, frost=0.0):
    """Norway spruce: flat sprays, whose older twigs hang."""
    rng = np.random.default_rng(seed)
    axis = shoot_line([0, 0, 0], [1, 0, 0], L, 0, rng, .07, 22)
    axis[:, 2] = 0
    first, u, side = [], .06, 1
    while u < .985:
        p, d = at(axis, u)
        reach = (.385 * (1 - u) ** .85 + .035) * min(1, (u + .04) / .2) ** .6 * L * rng.uniform(.68, 1.14)
        a = np.radians(64 - 24 * u + rng.normal(0, 6))
        first.append(shoot_line(p, [np.cos(a), side * np.sin(a), rng.uniform(-.16, .08)], reach, hang * rng.uniform(.5, 1.5) * (1.15 - u), rng, .12, 9))
        side = -side
        u += rng.uniform(.55, 1.45) * .036 / L
    second = twigs(first, .036, np.radians(50), .42, .22, hang * 1.3, rng, down=.12 + .25 * hang)
    third = twigs(first, .055, np.radians(20), .55, .48, .5, rng, first=.10, last=.80, down=1.9, keep=min(1, hang * 1.3))
    wood = tubes([axis] + first, [np.linspace(.017, .004, len(axis))] + [np.linspace(.006, .002, len(l)) for l in first], lin(78, 62, 50), rng)
    green = [needles(second, 1050, .019, .0021, rng, lin(24, 38, 27), lin(56, 78, 46), 1.05, frost=frost, droop=.1),
             needles(third, 1050, .018, .0021, rng, lin(24, 38, 27), lin(46, 66, 41), 1.0, frost=frost * .4, droop=.1),
             needles(first, 1150, .020, .0021, rng, lin(26, 40, 28), lin(58, 80, 48), 1.0, start=.05, frost=frost),
             needles([axis], 1300, .021, .0022, rng, lin(26, 40, 28), lin(58, 80, 48), .95, start=.22, frost=frost)]
    return join([wood] + green), [axis] + first + second


def larch(seed, L):
    """European larch in winter: no needles, straw-coloured hanging shoots with dark spurs."""
    rng = np.random.default_rng(seed)
    axis = shoot_line([0, 0, 0], [1, 0, 0], L, 0, rng, .16, 22)
    axis[:, 2] *= .6
    first = twigs([axis], .062, np.radians(58), .34, .62, .55, rng, first=.06, down=.12)
    second = twigs(first, .042, np.radians(46), .62, .46, .9, rng, first=.08, down=.55, keep=.72)
    second += twigs([axis], .10, np.radians(35), .16, .34, .9, rng, first=.1, down=1.2, keep=.8)
    third = twigs(second, .055, np.radians(38), .55, .22, .7, rng, first=.15, down=.5, keep=.5)
    bark, young = lin(106, 95, 86), lin(150, 131, 106)
    # A shoot far under a texel wide would vanish: none is drawn thinner than 4 mm.
    parts = [tubes([axis], [np.linspace(.019, .0045, len(axis))], bark, rng, 5),
             tubes(first, [np.linspace(.0066, .0034, len(l)) for l in first], bark * 1.05, rng, 3, .2),
             tubes(second, [np.linspace(.0034, .0024, len(l)) for l in second], (bark + young) / 2, rng, 3, .25),
             tubes(third, [np.linspace(.0026, .0020, len(l)) for l in third], young, rng, 3, .3)]
    spur = lin(74, 56, 42)
    parts.append(needles(first + second, 55, .009, .006, rng, spur, spur * 1.2, 1.4, start=.1))
    parts.append(needles(third, 50, .006, .005, rng, spur, spur * 1.3, 1.4))
    line = [axis[k:k + 4] for k in range(0, len(axis) - 4, 4) if rng.random() < .7] + [l[:4] for l in first if rng.random() < .25]
    white = tubes([l + np.array([0, 0, .010]) for l in line], [np.sin(np.linspace(.15, 3, len(l))) * rng.uniform(.006, .014) for l in line], lin(238, 243, 248), rng, 5, .02)
    return join(parts), white


def pine(seed, L):
    """Swiss stone pine: long needles in tufts at the ends of the shoots."""
    rng = np.random.default_rng(seed)
    axis = shoot_line([0, 0, 0], [1, 0, 0], L, 0, rng, .10, 18)
    axis[:, 2] *= .5
    first = twigs([axis], .055, np.radians(56), .40, .56, -.35, rng, first=.10, down=.02)
    second = twigs(first, .06, np.radians(44), .55, .26, -.6, rng, first=.22, down=-.10)
    wood = tubes([axis] + first + second, [np.linspace(.020, .007, len(axis))] + [np.linspace(.009, .004, len(l)) for l in first + second], lin(96, 82, 70), rng)
    ends = [l[-5:] for l in first] + second + [axis[-6:]]
    return join([wood, needles(ends, 1700, .070, .0021, rng, lin(30, 47, 36), lin(62, 84, 58), .85, droop=.05)]), ends


def look(mesh, view, box, ss=4, px=PX):
    """Orthographic picture: colour (linear), normal in the picture's own axes, cover."""
    V = VIEWS[view]
    W, H = int(round((box[2] - box[0]) * px)) * ss, int(round((box[3] - box[1]) * px)) * ss
    q = mesh['v'] @ V.T
    x, y = (q[:, 0] - box[0]) * px * ss, (box[3] - q[:, 1]) * px * ss
    f = mesh['f']
    p = np.stack([x, y], 1)[f]
    e, g = p[:, 1] - p[:, 0], p[:, 2] - p[:, 0]
    area = np.abs(e[:, 0] * g[:, 1] - e[:, 1] * g[:, 0]) / 2
    edge = np.max([np.hypot(*(p[:, a] - p[:, b]).T) for a, b in ((0, 1), (1, 2), (2, 0))], 0)
    count = np.ceil(np.maximum(2.2 * area, 1.5 * edge) + 1).astype(int)
    t = np.repeat(np.arange(len(f)), count)
    k = np.arange(len(t)) - np.repeat(np.cumsum(count) - count, count)
    a, b = (.5 + k * .7548776662466927) % 1, (.5 + k * .5698402909980532) % 1
    flip = a + b > 1
    a, b = np.where(flip, 1 - a, a), np.where(flip, 1 - b, b)
    w = np.stack([1 - a - b, a, b], 1)
    mix = lambda A: np.einsum('nk,nkj->nj', w, A[f[t]])
    s = mix(np.concatenate([x[:, None], y[:, None], q[:, 2:3]], 1))
    i, j = np.floor(s[:, 0]).astype(int), np.floor(s[:, 1]).astype(int)
    ok = (i >= 0) & (i < W) & (j >= 0) & (j < H)
    cell = (j * W + i)[ok]
    order = np.lexsort((s[ok, 2], cell))
    last = order[np.concatenate([np.diff(cell[order]) > 0, [True]])]
    pick, cell = np.nonzero(ok)[0][last], cell[last]
    C, N, D, A = np.zeros((H * W, 3)), np.zeros((H * W, 3)), np.zeros(H * W), np.zeros(H * W)
    tt, ww = t[pick], w[pick]
    C[cell] = np.einsum('nk,nkj->nj', ww, mesh['c'][f[tt]])
    N[cell] = np.einsum('nk,nkj->nj', ww, mesh['n'][f[tt]]) @ V.T
    D[cell], A[cell] = s[pick, 2], 1
    small = lambda M: M.reshape(H // ss, ss, W // ss, ss, -1).mean((1, 3))
    cover = small(A)[..., 0]
    safe = np.maximum(cover, 1e-6)[..., None]
    C, N, D = small(C) / safe, small(N) / safe, (small(D) / safe)[..., 0]
    # What lies under its neighbours sees less of the sky.
    shade = np.ones_like(D)
    for sigma, depth in ((3, .05), (9, .16)):
        g = ndimage.gaussian_filter(cover, sigma)
        mean = ndimage.gaussian_filter(D * cover, sigma) / np.maximum(g, 1e-4)
        shade *= 1 - .5 * np.clip((mean - D) / depth, 0, 1) * np.clip(g * 1.6, 0, 1)
    return dict(c=C * shade[..., None], n=unit(N + np.array([0, 0, 1e-3])), a=cover)


def srgb(c):
    c = np.clip(c, 0, 1)
    return np.where(c <= .0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - .055)


def narrow(mesh, lines, half=.60):
    """Drawn in to fit the width of its picture."""
    k = min(1, half / np.abs(mesh['v'][:, 1]).max())
    return dict(mesh, v=mesh['v'] * [1, k, 1]), [l * [1, k, 1] for l in lines]


def catalogue():
    """name, wood and needles, snow, span of the side picture under and over the axis."""
    rng = np.random.default_rng(7)
    out = []
    for name, seed, hang in (('spruceA', 11, .62), ('spruceB', 23, .34)):
        for load, frost, lying in (('light', .04, dict(thick=.045, cover=.20, inner=.50)), ('heavy', .55, dict(thick=.075, cover=.80, inner=.25))):
            wood, shoots = narrow(*spruce(seed, 2.45, hang, frost))
            out.append((f'{name}-{load}', wood, snow(shoots, rng, **lying), (.44, .20)))
    wood, ends = narrow(*pine(31, 2.2))
    out.append(('pine', wood, snow(ends, rng, thick=.06, cover=.34, inner=.1, sigma=3, patch=7, steep=2), (.20, .44)))
    for name, seed in (('larchA', 41), ('larchB', 43)):
        out.append((name, *larch(seed, 2.45), (.44, .20)))
    return out


if __name__ == '__main__':
    from PIL import Image
    out = sys.argv[1]
    rows = []
    for name, wood, white, (under, over) in catalogue():
        whole = join([wood, white])
        shots = {}
        for view, mesh, box in (('top', whole, (0, -.64, 2.56, .64)), ('under', wood, (0, -.64, 2.56, .64)), ('side', whole, (0, -under, 2.56, over))):
            shots[view] = look(mesh, view, box)
        np.savez_compressed(f'{out}/{name}.npz', **{f'{v}_{k}': s[k].astype(np.float32) for v, s in shots.items() for k in 'cna'})
        print(name, len(whole['f']), 'triangles', {v: round(float(s['a'].mean()), 2) for v, s in shots.items()}, flush=True)
        blue = lin(96, 140, 196)
        put = lambda s: srgb((s['c'] * (.35 + .9 * np.clip(s['n'] @ unit(np.array([-.35, .5, .75])), 0, 1))[..., None]) * s['a'][..., None] + blue * (1 - s['a'][..., None]))
        rows.append(np.concatenate([put(shots['top']), put(shots['under']), np.concatenate([put(shots['side']), srgb(np.broadcast_to(blue, shots['side']['c'].shape))], 0)], 1))
    Image.fromarray((np.concatenate(rows, 0) * 255).astype(np.uint8)).save(f'{out}/branches.jpg', quality=92)
