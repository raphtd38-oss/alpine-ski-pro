"""heights.py <site ...>: the measured heights of the mountains around a piste, every 6.25 m over 51.2 km.
Read from the open tiles of Mapterhorn, which put together the surveys of each country: swissALTI3D (0.5 m), BEV Austria (1 m), Province of Bolzano (2.5 m), Trentino (5 m)
and TINITALY (10 m) for the rest of the Dolomites. Around the piste the 5 m survey of the game keeps its own heights, with a passage of 300 m.
Writes <WORK>/<site>/heights.npy (metres, row 0 in the north)."""
import io, sys, time
from concurrent.futures import ThreadPoolExecutor

import numpy as np
from PIL import Image
from pyproj import Transformer
from scipy.ndimage import distance_transform_edt, map_coordinates, uniform_filter

from archive import Archive
from place import NODES, SITES, STEP, WORK, Site

TILES = "https://s3.us-west-2.amazonaws.com/us-west-2.opendata.source.coop/mapterhorn/mapterhorn/6-{}-{}.pmtiles"
HALF = 20037508.342789244                                             # half the side of the map of the tiles, metres
SIDE = 512
_open = {}


def tiles(site, zoom, e0, e1, n0, n1):
    """Heights of the tiles that cover a rectangle: (array, x and y of its corner on the map, size of a pixel there)."""
    to = Transformer.from_crs(site.crs, 3857, always_xy=True)
    p = np.array([to.transform(e0 + a * (e1 - e0), n0 + b * (n1 - n0)) for a in np.linspace(0, 1, 9) for b in np.linspace(0, 1, 9)])
    size = 2 * HALF / 2 ** zoom
    x0, x1 = int((p[:, 0].min() + HALF) / size), int((p[:, 0].max() + HALF) / size)
    y0, y1 = int((HALF - p[:, 1].max()) / size), int((HALF - p[:, 1].min()) / size)
    for x in {x0 >> (zoom - 6), x1 >> (zoom - 6)}:
        for y in {y0 >> (zoom - 6), y1 >> (zoom - 6)}:
            if (x, y) not in _open:
                _open[x, y] = Archive(TILES.format(x, y))

    def one(at):
        x, y = at
        data = _open[x >> (zoom - 6), y >> (zoom - 6)].tile(zoom, x, y)
        assert data, f"tile {zoom}/{x}/{y} is missing"
        a = np.asarray(Image.open(io.BytesIO(data)).convert("RGB")).astype(np.float64)
        return at, a[..., 0] * 256 + a[..., 1] + a[..., 2] / 256 - 32768

    whole = np.empty(((y1 - y0 + 1) * SIDE, (x1 - x0 + 1) * SIDE), np.float32)
    with ThreadPoolExecutor(12) as pool:
        for (x, y), a in pool.map(one, [(x, y) for x in range(x0, x1 + 1) for y in range(y0, y1 + 1)]):
            whole[(y - y0) * SIDE:(y - y0 + 1) * SIDE, (x - x0) * SIDE:(x - x0 + 1) * SIDE] = a
    return whole, x0 * size - HALF, HALF - y0 * size, size / SIDE, to


def read(site, zoom, i0, i1, j0, j1, step=STEP):
    """Heights of the nodes [i0, i1) x [j0, j1) of the grid (of a finer one that has the same corner, with another step)."""
    whole, left, top, pixel, to = tiles(site, zoom, site.east + step * i0, site.east + step * i1, site.north - step * j1, site.north - step * j0)
    out = np.empty((j1 - j0, i1 - i0), np.float32)
    # The projection is smooth: known every 16 nodes, straight in between.
    ci, cj = np.arange(i0, i1 + 16, 16), np.arange(j0, j1 + 16, 16)
    e, n = np.meshgrid(site.east + step * ci, site.north - step * cj)
    x, y = to.transform(e, n)
    cx, cy = (np.asarray(x) - left) / pixel - .5, (top - np.asarray(y)) / pixel - .5
    for j in range(0, j1 - j0, 512):
        jj = np.arange(j, min(j + 512, j1 - j0))
        gj, gi = np.meshgrid(jj / 16, np.arange(i1 - i0) / 16, indexing="ij")
        out[jj] = map_coordinates(whole, [map_coordinates(cy, [gj, gi], order=1), map_coordinates(cx, [gj, gi], order=1)], order=1, mode="nearest")
    return out


def join(site, z):
    """Puts the 5 m survey of the piste in, and lets the gap die out around it."""
    lidar, n, a = site.lidar(), site.near, site.inner
    margin = 64
    sj, si = slice(a[1] - margin, a[3] + 1 + margin), slice(a[0] - margin, a[2] + 1 + margin)
    e, nn = np.meshgrid(site.east + STEP * np.arange(si.start, si.stop), site.north - STEP * np.arange(sj.start, sj.stop))
    known = map_coordinates(lidar, [np.clip((n["north"] - nn) / 5, 0, lidar.shape[0] - 1), np.clip((e - n["east"]) / 5, 0, lidar.shape[1] - 1)], order=1)
    inside = np.zeros(known.shape, bool)
    inside[margin:-margin, margin:-margin] = True
    gap = known - z[sj, si]
    away, near = distance_transform_edt(~inside, return_indices=True)
    t = np.clip(1 - away * STEP / 300, 0, 1)
    z[sj, si] += np.where(inside, gap, uniform_filter(gap, 5)[near[0], near[1]] * t * t * (3 - 2 * t))
    g = gap[inside]
    return dict(median=round(float(np.median(g)), 2), spread=round(float(g.std()), 2), worst=round(float(np.abs(g).max()), 1))


if __name__ == "__main__":
    for name in sys.argv[1:] or SITES:
        t0, site = time.time(), Site(name)
        (WORK / name).mkdir(parents=True, exist_ok=True)
        z = read(site, 13, 0, NODES, 0, NODES)
        # Twice as fine near the piste, where the cliffs are seen from close.
        c, r = (NODES - 1) // 2, 1024
        z[c - r:c + r + 1, c - r:c + r + 1] = read(site, 14, c - r, c + r + 1, c - r, c + r + 1)
        gap = join(site, z)
        assert np.isfinite(z).all() and z.min() > 100, "heights are missing"
        np.save(WORK / name / "heights.npy", z)
        print(name, "from", round(float(z.min())), "to", round(float(z.max())), "m; survey of the piste minus tiles:", gap, round(time.time() - t0), "s")
