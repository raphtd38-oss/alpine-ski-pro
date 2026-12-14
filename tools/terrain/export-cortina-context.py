#!/usr/bin/env python3
"""Export the measured surroundings of the Cortina course for the renderer.

Two public datasets complete the native 5 m Veneto LiDAR (never replaced):

* Regional relief, 36 x 36 km at 50 m, for the Dolomites skyline (Tofane,
  Cristallo, Pomagagnon, Sorapiss, Antelao, Croda da Lago, Cinque Torri...).
  Source: Mapzen/AWS "Terrain Tiles" (Terrarium PNG, zoom 12, ~26 m pixels).
  The 50 m grid is aligned on every tenth LiDAR node. Its nodes inside the
  rendered LiDAR rectangle (5950 x 3950 m) carry the exact LiDAR heights, so
  the regional cells that border it share their vertices with the LiDAR; the
  renderer skips the inner cells. Within 600 m outside, regional heights are
  blended into the LiDAR edge so that both surfaces meet without a step.
* Land cover, ESA WorldCover 2021 v200 (10 m, CC BY 4.0): the measured forest,
  meadows (the ski pistes in summer), rock and built-up classes. The local
  grid is aligned on every second LiDAR node; the regional grid stores the
  fraction of tree and bare/rock cover per 50 m cell.

Requires numpy, pillow, rasterio, pyproj (pip install numpy pillow rasterio pyproj).
Downloads are cached in --cache and their SHA-256 written to
data/terrain/cortina-context/SHA256SUMS, so that a rebuild can be audited.
"""
import argparse
import hashlib
import io
import json
import math
from pathlib import Path
from urllib.request import urlopen

import numpy as np
from PIL import Image
import rasterio
from rasterio.windows import from_bounds
from pyproj import Transformer

ROOT = Path(__file__).resolve().parents[2]
PUBLIC = ROOT / "public/terrain"
DATA = ROOT / "data/terrain/cortina-context"
TERRARIUM = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png"
WORLDCOVER = ("https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/"
              "ESA_WorldCover_10m_2021_v200_{tile}_Map.tif")
ZOOM = 12
NODES = 720          # regional nodes per side (36 km)
SPACING = 50.0       # regional grid spacing: ten LiDAR cells
STRIDE = 10          # LiDAR cells per regional cell
BLEND = 600.0        # regional -> LiDAR blending band, metres
LOCAL_STEP = 2       # land cover every second 5 m LiDAR node (10 m)


def sha(data):
    return hashlib.sha256(data).hexdigest()


def fetch(url, cache, sums):
    name = url.split("://", 1)[1].replace("/", "_")
    path = cache / name
    if not path.is_file():
        with urlopen(url, timeout=120) as response:
            path.write_bytes(response.read())
    raw = path.read_bytes()
    sums[url] = sha(raw)
    return raw


def regional_relief(meta, cache, sums):
    to_ll = Transformer.from_crs("EPSG:7795", "EPSG:4326", always_xy=True)
    # Centred near start + (800, -300) m, aligned on the LiDAR north-west node.
    cx, cy = meta["start"][0] + 800.0, meta["start"][1] - 300.0
    n = NODES
    i0 = n // 2 - int(round((cx - meta["east"]) / SPACING))
    j0 = n // 2 - int(round((meta["north"] - cy) / SPACING))
    east = meta["east"] + SPACING * (np.arange(n) - i0)
    north = meta["north"] - SPACING * (np.arange(n) - j0)
    ee, nn = np.meshgrid(east, north)
    lon, lat = (np.asarray(v) for v in to_ll.transform(ee.ravel(), nn.ravel()))
    tiles = 2 ** ZOOM
    fx = (lon + 180) / 360 * tiles
    fy = (1 - np.arcsinh(np.tan(np.radians(lat))) / math.pi) / 2 * tiles
    x0, x1, y0, y1 = int(fx.min()), int(fx.max()), int(fy.min()), int(fy.max())
    mosaic = np.zeros(((y1 - y0 + 1) * 256, (x1 - x0 + 1) * 256))
    for ty in range(y0, y1 + 1):
        for tx in range(x0, x1 + 1):
            png = fetch(TERRARIUM.format(z=ZOOM, x=tx, y=ty), cache, sums)
            rgb = np.asarray(Image.open(io.BytesIO(png)).convert("RGB")).astype(float)
            mosaic[(ty - y0) * 256:(ty - y0 + 1) * 256, (tx - x0) * 256:(tx - x0 + 1) * 256] = \
                rgb[..., 0] * 256 + rgb[..., 1] + rgb[..., 2] / 256 - 32768
    px, py = (fx - x0) * 256 - .5, (fy - y0) * 256 - .5
    i = np.clip(px.astype(int), 0, mosaic.shape[1] - 2)
    j = np.clip(py.astype(int), 0, mosaic.shape[0] - 2)
    u, v = px - i, py - j
    h = (mosaic[j, i] * (1 - u) * (1 - v) + mosaic[j, i + 1] * u * (1 - v) +
         mosaic[j + 1, i] * (1 - u) * v + mosaic[j + 1, i + 1] * u * v).reshape(n, n)
    return east, north, h, lon.reshape(n, n), lat.reshape(n, n)


def bilinear(grid, east0, north0, spacing, e, n):
    u = np.clip((e - east0) / spacing, 0, grid.shape[1] - 1.000001)
    v = np.clip((north0 - n) / spacing, 0, grid.shape[0] - 1.000001)
    i, j = u.astype(int), v.astype(int)
    u, v = u - i, v - j
    return (grid[j, i] * (1 - u) * (1 - v) + grid[j, i + 1] * u * (1 - v) +
            grid[j + 1, i] * (1 - u) * v + grid[j + 1, i + 1] * u * v)


def inner_rectangle(meta):
    """Rendered LiDAR rectangle: whole regional cells (cols/rows 0..1190/790)."""
    cols = (meta["columns"] - 1) // STRIDE * STRIDE
    rows = (meta["rows"] - 1) // STRIDE * STRIDE
    e0, n0 = meta["east"], meta["north"]
    return e0, n0, e0 + 5 * cols, n0 - 5 * rows, cols, rows


def join_lidar(meta, lidar, east, north, h):
    """Share the LiDAR heights on the inner nodes and blend the ring outside."""
    e0, n0, e1, n1, cols, rows = inner_rectangle(meta)
    ee, nn = np.meshgrid(east, north)
    inside = (ee >= e0 - 1e-6) & (ee <= e1 + 1e-6) & (nn <= n0 + 1e-6) & (nn >= n1 - 1e-6)
    out = h.copy()
    ci = np.rint((ee[inside] - e0) / 5).astype(int)
    ri = np.rint((n0 - nn[inside]) / 5).astype(int)
    out[inside] = lidar[ri, ci]                       # exact native nodes
    ce, cn = np.clip(ee, e0, e1), np.clip(nn, n1, n0)
    distance = np.hypot(ee - ce, nn - cn)
    band = (~inside) & (distance < BLEND)
    residual = (bilinear(lidar, e0, n0, 5, ce[band], cn[band]) -
                bilinear(h, east[0], north[0], SPACING, ce[band], cn[band]))
    t = 1 - distance[band] / BLEND
    out[band] += residual * t * t * (3 - 2 * t)
    i = np.flatnonzero(np.abs(east - e0) < 1e-6)[0]
    j = np.flatnonzero(np.abs(north - n0) < 1e-6)[0]
    return out, inside, [int(i), int(j), int(i + cols // STRIDE), int(j + rows // STRIDE)]


def worldcover(lon, lat, sums):
    classes = np.zeros(lon.shape, np.uint8)
    env = rasterio.Env(GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR",
                       CPL_VSIL_CURL_ALLOWED_EXTENSIONS=".tif")
    with env:
        for tile, lon0, lat0 in (("N45E012", 12, 45), ("N45E009", 9, 45)):
            sel = (lon >= lon0) & (lon < lon0 + 3) & (lat >= lat0) & (lat < lat0 + 3)
            if not sel.any():
                continue
            url = WORLDCOVER.format(tile=tile)
            with rasterio.open(url) as src:
                window = from_bounds(lon[sel].min() - .001, lat[sel].min() - .001,
                                     lon[sel].max() + .001, lat[sel].max() + .001, src.transform)
                data = src.read(1, window=window)
                tr = src.window_transform(window)
                sums[f"{url}#window={tr.c:.6f},{tr.f:.6f},{data.shape[1]}x{data.shape[0]}"] = sha(data.tobytes())
                ci = np.clip(((lon[sel] - tr.c) / tr.a).astype(int), 0, data.shape[1] - 1)
                ri = np.clip(((lat[sel] - tr.f) / tr.e).astype(int), 0, data.shape[0] - 1)
                classes[sel] = data[ri, ci]
    return classes


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cache", type=Path, default=ROOT / ".cache/terrain",
                        help="download cache (default: .cache/terrain, ignored by Git)")
    opts = parser.parse_args()
    opts.cache.mkdir(parents=True, exist_ok=True)
    meta = json.loads((PUBLIC / "cortina-veneto.json").read_text())
    lidar = np.fromfile(PUBLIC / "cortina-veneto.f32", dtype="<f4").reshape(meta["rows"], meta["columns"])
    sums = {}

    east, north, raw, lon, lat = regional_relief(meta, opts.cache, sums)
    heights, inside, inner = join_lidar(meta, lidar.astype(float), east, north, raw)
    if heights.min() < 0 or heights.max() > 6500:
        raise ValueError("regional relief outside the u16 decimetre range")

    # Regional land cover: 6 x 6 samples per 60 m cell, aggregated to fractions.
    sub = 6
    to_ll = Transformer.from_crs("EPSG:7795", "EPSG:4326", always_xy=True)
    n = len(east)
    se = east[0] - SPACING / 2 + SPACING / sub * (np.arange(n * sub) + .5)
    sn = north[0] + SPACING / 2 - SPACING / sub * (np.arange(n * sub) + .5)
    see, snn = np.meshgrid(se, sn)
    slon, slat = (np.asarray(v).reshape(see.shape) for v in to_ll.transform(see.ravel(), snn.ravel()))
    cover = worldcover(slon, slat, sums).reshape(n, sub, n, sub)
    tree = (cover == 10).mean((1, 3))
    rock = ((cover == 60) | (cover == 70) | (cover == 100)).mean((1, 3))

    # Local land cover on every second native LiDAR node (10 m).
    cols, rows = (meta["columns"] + 1) // LOCAL_STEP, (meta["rows"] + 1) // LOCAL_STEP
    le = meta["east"] + 5 * LOCAL_STEP * np.arange(cols)
    ln = meta["north"] - 5 * LOCAL_STEP * np.arange(rows)
    lee, lnn = np.meshgrid(le, ln)
    llon, llat = (np.asarray(v).reshape(lee.shape) for v in to_ll.transform(lee.ravel(), lnn.ravel()))
    local = worldcover(llon, llat, sums)

    blob = (np.round(heights * 10).astype("<u2").tobytes() +
            np.round(tree * 255).astype(np.uint8).tobytes() +
            np.round(rock * 255).astype(np.uint8).tobytes())
    (PUBLIC / "cortina-context.bin").write_bytes(blob)
    (PUBLIC / "cortina-landcover.u8").write_bytes(local.astype(np.uint8).tobytes())
    context = {
        "version": 1, "crs": "EPSG:7795",
        "spacing": SPACING, "columns": n, "rows": n,
        "east": float(east[0]), "north": float(north[0]),
        "layers": ["height:u16:0.1m", "tree:u8:fraction", "rock:u8:fraction"],
        "blendM": BLEND,
        # Regional node indices [i0, j0, i1, j1] of the rendered LiDAR rectangle;
        # its nodes are native LiDAR heights and its cells are not drawn.
        "lidarInner": inner,
        "landcover": {
            "file": "cortina-landcover.u8", "spacing": 5 * LOCAL_STEP,
            "columns": cols, "rows": rows, "east": meta["east"], "north": meta["north"],
            "classes": {"10": "tree cover", "20": "shrubland", "30": "grassland",
                        "40": "cropland", "50": "built-up", "60": "bare / sparse vegetation",
                        "70": "snow and ice", "80": "permanent water", "90": "herbaceous wetland",
                        "100": "moss and lichen"},
        },
        "attribution": ("Relief: Mapzen/AWS Terrain Tiles (EU-DEM, SRTM; produced using Copernicus data "
                        "and information funded by the European Union). Land cover: ESA WorldCover 10 m "
                        "2021 v200, © ESA WorldCover project / Contains modified Copernicus Sentinel data "
                        "(2021) processed by ESA WorldCover consortium, CC BY 4.0."),
    }
    (PUBLIC / "cortina-context.json").write_text(json.dumps(context, indent=1) + "\n")
    DATA.mkdir(parents=True, exist_ok=True)
    (DATA / "SHA256SUMS").write_text("".join(f"{v}  {k}\n" for k, v in sorted(sums.items())))
    outputs = {p.name: sha(p.read_bytes()) for p in
               (PUBLIC / "cortina-context.bin", PUBLIC / "cortina-landcover.u8", PUBLIC / "cortina-context.json")}
    (DATA / "OUTPUTS.SHA256").write_text("".join(f"{v}  public/terrain/{k}\n" for k, v in sorted(outputs.items())))
    print(json.dumps({"regional": [n, n, SPACING], "relief": [float(heights.min()), float(heights.max())],
                      "innerNodes": int(inside.sum()), "lidarInner": inner, "local": [cols, rows],
                      "treeShareLocal": float((local == 10).mean()), "bytes": len(blob)}))


if __name__ == "__main__":
    main()
