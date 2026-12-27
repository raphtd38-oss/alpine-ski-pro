"""pack.py <site ...>: from the paintings of Blender (paint.py) to the files of the game, in public/mountains:
<site>.json   where the painter stood, the size of the picture, the light it was composed with
<site>.bin    the relief: the cuts of its triangles, then the heights of the new corners; at the end, the houses and the trees that stand on it (read by src/render/mountains/relief.ts)
<site>-sun.webp, <site>-clouds.webp   the picture by clear weather and under the clouds"""
import json, sys, time

import numpy as np
from numba import njit
from PIL import Image, ImageDraw, ImageFilter
from scipy.ndimage import distance_transform_edt, gaussian_filter, maximum_filter
from scipy.spatial import ConvexHull

from mesh import misfit
from place import NODES, ROOT, SITES, STEP, WORK, Site

OUT = ROOT / "public/mountains"
MANY, FEW = 360_000, 110_000                                          # triangles, for the best qualities and for the others
FINEST = .5                                                           # milliradians: half a pixel of a screen of 1080 lines
UNDER = 60.0                                                          # metres: the relief goes on that far under the edge of the ground that the game draws itself
UNIT = .1                                                             # metres: step of the heights in the file


# ---------------------------------------------------------------- the relief
def near_weight(site, seen):
    """How much a gap counts at each place: its distance is that to the piste itself, and what nobody sees hardly matters."""
    n = seen.shape[0]
    c = site.course(50.0)
    i, j = site.node(c[:, 0], c[:, 1], 12.5)
    x, y = np.meshgrid(np.arange(n, dtype=np.float32), np.arange(n, dtype=np.float32))
    a, b = np.array([i[0], j[0]]), np.array([i[-1], j[-1]])
    t = np.clip(((x - a[0]) * (b - a)[0] + (y - a[1]) * (b - a)[1]) / ((b - a) ** 2).sum(), 0, 1)
    straight = np.maximum(600, 12.5 * np.hypot(x - a[0] - t * (b - a)[0], y - a[1] - t * (b - a)[1]))
    out = np.where(maximum_filter(seen > 0, 5), 1, .08).astype(np.float32)
    lo, hi = np.maximum(0, np.array([j.min(), i.min()]).astype(int) - 200), np.array([j.max(), i.max()]).astype(int) + 200
    box = np.s_[lo[0]:hi[0], lo[1]:hi[1]]
    real = np.full(x[box].shape, 1e9, np.float32)
    for u, v in zip(i, j):
        real = np.minimum(real, 12.5 * np.hypot(x[box] - u, y[box] - v))
    out[box] *= straight[box] / np.maximum(250, real)
    return out


@njit(cache=True)
def walk(error, limit, room):
    """The triangles met on the way down the tree of cuts: corners, 1 when cut, and where the walk goes on after the parts of each."""
    n = error.shape[0]
    side = n - 1
    corners, cut, after = np.empty((room, 6), np.int16), np.zeros(room, np.uint8), np.zeros(room, np.int32)
    stack, open_ = np.empty((128, 6), np.int64), np.empty(128, np.int64)
    for k, v in enumerate((side, side, 0, 0, 0, side)):
        stack[0, k] = v
    for k, v in enumerate((0, 0, side, side, side, 0)):
        stack[1, k] = v
    top, met = 2, 0
    while top:
        top -= 1
        ax, ay, bx, by, cx, cy = stack[top]
        mx, my = (ax + bx) >> 1, (ay + by) >> 1
        corners[met] = stack[top]
        if abs(ax - cx) + abs(ay - cy) > 1 and error[my, mx] > limit:
            cut[met] = 1
            for k, v in enumerate((bx, by, cx, cy, mx, my)):
                stack[top, k] = v
            for k, v in enumerate((cx, cy, ax, ay, mx, my)):
                stack[top + 1, k] = v
            top += 2
        met += 1
    for k in range(met - 1, -1, -1):
        after[k] = after[after[k + 1]] if cut[k] else k + 1
    return corners[:met], cut[:met], after[:met]


@njit(cache=True)
def shown(corners, cut, after, seen, hole):
    """1 for the triangles, and for what is made of them, in which something is seen, not all of it under the ground that the game draws itself."""
    out = np.zeros(len(cut), np.uint8)
    for k in range(len(cut) - 1, -1, -1):
        if cut[k]:
            out[k] = out[k + 1] | out[after[k + 1]]
            continue
        ax, ay, bx, by, cx, cy = [int(v) for v in corners[k]]
        x0, x1, y0, y1 = min(ax, bx, cx), max(ax, bx, cx), min(ay, by, cy), max(ay, by, cy)
        if x0 >= hole[0] and x1 <= hole[2] and y0 >= hole[1] and y1 <= hole[3]:
            continue
        turn = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax)
        for j in range(y0 // 2, (y1 + 1) // 2 + 1):
            for i in range(x0 // 2, (x1 + 1) // 2 + 1):
                if out[k] or not seen[j, i]:
                    continue
                x, y = min(max(2 * i, x0), x1), min(max(2 * j, y0), y1)
                p = ((bx - ax) * (y - ay) - (by - ay) * (x - ax)) * turn
                q = ((cx - bx) * (y - by) - (cy - by) * (x - bx)) * turn
                r = ((ax - cx) * (y - cy) - (ay - cy) * (x - cx)) * turn
                if p >= 0 and q >= 0 and r >= 0:
                    out[k] = 1
    return out


@njit(cache=True)
def write(corners, cut, after, kept, fine, z, base):
    """The file: 2 bits a triangle met (0 not drawn, 1 drawn, 2 cut, 3 cut for the best qualities only), then the heights of the four corners of the region
    (two bytes), then for each cut that makes a new corner its height over the middle of the edge: one byte, or -128 and two bytes."""
    n = z.shape[0]
    marks, heights = np.zeros(len(cut) // 4 + 2, np.uint8), np.empty(3 * len(cut) + 8, np.uint8)
    height = np.full(z.shape, -2 ** 31, np.int32)                     # as the game will know them
    k = met = used = 0
    for j, i in ((0, 0), (0, n - 1), (n - 1, 0), (n - 1, n - 1)):
        d = height[j, i] = int(round((z[j, i] - base) / UNIT))
        heights[used], heights[used + 1] = d & 255, (d >> 8) & 255
        used += 2
    while k < len(cut):
        ax, ay, bx, by = [int(v) for v in corners[k][:4]]
        mx, my = (ax + bx) >> 1, (ay + by) >> 1
        mark = 0 if not kept[k] else 1 if not cut[k] else 3 if fine[k] else 2
        marks[met >> 2] |= mark << (2 * (met & 3))
        met += 1
        if mark < 2:
            k = after[k]
            continue
        if height[my, mx] == -2 ** 31:
            middle = (height[ay, ax] + height[by, bx]) >> 1
            d = int(round((z[my, mx] - base) / UNIT)) - middle
            height[my, mx] = middle + d
            if -128 < d < 128:
                heights[used] = d & 255
                used += 1
            else:
                heights[used], heights[used + 1], heights[used + 2] = 128, d & 255, (d >> 8) & 255
                used += 3
        k += 1
    return marks[:(met + 3) // 4], met, heights[:used]


@njit(cache=True)
def few(cut, after, kept, fine):
    """How many triangles are drawn without the cuts of the best qualities."""
    k = count = 0
    while k < len(cut):
        if kept[k] and (not cut[k] or fine[k]):
            count += 1
        k = k + 1 if kept[k] and cut[k] and not fine[k] else after[k]
    return count


def relief(site, base):
    z, seen = np.load(WORK / site.name / "heights.npy"), np.load(WORK / site.name / "seen.npy")
    c = site.course()
    i, j = site.node(c[[0, -1], 0], c[[0, -1], 1])
    error = misfit(z, near_weight(site, seen), (float(i[0]), float(j[0]), float(i[1]), float(j[1])))
    m, (a, b, c, d) = site.near, site.near["nativeWindow"]
    west, north = site.node(m["east"] + 5 * a + UNDER, m["north"] - 5 * b - UNDER)
    east, south = site.node(m["east"] + 5 * c - UNDER, m["north"] - 5 * d + UNDER)
    hole, eyes = np.array([west, north, east, south]), maximum_filter(seen > 0, 3)

    def cuts(limit):
        corners, cut, after = walk(error, limit, 12_000_000)
        kept = shown(corners, cut, after, eyes, hole)
        return corners, cut, after, kept, int(((cut == 0) & (kept == 1)).sum())

    def fit(most):
        low, high = FINEST, 12.
        if cuts(low)[-1] <= most:
            return low
        for _ in range(7):
            middle = (low * high) ** .5
            low, high = (middle, high) if cuts(middle)[-1] > most else (low, middle)
        return high

    best, light = fit(MANY), fit(FEW)
    corners, cut, after, kept, count = cuts(best)
    middles = error[(corners[:, 1].astype(int) + corners[:, 3]) >> 1, (corners[:, 0].astype(int) + corners[:, 2]) >> 1]
    fine = (middles <= light).astype(np.uint8)
    # Left out one by one, the cuts leave a few more triangles than a relief cut at `light` from the start.
    while few(cut, after, kept, fine) > FEW:
        light *= 1.002
        fine = (middles <= light).astype(np.uint8)
    marks, met, heights = write(corners, cut, after, kept, fine, z, base)
    return marks, met, heights, {"triangles": [count, few(cut, after, kept, fine)], "milliradians": [round(best, 2), round(light, 2)]}


def woods(site, base):
    """The trees of prepare.py (aside), eight bytes each: place from the start in quarters of a metre with the height of the foot in between, their own height, their look and kind."""
    t = np.load(WORK / site.name / "stand.npy")
    e, n = t[:, 0] - site.start[0], t[:, 1] - site.start[1]
    out = np.zeros(len(t), np.dtype([("x", "<i2"), ("y", "<i2"), ("z", "<i2"), ("tall", "u1"), ("look", "u1")]))
    out["x"], out["z"] = np.round((n * site.way[0] - e * site.way[1]) * 4), np.round((e * site.way[0] + n * site.way[1]) * 4)
    # Between two nodes of the relief the ground may be lower, by its tolerance.
    out["y"], out["tall"], out["look"] = np.round((t[:, 2] - base - .8) / UNIT), np.round(t[:, 3] / .2), t[:, 5] * 4 + t[:, 4]
    return out


def village(site, base):
    """The houses of standing.py, twelve bytes each: place from the start in quarters of a metre with the height of the foot in between, way of the ridge (from the way of the
    course, towards its left) in 256ths of a turn, length and width in thirds of a metre, height of the ridge in fifteenths."""
    h = np.load(WORK / site.name / "standing.npy")
    e, n = h[:, 0] - site.start[0], h[:, 1] - site.start[1]
    out = np.zeros(len(h), np.dtype([("x", "<i2"), ("y", "<i2"), ("z", "<i2"), ("way", "u1"), ("long", "u1"), ("wide", "u1"), ("tall", "u1"), ("spare", "<u2")]))
    out["x"], out["z"] = np.round((n * site.way[0] - e * site.way[1]) * 4), np.round((e * site.way[0] + n * site.way[1]) * 4)
    out["y"] = np.round((h[:, 2] - base) / UNIT)
    out["way"] = np.round((h[:, 5] - np.arctan2(site.way[1], site.way[0])) / (2 * np.pi) * 256).astype(int) % 256
    out["long"], out["wide"], out["tall"] = (np.clip(np.round(h[:, k] * f), 1, 255) for k, f in ((3, 3), (4, 3), (6, 15)))
    return out


def without_houses(site, picture, eye):
    """Takes the houses that the game builds out of the picture: the snow around them goes on where they were."""
    h = np.load(WORK / site.name / "standing.npy")
    rows, tall = picture.shape[0], picture.shape[1]
    mask = Image.new("L", (WIDTH, rows))
    draw = ImageDraw.Draw(mask)
    x, y, z = h[:, 0] - site.east - eye[0] * STEP, h[:, 1] - site.north + eye[1] * STEP, h[:, 2] - eye[2]
    c, s, L, W = np.cos(h[:, 5]), np.sin(h[:, 5]), h[:, 3] / 2 + 1.2, h[:, 4] / 2 + 1.2
    corners = np.stack([np.stack([x + c * a * L - s * b * W, y + s * a * L + c * b * W, z + t], -1) for a, b, t in
                        [(a, b, t) for a in (-1, 1) for b in (-1, 1) for t in (-1.5, h[:, 6] * .72 + .6)] + [(a, 0, h[:, 6] + .8) for a in (-1, 1)]], 1)
    u = np.degrees(np.arctan2(corners[..., 0], corners[..., 1])) % 360 * WIDTH / 360
    v = (site.high - fold(np.degrees(np.arctan2(corners[..., 2], np.hypot(corners[..., 0], corners[..., 1]))))) * WIDTH / 360
    for a, b in zip(u, v):
        if np.ptp(a) > WIDTH / 2:
            a = np.where(a < WIDTH / 2, a + WIDTH, a)
        hull = ConvexHull(np.stack([a, b], 1) + 1e-3 * np.arange(len(a))[:, None] ** 2 % .01).vertices
        for turn in (0, -WIDTH):
            draw.polygon([(a[k] + turn, b[k]) for k in hull], fill=255)
    gone = np.asarray(mask.filter(ImageFilter.MaxFilter(5))) > 0
    _, (j, i) = distance_transform_edt(gone, return_indices=True)
    bare, soft = picture[j, i], np.empty_like(picture)
    for k in range(picture.shape[2]):                                    # from the nearest snow, then softened where a house stood
        soft[..., k] = gaussian_filter(bare[..., k], 5, mode=("nearest", "wrap"))
    return np.where(gone[..., None], soft, picture)


# ---------------------------------------------------------------- the picture
FOLD = 25.0                                                           # degrees under the horizon: further down, the picture is half as high
WIDTH = 8192
# Light of the race on a white sheet, before the exposure of the camera: the sun when it faces it, the whole sky (measured in the game: docs/MONTAGNES.md).
SUN, SKY, CLOUDS = np.array([.926, .861, .669]), np.array([.206, .328, .509]), np.array([.98, 1.10, 1.23])


def fold(angle):
    return np.where(angle < -FOLD, -FOLD + (angle + FOLD) / 2, angle)


def unfold(v):
    return np.where(v < -FOLD, -FOLD + (v + FOLD) * 2, v)


def picture(site, low, high):
    """The light of the sun and that of the sky, one column of the picture by column of the paintings, its low part folded."""
    parts = [[np.load(WORK / site.name / f"parts/{a}-{light}.npy", mmap_mode="r") for a in range(0, 360, 45)] for light in ("sun", "sky")]
    rows = parts[0][0].shape[0]
    tall = int(round((high - float(fold(low))) * WIDTH / 360))
    # each row of the file is the mean of the rows of the painting that it covers
    edge = (high - unfold(high - np.arange(tall + 1) * 360 / WIDTH)) * rows / (high - low)
    out = []
    for light in parts:
        a = np.concatenate(light, 1).astype(np.float32)
        total = np.concatenate([np.zeros((1, *a.shape[1:]), np.float64), np.cumsum(a, 0, dtype=np.float64)])
        at = np.clip(edge, 0, rows)
        k = np.minimum(at.astype(int), rows - 1)
        upto = total[k] + (at - k)[:, None, None] * a[k]
        out.append(((upto[1:] - upto[:-1]) / np.maximum(1e-6, at[1:] - at[:-1])[:, None, None]).astype(np.float32))
    return out


def fill(colour, cover):
    """The colours go on into the sky: the relief of the game may pass the painted one by a pixel."""
    bare = cover < .6
    colour = colour / np.maximum(cover, .2)[..., None]
    pad = 64
    wide = np.concatenate([bare[:, -pad:], bare, bare[:, :pad]], 1)
    _, (j, i) = distance_transform_edt(wide, return_indices=True)
    j, i = j[:, pad:-pad], (i[:, pad:-pad] - pad) % colour.shape[1]
    return colour[j, i]


def save(colour, top, name):
    x = np.clip(colour / top, 0, 1)
    s = np.where(x <= .0031308, 12.92 * x, 1.055 * np.maximum(x, 1e-9) ** (1 / 2.4) - .055)
    Image.fromarray((255 * s + .5).astype(np.uint8)).save(OUT / name, "WEBP", quality=82, method=6)
    return (OUT / name).stat().st_size


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    for name in [a for a in sys.argv[1:] if not a.startswith("-")] or SITES:
        t0, site = time.time(), Site(name)
        base = float(site.near["startElevation"])
        marks, met, heights, about = relief(site, base)
        trees, houses = woods(site, base), village(site, base)
        with open(OUT / f"{name}.bin", "wb") as f:
            f.write(marks.tobytes()), f.write(heights.tobytes()), f.write(houses.tobytes()), f.write(trees.tobytes())
        print(name, about, "marks", len(marks), "heights", len(heights), "trees", trees.nbytes, "bytes;", round(time.time() - t0), "s", flush=True)
        scene = np.load(WORK / name / "scene.npz")
        low, high = scene["limits"]
        eye = scene["eye"]
        meta = {"version": 1, "site": name, "crs": site.crs, "east": site.east, "north": site.north, "step": STEP, "nodes": NODES, "base": base, "unit": UNIT,
                "marks": int(met), "trees": len(trees), "houses": len(houses), "woods": json.loads((WORK / name / "trees.json").read_text()), **about, "painter": [site.east + eye[0] * STEP, site.north - eye[1] * STEP, float(eye[2])], "low": float(low), "high": float(high), "fold": FOLD}
        if "--relief" not in sys.argv:
            site.high = high
            sun, sky = (without_houses(site, light, eye) for light in picture(site, low, high))
            size = {}
            for kind, light in (("sun", sun[..., :3] * SUN + sky[..., :3] * SKY), ("clouds", sky[..., :3] * CLOUDS)):
                top = 1.3 if kind == "sun" else 1.1
                size[kind] = save(fill(light, sun[..., 3]), top, f"{name}-{kind}.webp")
                meta[kind] = top
            meta["width"], meta["height"] = WIDTH, sun.shape[0]
            print(name, "picture", WIDTH, "x", sun.shape[0], size, round(time.time() - t0), "s", flush=True)
        (OUT / f"{name}.json").write_text(json.dumps(meta, indent=1) + "\n")
