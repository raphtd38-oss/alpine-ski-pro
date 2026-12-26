"""prepare.py <site ...>: puts together what Blender needs to paint the mountains of a site (paint.py), in <WORK>/<site>/scene.npz and cover.png.
The painter stands at the middle of the course, 500 m over the start: from there almost all that a camera of the course can see is seen too (seen.py).
Axes: metres from the painter, x to the east, y to the north, z up."""
import sys, time

import numpy as np
from PIL import Image
from numba import njit, prange
from scipy.ndimage import gaussian_filter, map_coordinates, maximum_filter

from mesh import misfit, triangles
from place import CLOSE, FINER, MIDDLE, NODES, REACH, SITES, SPAN, STEP, WORK, Site
from seen import EVERY, load, view

UP = 500.0                                                            # metres over the start
FINE = .25                                                            # milliradians: a quarter of a pixel of the game
TREES = 13000.0                                                       # metres: beyond, a tree is smaller than a texel and the picture of the satellite is enough
HOUSES = 13000.0
BAND = 130.0                                                          # metres: over the edge of the ground that the game draws itself, the picture goes on that far
PIXEL = 10.0
LEANS, NEAREST, EYES = 4.0, 5000.0, 6.0                               # milliradians; metres from the painter; metres over the snow: between the camera of the race and those of television
FEWER, LARGER = .52, 1.35                                             # so far, half of the trees, a third larger, hide as much
LOOKS = [3, 3, 2, 2]                                                  # trees of each kind in public/assets/forest/forest.glb


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def painter(site, z):
    """Where the picture is made from: (column, row, height)."""
    c = site.course()
    i, j = site.node(*c[len(c) // 2])
    si, sj = site.node(*c[0])
    return float(i), float(j), float(z[round(float(sj)), round(float(si))]) + UP


def relief(site, z, seen):
    n = z.shape[0]
    c = site.course()
    i, j = site.node(c[[0, -1], 0], c[[0, -1], 1])
    line = (float(i[0]), float(j[0]), float(i[1]), float(j[1]))
    error = misfit(z, np.where(maximum_filter(seen > 0, 5), 1, .08).astype(np.float32), line)
    t, _ = triangles(error, FINE, 6_000_000)
    ids, back = np.unique(t, return_inverse=True)
    return ids, back.reshape(-1, 3).astype(np.int32)


def close_relief(site, seen, eye):
    """The fine relief close to the piste (close.py): its heights, and its triangles for the painter, as columns and rows of the large grid with their heights."""
    z, first = np.load(WORK / site.name / "close.npy"), MIDDLE - REACH
    here = seen[first // EVERY:(first + 2 * REACH) // EVERY + 1, first // EVERY:(first + 2 * REACH) // EVERY + 1]
    i, j = (eye[0] - first) * FINER, (eye[1] - first) * FINER
    error = misfit(z, np.where(maximum_filter(here > 0, 5), 1, .08).astype(np.float32), (i, j, i + 1e-3, j), STEP / FINER)
    t, _ = triangles(error, FINE, 24_000_000)
    ids, back = np.unique(t, return_inverse=True)
    i, j = ids % z.shape[0], ids // z.shape[0]
    return z, first + i / FINER, first + j / FINER, z[j, i], back.reshape(-1, 3).astype(np.int32)


def slope_of(z, i, j, step):
    """Upright of the ground at nodes of a grid."""
    n = z.shape[0]
    gx = (z[j, np.minimum(i + 1, n - 1)] - z[j, np.maximum(i - 1, 0)]) / (2 * step)
    gy = (z[np.minimum(j + 1, n - 1), i] - z[np.maximum(j - 1, 0), i]) / (2 * step)
    normal = np.stack([-gx, gy, np.ones_like(gx)], 1)
    return (normal / np.linalg.norm(normal, axis=1, keepdims=True)).astype(np.float32)


def matter(site, z):
    """What the ground is made of, 10 m a pixel: shares of snow, of trees and of bare rock."""
    c = np.load(WORK / site.name / "cover.npz")
    land = np.load(WORK / site.name / "land.npy")
    n = land.shape[0]
    at = (np.arange(n) + .5) * PIXEL / STEP
    g = gaussian_filter(z, 1.5)[np.ix_(np.round(at).astype(int), np.round(at).astype(int))]
    gy, gx = np.gradient(g, PIXEL)
    slope = np.hypot(gx, gy)
    fir, rock = c["fir"].astype(np.float32), c["rock"].astype(np.float32)
    # Dark cliffs and shadows look like conifers to the satellite: the map of the ground tells the forest.
    wood = gaussian_filter((land == 10).astype(np.float32), .8)
    trees = fir * smooth(.15, .55, wood)
    # On a gentle slope what is not white is grass, a road or a roof: it has snowed since. On a steep one it is rock.
    bare = np.clip(rock + (fir - trees), 0, 1) * smooth(.55, .95, slope)
    return np.clip(trees, 0, 1), np.clip(bare, 0, 1)


def woods_share(site, e, n):
    """Part of the forest that the game plants itself at a place: the same sum as in src/render/forest/plan.ts."""
    m, a = site.near, np.array(site.near["axis"], float)
    e, n = e - site.start[0], n - site.start[1]
    along, left = e * site.way[0] + n * site.way[1], n * site.way[0] - e * site.way[1]
    at = np.clip(along, 0, a[-1, 0])
    e, n = e + site.start[0], n + site.start[1]
    border = np.minimum.reduce([e - m["east"], m["north"] - n, m["east"] + 5 * (m["columns"] - 1) - e, n - m["north"] + 5 * (m["rows"] - 1)])
    return np.minimum(smooth(0, 200, 1300 - np.hypot(left - np.interp(at, a[:, 0], a[:, 1]), along - at)), smooth(20, 220, border))


def forest(site, z, seen, eye, trees, rng):
    """The trees that are painted, one by one: x, y, z, size, turn, kind. Near the piste the game plants its own."""
    near = maximum_filter(seen > 0, 9)
    out = []
    # far from the eye, fewer and larger trees that hide as much
    for r0, r1, gap, grow in ((0, 3500, 5.4, 1.), (3500, 5500, 7., 1.3), (5500, 8500, 9.5, 1.75), (8500, TREES + 400, 13.5, 2.4)):
        k = int(2 * r1 / gap)
        a = (np.arange(k) - k / 2 + .5) * gap
        for part in np.array_split(a, 24):
            x, y = np.meshgrid(a, part)
            x = (x + rng.uniform(-.45, .45, x.shape) * gap).ravel()
            y = (y + rng.uniform(-.45, .45, y.shape) * gap).ravel()
            r = np.hypot(x, y)
            ok = (r >= r0) & (r < r1)
            x, y = x[ok], y[ok]
            i, j = eye[0] + x / STEP, eye[1] - y / STEP
            ok = near[np.round(j / 2).astype(int), np.round(i / 2).astype(int)]
            x, y, i, j = x[ok], y[ok], i[ok], j[ok]
            share = map_coordinates(trees, [j * STEP / PIXEL - .5, i * STEP / PIXEL - .5], order=1)
            ok = rng.random(len(x)) < smooth(.12, .62, share) * .94 * (1 - woods_share(site, site.east + i * STEP, site.north - j * STEP))
            x, y, i, j = x[ok], y[ok], i[ok], j[ok]
            h = map_coordinates(z, [j, i], order=1)
            # Same species and sizes as the trees of the game (src/render/forest/plan.ts).
            line = np.clip((2280 - h) / 240, .12, 1)
            larch, pine = .10 + .30 * np.clip((h - 1700) / 500, 0, 1), .06 + .26 * np.clip((h - 1950) / 300, 0, 1)
            pick, size = rng.random(len(x)), rng.random(len(x))
            kind = np.where(pick < larch, 2, np.where(pick < larch + pine, 3, np.where(pick < .62, 0, 1)))
            tall = np.choose(kind, [16, 16, 14, 9]) * np.where(size < 1 / 6, .3 + 2.4 * size, 1 + (size - 1 / 6) * .9) * (.55 + .45 * line) * grow
            out.append(np.stack([x, y, h - eye[2], tall, rng.uniform(0, 2 * np.pi, len(x)), kind], 1).astype(np.float32))
    return np.concatenate(out)


@njit(parallel=True, cache=True)
def behind(z, x0, y0, eye, x, y, h, out):
    """For places that the painter sees (metres from him), how many times farther the same line of sight meets the ground: there they are painted. Infinite: over the skyline."""
    n = z.shape[0]
    for k in prange(len(x)):
        flat, t = np.sqrt(x[k] ** 2 + y[k] ** 2), 1.
        out[k] = np.inf
        while flat * t < 30000:
            i, j = x0 + x[k] * t / STEP, y0 - y[k] * t / STEP
            if i < 0 or j < 0 or i >= n - 1 or j >= n - 1:
                break
            a, b = int(i), int(j)
            u, v = i - a, j - b
            if eye + h[k] * t <= (z[b, a] * (1 - u) + z[b, a + 1] * u) * (1 - v) + (z[b + 1, a] * (1 - u) + z[b + 1, a + 1] * u) * v:
                out[k] = t
                break
            t += 4. / flat


def leaning(site, z, eye, wood):
    """The painted trees that would look felled in the game. Their picture lies on the ground, from their foot to where the painter sees their top: upright for him, but
    not for who looks from elsewhere. A tree is chosen when that place is more than LEANS away from its true top, and more than half of its own height, from a point
    of the course, whatever the way one looks. The game plants these trees itself, and only their shadows are painted."""
    near = np.nonzero(np.hypot(wood[:, 0], wood[:, 1]) < NEAREST)[0]
    x, y, h, tall = wood[near, :4].T.astype(np.float64)
    top = h + .92 * tall
    far = np.empty(len(near))
    behind(z, eye[0], eye[1], eye[2], x, y, top, far)
    true = np.stack([x, y, top], 1)
    drawn = true * np.where(np.isfinite(far), far, 1)[:, None]
    grid, step = z[::EVERY, ::EVERY].copy(), STEP * EVERY
    i, j = np.round((eye[0] + x / STEP) / EVERY).astype(int), np.round((eye[1] - y / STEP) / EVERY).astype(int)
    out = np.zeros(len(near), bool)
    for e, n in site.course(100.0):
        a, b = map(float, site.node(e, n, step))
        up = float(grid[round(b), round(a)]) + EYES
        seen = np.zeros(grid.shape, np.uint8)
        view(grid, a, b, up, seen, 10.0)
        me = np.array([(a * EVERY - eye[0]) * STEP, (eye[1] - b * EVERY) * STEP, up - eye[2]])
        u, v = true - me, drawn - me
        r = np.linalg.norm(u, axis=1)
        gap = 1000 * np.arccos(np.clip((u * v).sum(1) / r / np.linalg.norm(v, axis=1), -1, 1))
        out |= (seen[j, i] > 0) & (gap > LEANS) & (gap > 500 * tall / r)
    return near[out]


def planted(site, eye, rng):
    """The trees that the game plants itself (trees.mjs), written like the others; the last number is then 100 times the kind plus the look."""
    t = np.fromfile(WORK / site.name / "trees.f64").reshape(-1, 6)
    x, y = t[:, 0] - site.east - eye[0] * STEP, t[:, 1] - site.north + eye[1] * STEP
    return np.stack([x, y, t[:, 2] - eye[2], t[:, 3], rng.uniform(0, 2 * np.pi, len(t)), t[:, 4] * 100 + t[:, 5]], 1).astype(np.float32)


def limits(site, z, seen, eye):
    """Between which angles over the horizon the mountains stand, for the painter."""
    m = site.near
    a, b, c, d = m["nativeWindow"]
    j, i = np.nonzero(seen)
    i, j = i * 2, j * 2
    e, n = site.east + i * STEP - m["east"], m["north"] - site.north + j * STEP
    out = (e < 5 * a + BAND) | (e > 5 * c - BAND) | (n < 5 * b + BAND) | (n > 5 * d - BAND)
    angle = np.degrees(np.arctan2(z[j, i] + 20 - eye[2], np.hypot(i - eye[0], j - eye[1]) * STEP))[out]
    return float(np.floor(angle.min())), float(np.ceil(angle.max() * 2 + 1) / 2)


if __name__ == "__main__":
    for name in sys.argv[1:] or SITES:
        t0, site = time.time(), Site(name)
        out = WORK / name
        z, seen = np.load(out / "heights.npy"), np.load(out / "seen.npy")
        eye = painter(site, z)
        ids, faces = relief(site, z, seen)
        i, j = ids % NODES, ids // NODES
        normal, h = slope_of(gaussian_filter(z, .8), i, j, STEP), z[j, i].copy()
        ground = {}

        def frame(i, j, h):
            """Metres from the painter, and place in the pictures of the region."""
            return np.stack([(i - eye[0]) * STEP, (eye[1] - j) * STEP, h - eye[2]], 1).astype(np.float32), np.stack([i / (NODES - 1), 1 - j / (NODES - 1)], 1).astype(np.float32)

        if name in CLOSE:
            fine, ci, cj, ch, close = close_relief(site, seen, eye)
            ground = dict(zip(("close_place", "close_uv"), frame(ci, cj, ch)), close_faces=close, square=np.array([MIDDLE - REACH - eye[0], eye[1] - MIDDLE + REACH, 2 * REACH + 1 / FINER]) * STEP)
            # The large triangles give way to the small ones; those of the edge go under them.
            a, b = MIDDLE - REACH, MIDDLE + REACH
            inside = (i > a) & (i < b) & (j > a) & (j < b)
            h[inside] -= 4
            faces = faces[~inside[faces].all(1)]
        place, uv = frame(i, j, h)
        trees, bare = matter(site, z)
        rng = np.random.default_rng(26)
        wood, shade = forest(site, z, seen, eye, trees, rng), planted(site, eye, rng)

        def stand(p):
            """Puts what stands on the ground on the fine relief, where there is one."""
            if ground:
                i, j = (eye[0] + p[:, 0] / STEP - MIDDLE + REACH) * FINER, (eye[1] - p[:, 1] / STEP - MIDDLE + REACH) * FINER
                k = np.nonzero((i > 0) & (j > 0) & (i < fine.shape[0] - 1) & (j < fine.shape[0] - 1))[0]
                p[k, 2] = map_coordinates(fine, [j[k], i[k]], order=1) - eye[2]
            return p

        # Those that the game plants on the painted ground, in any order: east, north, altitude, height, kind, and the number from 0 to 63 that gives their look.
        gone = leaning(site, z, eye, wood)
        t = rng.permutation(gone)[:round(FEWER * len(gone))]
        x, y, h, tall, turn, kind = wood[t].T.astype(np.float64)
        tall *= LARGER
        seed, kind = rng.integers(0, 64, len(t)), kind.astype(int)
        look = np.concatenate([[0], np.cumsum(LOOKS)])[kind] + ((seed + .5) / 64 * np.array(LOOKS)[kind]).astype(int)
        np.save(out / "stand.npy", np.stack([site.east + eye[0] * STEP + x, site.north - eye[1] * STEP + y, h + eye[2], tall, kind, seed], 1))
        shade = np.concatenate([shade, stand(np.stack([x, y, h, tall, turn, kind * 100 + look], 1).astype(np.float32))])
        wood = stand(np.delete(wood, gone, 0))
        n = trees.shape[0]
        e, s = np.meshgrid((np.arange(n) + .5) * PIXEL - eye[0] * STEP, eye[1] * STEP - (np.arange(n) + .5) * PIXEL)
        far = smooth(TREES - 300, TREES + 300, np.hypot(e, s))
        road = np.load(out / "roads.npy") / 255.
        picture = np.stack([trees * far, bare, trees * (1 - far), 1 - road], -1)
        Image.fromarray((255 * np.clip(picture, 0, 1) + .5).astype(np.uint8)).save(out / "cover.png")
        h = np.load(out / "houses.npz")["houses"]
        a, b = site.node(h[:, 0], h[:, 1])
        x, y = (a - eye[0]) * STEP, (eye[1] - b) * STEP
        near = maximum_filter(seen > 0, 9)[np.clip(np.round(b / 2).astype(int), 0, 4096), np.clip(np.round(a / 2).astype(int), 0, 4096)]
        ok = near & (np.hypot(x, y) < HOUSES)
        h = np.stack([x, y, map_coordinates(z, [b, a], order=1, mode="nearest") - eye[2], *h[:, 2:].T], 1)[ok].astype(np.float32)
        h = stand(h)
        low, high = limits(site, z, seen, eye)
        np.savez(out / "scene.npz", limits=np.array([low, high]), houses=h, place=place, normal=normal, faces=faces, uv=uv, **ground, wood=wood, shade=shade, eye=np.array(eye), sun=site.sun(), way=site.way)
        print(name, "eye at", round(eye[2]), "m;", len(faces), "triangles,", len(ground.get("close_faces", ())), "close ones;", len(wood), "trees,", len(shade), "of the game,", len(t), "of them on the painted ground;", len(h), "houses; from", low, "to", high, "degrees;", round(time.time() - t0), "s")
