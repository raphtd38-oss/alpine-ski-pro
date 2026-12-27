"""picture.py <site ...>: the winter picture of the region of a piste, from Sentinel-2 (10 m a pixel, 51.2 km, row 0 in the north), and what the ground is made of.
Each pixel is a mix of snow, conifers and rock, each in the sun or in the shade: the shares are found by least squares on five bands, so that the light of that day
goes away. ESA WorldCover (10 m, 2021) tells the classes of the ground: forest, buildings, water...
Writes <WORK>/<site>/bands.npz (reflectance x 10000), cover.npz (snow, fir, rock, sun, level) and land.npy (the classes)."""
import math, os, sys, time
from concurrent.futures import ThreadPoolExecutor

import numpy as np

os.environ.update(GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR", GDAL_HTTP_MULTIPLEX="YES", GDAL_HTTP_MAX_RETRY="4", GDAL_HTTP_RETRY_DELAY="2", GDAL_CACHEMAX="256", AWS_NO_SIGN_REQUEST="YES")
import rasterio
from numba import njit, prange
from pyproj import Transformer
from rasterio.enums import Resampling
from rasterio.transform import from_origin
from rasterio.vrt import WarpedVRT

from place import SITES, SPAN, WORK, Site

ROOT = "https://sentinel-cogs.s3.us-west-2.amazonaws.com/sentinel-s2-l2a-cogs/"
LAND = "https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/ESA_WorldCover_10m_2021_v200_N{:02d}E{:03d}_Map.tif"
PIXEL = 10.0
# Clear days with snow down in the valleys: (square of the grid of the satellite, picture). Neighbours fill what the first one leaves.
PICTURES = {
    "cortina": ["32/T/QS:S2B_32TQS_20210217_1_L2A"],
    "adelboden": ["32/T/LS:S2B_32TLS_20210223_1_L2A", "32/T/MS:S2B_32TMS_20210223_1_L2A"],
    "planai": ["33/T/UN:S2B_33TUN_20230214_0_L2A", "33/T/VN:S2B_33TVN_20230214_0_L2A"],
    "wengen": ["32/T/MS:S2A_32TMS_20210225_1_L2A", "32/T/LS:S2A_32TLS_20210225_1_L2A", "32/T/LS:S2B_32TLS_20210223_1_L2A"],
}
BANDS = ("B02", "B03", "B04", "B08", "B11")
# Reflectance of each matter in full sun (blue, green, red, near and short infrared), read in the pictures themselves.
SNOW = np.array([.93, .92, .92, .83, .045])
FIR = np.array([.020, .026, .022, .155, .052])
ROCK = np.array([.24, .28, .31, .37, .33])
SHADE = np.array([.360, .287, .216, .192, .100])                    # what the sky alone gives, over full sun


def grid(site):
    n = round(SPAN / PIXEL)
    return dict(crs=site.crs, transform=from_origin(site.east, site.north, PIXEL, PIXEL), width=n, height=n)


def land(site):
    to = Transformer.from_crs(site.crs, 4326, always_xy=True)
    corners = [to.transform(site.east + a * SPAN, site.north - b * SPAN) for a in (0, .5, 1) for b in (0, .5, 1)]
    out = np.zeros((round(SPAN / PIXEL),) * 2, np.uint8)
    for n, e in sorted({(int(math.floor(y / 3) * 3), int(math.floor(x / 3) * 3)) for x, y in corners}):
        with rasterio.open(LAND.format(n, e)) as s, WarpedVRT(s, resampling=Resampling.nearest, src_nodata=0, nodata=0, **grid(site)) as v:
            a = v.read(1)
        out = np.where(out == 0, a, out)
    return out


def band(site, name):
    out = np.zeros((round(SPAN / PIXEL),) * 2, np.uint16)
    for item in PICTURES[site.name]:
        square, picture = item.split(":")
        day = picture.split("_")[2]
        url = f"{ROOT}{square}/{day[:4]}/{int(day[4:6])}/{picture}/{name}.tif"
        with rasterio.open(url) as s, WarpedVRT(s, resampling=Resampling.bilinear, src_nodata=0, nodata=0, **grid(site)) as v:
            a = v.read(1)
        out = np.where(out == 0, a, out)
    return out


@njit(parallel=True, fastmath=True, cache=True)
def shares(pictures, matter, turns, out):
    h, w, b = pictures.shape
    m = matter.shape[0]
    for i in prange(h):
        G = np.empty((m, m), np.float32)
        r, x, weight = np.empty(m, np.float32), np.empty(m, np.float32), np.empty(b, np.float32)
        for j in range(w):
            total = 0.
            for k in range(b):
                total += pictures[i, j, k]
            for k in range(b):                                       # an error counts by its share of the value
                weight[k] = 1. / (.02 + .6 * pictures[i, j, k] + .06 * total) ** 2
            for p in range(m):
                r[p] = 0.
                for k in range(b):
                    r[p] += weight[k] * matter[p, k] * pictures[i, j, k]
                for q in range(p, m):
                    s = 0.
                    for k in range(b):
                        s += weight[k] * matter[p, k] * matter[q, k]
                    G[p, q] = s
                    G[q, p] = s
                x[p] = .15
            for _ in range(turns):                                   # one share after the other, never under zero
                for p in range(m):
                    s = r[p]
                    for q in range(m):
                        if q != p:
                            s -= G[p, q] * x[q]
                    x[p] = max(0., s / (G[p, p] * 1.0002))
            for p in range(m):
                out[i, j, p] = x[p]


if __name__ == "__main__":
    for name in sys.argv[1:] or SITES:
        t0, site = time.time(), Site(name)
        out = WORK / name
        out.mkdir(parents=True, exist_ok=True)
        with ThreadPoolExecutor(3) as pool:
            bands = dict(zip(BANDS, pool.map(lambda b: band(site, b), BANDS)))
        np.savez(out / "bands.npz", **bands)
        np.save(out / "land.npy", land(site))
        a = np.stack([bands[b] for b in BANDS], -1).astype(np.float32) / 1e4
        missing = float((a.sum(-1) == 0).mean())
        matter = np.stack([SNOW, FIR, ROCK, SNOW * SHADE, FIR * SHADE, ROCK * SHADE]).astype(np.float32)
        x = np.zeros((*a.shape[:2], 6), np.float32)
        shares(a, matter, 60, x)
        total = x.sum(-1) + 1e-4
        cover = dict(snow=(x[..., 0] + x[..., 3]) / total, fir=(x[..., 1] + x[..., 4]) / total, rock=(x[..., 2] + x[..., 5]) / total, sun=x[..., :3].sum(-1) / total, level=total)
        np.savez(out / "cover.npz", **{k: v.astype(np.float16) for k, v in cover.items()})
        print(name, a.shape, f"missing {missing:.4f};", {k: round(float(v.mean()), 3) for k, v in cover.items()}, round(time.time() - t0), "s")
