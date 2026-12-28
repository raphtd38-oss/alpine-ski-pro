#!/usr/bin/env python3
"""Export a measured race site (Planai, Adelboden, Wengen) for the game.

Same contract as the Cortina assets (export-cortina-veneto.py and
export-cortina-context.py), for any site:

* <site>.f32 / <site>.json: one 5 m height grid, north-up in the site's
  national grid, used for BOTH drawing and contact. The game frame is a rigid
  rotation of it (no length scaling): z runs from the start to the finish
  along the chord, x across it; the race axis is the OSM piste between the
  start and finish elevation crossings.
  - Planai (Austria): DGM Österreich 10 m as served by Mapzen/AWS Terrain
    Tiles (Terrarium, zoom 15), resampled bilinearly onto the 5 m UTM 33N grid.
  - Adelboden, Wengen (Switzerland): swisstopo swissALTI3D 2 m, averaged onto
    the 5 m LV95 grid.
* <site>-context.bin / .json, <site>-landcover.u8: the 36 x 36 km relief
  (Terrain Tiles zoom 12, 50 m, sharing the local nodes inside the 5 m grid)
  and ESA WorldCover 2021 land cover (forest, meadows, rock, buildings).

The OSM pistes are pinned in data/terrain/<site>/osm-runs.geojson
(fetch-overture-runs.py). Downloads are cached in .cache/terrain and their
SHA-256 written to data/terrain/<site>/SHA256SUMS.

Requires numpy, pillow, rasterio, pyproj.
"""
import argparse
import hashlib
import io
import json
import math
from pathlib import Path
from urllib.request import urlopen

import numpy as np
import rasterio
from PIL import Image
from pyproj import Transformer
from rasterio.transform import Affine
from rasterio.warp import Resampling, reproject
from rasterio.windows import from_bounds

ROOT = Path(__file__).resolve().parents[2]
PUBLIC = ROOT / "public/terrain"
TERRARIUM = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png"
WORLDCOVER = ("https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/"
              "ESA_WorldCover_10m_2021_v200_{tile}_Map.tif")
STAC = "https://data.geo.admin.ch/api/stac/v0.9/collections/ch.swisstopo.swissalti3d/items"
SPACING = 5.0
MARGIN = 1000.0      # measured 5 m terrain around the race, metres
REGION_NODES = 720   # 36 km of regional relief at 50 m
REGION_SPACING = 50.0
STRIDE = 10          # local cells per regional cell
BLEND = 600.0
LOCAL_STEP = 2       # land cover every second 5 m node (10 m)

SITES = {
    # Schladming night slalom, 28 Jan 2026 (FIS 0012): drops 214 / 218 m.
    # The finish line stands where the OSM piste enters the Planai stadium.
    "planai": dict(crs="EPSG:32633", dem="terrarium", finish="end", drop=214.0,
                   name="Schladming — Planai", piste="WM Herrenstrecke (piste 1)",
                   dem_credit="DGM Österreich 10 m (geoland.at, CC BY 3.0 AT per Mapzen) via Mapzen/AWS Terrain Tiles"),
    # Adelboden giant slalom, 10 Jan 2026: 420 m drop from the top of the
    # mapped Weltcup piste (the start house).
    "adelboden": dict(crs="EPSG:2056", dem="swissalti3d", start="top", drop=420.0,
                      name="Adelboden — Chuenisbärgli", piste="Weltcup (piste 80)",
                      dem_credit="swissALTI3D 2 m © swisstopo (Open Government Data)"),
    # Wengen downhill, 17 Jan 2026: started at the Hundschopf because of wind;
    # finish 1287 m. The game starts at 1814 m, below the long traverse under
    # the Hundschopf: from a standing start it was crossed at 30 km/h
    # (docs/DEPART_DESCENTE.md; move-start.py rewrites the frame alone).
    "wengen": dict(crs="EPSG:2056", dem="swissalti3d", start_elevation=1814.0, finish_elevation=1287.0,
                   ways=3, name="Wengen — Lauberhorn", piste="Lauberhorn Weltcup-Abfahrt (piste 45)",
                   dem_credit="swissALTI3D 2 m © swisstopo (Open Government Data)"),
}


def sha(data):
    return hashlib.sha256(data).hexdigest()


def fetch(url, cache, sums):
    path = cache / url.split("://", 1)[1].replace("/", "_")
    if not path.is_file():
        with urlopen(url, timeout=180) as response:
            path.write_bytes(response.read())
    raw = path.read_bytes()
    sums[url] = sha(raw)
    return raw


def route(site, spec):
    """The race piste, chained in descent order, in the site's grid (metres)."""
    features = json.loads((ROOT / "data/terrain" / site / "osm-runs.geojson").read_text())["features"]
    to_grid = Transformer.from_crs("EPSG:4326", spec["crs"], always_xy=True)
    points = []
    for f in features[:spec.get("ways", len(features))]:
        p = np.array([to_grid.transform(*c) for c in f["geometry"]["coordinates"]])
        if points:
            if np.linalg.norm(p[-1] - points[-1]) < np.linalg.norm(p[0] - points[-1]):
                p = p[::-1]
            if np.linalg.norm(p[0] - points[-1]) > 30:
                raise ValueError(f"{site}: OSM ways do not join ({np.linalg.norm(p[0] - points[-1]):.0f} m)")
            p = p[1:]
        points.extend(p)
    return np.array(points)


def grid_for(points, pad):
    lo, hi = points.min(0) - pad, points.max(0) + pad
    east, north = math.floor(lo[0] / 10) * 10, math.ceil(hi[1] / 10) * 10
    columns = int(math.ceil((hi[0] - east) / SPACING)) + 1
    rows = int(math.ceil((north - lo[1]) / SPACING)) + 1
    return east, north, columns, rows


def destination(east, north, columns, rows):
    """Raster whose cell centres are the grid nodes."""
    return Affine(SPACING, 0, east - SPACING / 2, 0, -SPACING, north + SPACING / 2)


def terrarium_dem(crs, east, north, columns, rows, cache, sums, zoom=15):
    to_ll = Transformer.from_crs(crs, "EPSG:4326", always_xy=True)
    corners = [to_ll.transform(e, n) for e in (east, east + SPACING * columns)
               for n in (north, north - SPACING * rows)]
    tiles = 2 ** zoom
    fx = [(lon + 180) / 360 * tiles for lon, _ in corners]
    fy = [(1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * tiles for _, lat in corners]
    x0, x1, y0, y1 = int(min(fx)) - 1, int(max(fx)) + 1, int(min(fy)) - 1, int(max(fy)) + 1
    mosaic = np.zeros(((y1 - y0 + 1) * 256, (x1 - x0 + 1) * 256), np.float32)
    for ty in range(y0, y1 + 1):
        for tx in range(x0, x1 + 1):
            rgb = np.asarray(Image.open(io.BytesIO(fetch(TERRARIUM.format(z=zoom, x=tx, y=ty), cache, sums)))
                             .convert("RGB")).astype(np.float32)
            mosaic[(ty - y0) * 256:(ty - y0 + 1) * 256, (tx - x0) * 256:(tx - x0 + 1) * 256] = \
                rgb[..., 0] * 256 + rgb[..., 1] + rgb[..., 2] / 256 - 32768
    world = 40075016.686
    size = world / tiles / 256
    source = Affine(size, 0, -world / 2 + x0 * world / tiles, 0, -size, world / 2 - y0 * world / tiles)
    out = np.full((rows, columns), np.nan, np.float32)
    reproject(mosaic, out, src_transform=source, src_crs="EPSG:3857",
              dst_transform=destination(east, north, columns, rows), dst_crs=crs,
              resampling=Resampling.bilinear, dst_nodata=np.nan)
    return out


def swissalti3d_dem(east, north, columns, rows, cache, sums):
    e0, e1 = math.floor((east - SPACING) / 1000), math.floor((east + SPACING * columns) / 1000)
    n0, n1 = math.floor((north - SPACING * rows) / 1000), math.floor((north + SPACING) / 1000)
    to_ll = Transformer.from_crs("EPSG:2056", "EPSG:4326", always_xy=True)
    lon0, lat0 = to_ll.transform(e0 * 1000 + 10, n0 * 1000 + 10)
    lon1, lat1 = to_ll.transform(e1 * 1000 + 990, n1 * 1000 + 990)
    hrefs, url = {}, f"{STAC}?bbox={lon0},{lat0},{lon1},{lat1}&limit=100"
    while url:
        page = json.loads(urlopen(url, timeout=60).read())
        for f in page["features"]:
            tile, year = f["id"].rsplit("_", 1)[1], f["id"].split("_")[1]
            asset = [a["href"] for k, a in f["assets"].items() if k.endswith("_2_2056_5728.tif")]
            if asset and (tile not in hrefs or year > hrefs[tile][0]):
                hrefs[tile] = (year, asset[0])
        url = next((l["href"] for l in page.get("links", []) if l.get("rel") == "next"), None)
    mosaic = np.full(((n1 - n0 + 1) * 500, (e1 - e0 + 1) * 500), np.nan, np.float32)
    for ek in range(e0, e1 + 1):
        for nk in range(n0, n1 + 1):
            if f"{ek}-{nk}" not in hrefs:
                raise ValueError(f"swissALTI3D tile {ek}-{nk} missing")
            with rasterio.open(io.BytesIO(fetch(hrefs[f"{ek}-{nk}"][1], cache, sums))) as src:
                if src.res != (2.0, 2.0) or (src.bounds.left, src.bounds.top) != (ek * 1000, nk * 1000 + 1000):
                    raise ValueError(f"unexpected swissALTI3D tile {ek}-{nk}")
                r, c = (n1 - nk) * 500, (ek - e0) * 500
                mosaic[r:r + 500, c:c + 500] = src.read(1)
    out = np.full((rows, columns), np.nan, np.float32)
    reproject(mosaic, out, src_transform=Affine(2, 0, e0 * 1000, 0, -2, (n1 + 1) * 1000), src_crs="EPSG:2056",
              dst_transform=destination(east, north, columns, rows), dst_crs="EPSG:2056",
              resampling=Resampling.average, src_nodata=np.nan, dst_nodata=np.nan)
    return out


def sample(data, east, north, point):
    """Same B-C triangular interpolation as the TypeScript mesh."""
    u, v = (point[0] - east) / SPACING, (north - point[1]) / SPACING
    rows, cols = data.shape
    if not (0 <= u <= cols - 1 and 0 <= v <= rows - 1):
        raise ValueError(f"point outside the terrain: {point}")
    i, j = min(cols - 2, int(u)), min(rows - 2, int(v))
    u, v = u - i, v - j
    a, b = map(float, data[j, i:i + 2])
    c, d = map(float, data[j + 1, i:i + 2])
    return a + u * (b - a) + v * (c - a) if u + v <= 1 else d + (1 - u) * (c - d) + (1 - v) * (b - d)


def dense(points, step=1.0):
    out = [points[0]]
    for a, b in zip(points, points[1:]):
        n = max(1, math.ceil(np.linalg.norm(b - a) / step))
        out.extend(a + (b - a) * k / n for k in range(1, n + 1))
    return np.array(out)


def crossing(points, height, target, first=True):
    hits = []
    for i, (a, b) in enumerate(zip(points, points[1:])):
        ha, hb = height(a), height(b)
        if ha >= target >= hb and ha > hb:
            for _ in range(30):
                mid = (a + b) / 2
                a, b = (mid, b) if height(mid) > target else (a, mid)
            hits.append((i, (a + b) / 2))
    if not hits:
        raise ValueError(f"the piste does not cross {target:.1f} m")
    return hits[0 if first else -1]


def align(points, height, start_elevation, finish_elevation):
    p = dense(points)
    i, start = crossing(p, height, start_elevation)
    j, finish = crossing(p, height, finish_elevation, False)
    if j <= i:
        raise ValueError("start and finish in the wrong order")
    line = np.concatenate(([start], p[i + 1:j + 1], [finish]))
    vector = finish - start
    length = float(np.linalg.norm(vector))
    de, dn = vector / length
    delta = line - start
    # x grows to the racer's left: the game's axes are right-handed, y up.
    z, x = delta @ np.array([de, dn]), delta @ np.array([-dn, de])
    axis = [[0.0, 0.0]]
    for station, lateral in zip(z[1:-1], x[1:-1]):
        if station < axis[-1][0] - 15 or station > length + 15:
            raise ValueError("the piste folds back in the start-finish frame")
        if station > axis[-1][0] + 2 and station < length - 2:
            axis.append([float(station), float(lateral)])
    axis.append([length, 0.0])
    path = float(sum(np.linalg.norm(b - a) for a, b in zip(line, line[1:])))
    return start, finish, [float(de), float(dn)], axis, line, path


def worldcover(lon, lat, sums):
    classes = np.zeros(lon.shape, np.uint8)
    with rasterio.Env(GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR", CPL_VSIL_CURL_ALLOWED_EXTENSIONS=".tif"):
        for lat0 in range(int(lat.min() // 3 * 3), int(lat.max() // 3 * 3) + 1, 3):
            for lon0 in range(int(lon.min() // 3 * 3), int(lon.max() // 3 * 3) + 1, 3):
                sel = (lon >= lon0) & (lon < lon0 + 3) & (lat >= lat0) & (lat < lat0 + 3)
                if not sel.any():
                    continue
                url = WORLDCOVER.format(tile=f"N{lat0:02d}E{lon0:03d}")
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


def bilinear(grid, east0, north0, spacing, e, n):
    u = np.clip((e - east0) / spacing, 0, grid.shape[1] - 1.000001)
    v = np.clip((north0 - n) / spacing, 0, grid.shape[0] - 1.000001)
    i, j = u.astype(int), v.astype(int)
    u, v = u - i, v - j
    return (grid[j, i] * (1 - u) * (1 - v) + grid[j, i + 1] * u * (1 - v) +
            grid[j + 1, i] * (1 - u) * v + grid[j + 1, i + 1] * u * v)


def context(site, crs, meta, local, centre, cache, sums):
    """Regional relief (50 m) sharing the local nodes, plus land cover."""
    to_ll = Transformer.from_crs(crs, "EPSG:4326", always_xy=True)
    n = REGION_NODES
    i0 = n // 2 - int(round((centre[0] - meta["east"]) / REGION_SPACING))
    j0 = n // 2 - int(round((meta["north"] - centre[1]) / REGION_SPACING))
    east = meta["east"] + REGION_SPACING * (np.arange(n) - i0)
    north = meta["north"] - REGION_SPACING * (np.arange(n) - j0)
    ee, nn = np.meshgrid(east, north)
    lon, lat = (np.asarray(v).reshape(n, n) for v in to_ll.transform(ee.ravel(), nn.ravel()))
    zoom, tiles = 12, 2 ** 12
    fx = (lon + 180) / 360 * tiles
    fy = (1 - np.arcsinh(np.tan(np.radians(lat))) / math.pi) / 2 * tiles
    x0, x1, y0, y1 = int(fx.min()), int(fx.max()), int(fy.min()), int(fy.max())
    mosaic = np.zeros(((y1 - y0 + 1) * 256, (x1 - x0 + 1) * 256))
    for ty in range(y0, y1 + 1):
        for tx in range(x0, x1 + 1):
            rgb = np.asarray(Image.open(io.BytesIO(fetch(TERRARIUM.format(z=zoom, x=tx, y=ty), cache, sums)))
                             .convert("RGB")).astype(float)
            mosaic[(ty - y0) * 256:(ty - y0 + 1) * 256, (tx - x0) * 256:(tx - x0 + 1) * 256] = \
                rgb[..., 0] * 256 + rgb[..., 1] + rgb[..., 2] / 256 - 32768
    px, py = (fx - x0) * 256 - .5, (fy - y0) * 256 - .5
    i = np.clip(px.astype(int), 0, mosaic.shape[1] - 2)
    j = np.clip(py.astype(int), 0, mosaic.shape[0] - 2)
    u, v = px - i, py - j
    h = (mosaic[j, i] * (1 - u) * (1 - v) + mosaic[j, i + 1] * u * (1 - v) +
         mosaic[j + 1, i] * (1 - u) * v + mosaic[j + 1, i + 1] * u * v)
    # Local nodes inside the rendered 5 m rectangle; blend the ring outside.
    cols, rows = (meta["columns"] - 1) // STRIDE * STRIDE, (meta["rows"] - 1) // STRIDE * STRIDE
    e0, n0 = meta["east"], meta["north"]
    e1, n1 = e0 + SPACING * cols, n0 - SPACING * rows
    inside = (ee >= e0 - 1e-6) & (ee <= e1 + 1e-6) & (nn <= n0 + 1e-6) & (nn >= n1 - 1e-6)
    out = h.copy()
    out[inside] = local[np.rint((n0 - nn[inside]) / SPACING).astype(int),
                        np.rint((ee[inside] - e0) / SPACING).astype(int)]
    ce, cn = np.clip(ee, e0, e1), np.clip(nn, n1, n0)
    distance = np.hypot(ee - ce, nn - cn)
    band = (~inside) & (distance < BLEND)
    residual = (bilinear(local, e0, n0, SPACING, ce[band], cn[band]) -
                bilinear(h, east[0], north[0], REGION_SPACING, ce[band], cn[band]))
    t = 1 - distance[band] / BLEND
    out[band] += residual * t * t * (3 - 2 * t)
    ii = int(np.flatnonzero(np.abs(east - e0) < 1e-6)[0])
    jj = int(np.flatnonzero(np.abs(north - n0) < 1e-6)[0])
    inner = [ii, jj, ii + cols // STRIDE, jj + rows // STRIDE]
    if out.min() < 0 or out.max() > 6500:
        raise ValueError("regional relief outside the u16 decimetre range")
    sub = 6
    se = east[0] - REGION_SPACING / 2 + REGION_SPACING / sub * (np.arange(n * sub) + .5)
    sn = north[0] + REGION_SPACING / 2 - REGION_SPACING / sub * (np.arange(n * sub) + .5)
    see, snn = np.meshgrid(se, sn)
    slon, slat = (np.asarray(v).reshape(see.shape) for v in to_ll.transform(see.ravel(), snn.ravel()))
    cover = worldcover(slon, slat, sums).reshape(n, sub, n, sub)
    tree = (cover == 10).mean((1, 3))
    rock = ((cover == 60) | (cover == 70) | (cover == 100)).mean((1, 3))
    lc, lr = (meta["columns"] + 1) // LOCAL_STEP, (meta["rows"] + 1) // LOCAL_STEP
    lee, lnn = np.meshgrid(e0 + SPACING * LOCAL_STEP * np.arange(lc), n0 - SPACING * LOCAL_STEP * np.arange(lr))
    llon, llat = (np.asarray(v).reshape(lee.shape) for v in to_ll.transform(lee.ravel(), lnn.ravel()))
    cover_local = worldcover(llon, llat, sums)
    blob = (np.round(out * 10).astype("<u2").tobytes() + np.round(tree * 255).astype(np.uint8).tobytes() +
            np.round(rock * 255).astype(np.uint8).tobytes())
    (PUBLIC / f"{site}-context.bin").write_bytes(blob)
    (PUBLIC / f"{site}-landcover.u8").write_bytes(cover_local.astype(np.uint8).tobytes())
    ctx = {
        "version": 1, "site": site, "crs": crs, "spacing": REGION_SPACING, "columns": n, "rows": n,
        "east": float(east[0]), "north": float(north[0]),
        "layers": ["height:u16:0.1m", "tree:u8:fraction", "rock:u8:fraction"],
        "blendM": BLEND, "lidarInner": inner,
        "landcover": {"file": f"{site}-landcover.u8", "spacing": SPACING * LOCAL_STEP, "columns": lc, "rows": lr,
                      "east": e0, "north": n0,
                      "classes": {"10": "tree cover", "20": "shrubland", "30": "grassland", "40": "cropland",
                                  "50": "built-up", "60": "bare / sparse vegetation", "70": "snow and ice",
                                  "80": "permanent water", "90": "herbaceous wetland", "100": "moss and lichen"}},
        "attribution": ("Relief: Mapzen/AWS Terrain Tiles (EU-DEM, SRTM, DGM Österreich; produced using "
                        "Copernicus data and information funded by the European Union). Land cover: ESA "
                        "WorldCover 10 m 2021 v200, © ESA WorldCover project / Contains modified Copernicus "
                        "Sentinel data (2021) processed by ESA WorldCover consortium, CC BY 4.0."),
    }
    (PUBLIC / f"{site}-context.json").write_text(json.dumps(ctx, indent=1, ensure_ascii=False) + "\n")
    return {"relief": [float(out.min()), float(out.max())], "lidarInner": inner,
            "treeShareLocal": float((cover_local == 10).mean())}


def export(site, cache):
    spec = SITES[site]
    sums = {}
    points = route(site, spec)
    east, north, columns, rows = grid_for(points, MARGIN)
    if columns > 1200 or rows > 1200:
        raise ValueError(f"{site}: grid {columns}x{rows} too large")
    data = (terrarium_dem(spec["crs"], east, north, columns, rows, cache, sums) if spec["dem"] == "terrarium"
            else swissalti3d_dem(east, north, columns, rows, cache, sums))
    if not np.isfinite(data).all() or data.min() < 300 or data.max() > 4500:
        raise ValueError(f"{site}: missing or implausible elevations")
    height = lambda p: sample(data, east, north, p)
    top, bottom = height(points[0]), height(points[-1])
    if "start_elevation" in spec:
        start_elevation, finish_elevation = spec["start_elevation"], spec["finish_elevation"]
    elif spec.get("start") == "top":
        start_elevation = math.floor(top * 10 - 1) / 10
        finish_elevation = start_elevation - spec["drop"]
    else:
        finish_elevation = math.ceil(bottom * 10 + 1) / 10
        start_elevation = finish_elevation + spec["drop"]
    start, finish, direction, axis, line, path = align(points, height, start_elevation, finish_elevation)
    de, dn = direction
    pad = np.vstack([line, start - 150 * np.array(direction), finish + 200 * np.array(direction)])
    lo, hi = pad.min(0) - 300, pad.max(0) + 300
    c0, c1 = max(0, math.floor((lo[0] - east) / SPACING)), min(columns, math.ceil((hi[0] - east) / SPACING) + 1)
    r0, r1 = max(0, math.floor((north - hi[1]) / SPACING)), min(rows, math.ceil((north - lo[1]) / SPACING) + 1)
    zs, xs = np.array(axis).T
    for z in np.arange(-90, axis[-1][0] + 131, 5):
        x0 = float(np.interp(z, zs, xs, left=0, right=0))
        for x in (x0 - 70, x0 + 70):
            sample(data, east, north, start + np.array([z * de - x * dn, x * de + z * dn]))
    meta = dict(version=1, site=site, crs=spec["crs"], spacing=5, columns=columns, rows=rows,
                east=east, north=north, start=start.tolist(), direction=direction,
                nativeWindow=[c0, r0, c1 - 1, r1 - 1],
                startElevation=start_elevation, finishElevation=finish_elevation, axis=axis,
                name=spec["name"], piste=spec["piste"],
                attribution=f"{spec['dem_credit']}; piste axis © OpenStreetMap contributors (ODbL)",
                axisSource=("OSM ways " + ", ".join(f["properties"]["sources"][0]["record_id"] for f in
                            json.loads((ROOT / 'data/terrain' / site / 'osm-runs.geojson').read_text())["features"]
                            [:spec.get("ways", 99)]) + " via Overture Maps 2026-11-18.0; endpoint elevation crossings"),
                horizontalPisteProxyLength=path, finishProjectedDistance=axis[-1][0])
    PUBLIC.mkdir(parents=True, exist_ok=True)
    (PUBLIC / f"{site}.f32").write_bytes(np.asarray(data, "<f4").tobytes(order="C"))
    (PUBLIC / f"{site}.json").write_text(json.dumps(meta, ensure_ascii=False))
    centre = (start + finish) / 2
    ctx = context(site, spec["crs"], meta, data.astype(float), centre, cache, sums)
    out = ROOT / "data/terrain" / site
    out.mkdir(parents=True, exist_ok=True)
    (out / "SHA256SUMS").write_text("".join(f"{v}  {k}\n" for k, v in sorted(sums.items())))
    outputs = {p.name: sha(p.read_bytes()) for p in (PUBLIC / f"{site}.f32", PUBLIC / f"{site}.json",
               PUBLIC / f"{site}-context.bin", PUBLIC / f"{site}-context.json", PUBLIC / f"{site}-landcover.u8")}
    (out / "OUTPUTS.SHA256").write_text("".join(f"{v}  public/terrain/{k}\n" for k, v in sorted(outputs.items())))
    print(json.dumps({"site": site, "grid": [columns, rows], "window": [c1 - c0, r1 - r0],
                      "start": start_elevation, "finish": finish_elevation, "drop": start_elevation - finish_elevation,
                      "osmTop": top, "osmBottom": bottom, "chord": axis[-1][0], "path": path,
                      "headingDeg": math.degrees(math.atan2(de, dn)), **ctx}))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("sites", nargs="*", default=list(SITES))
    parser.add_argument("--cache", type=Path, default=ROOT / ".cache/terrain")
    opts = parser.parse_args()
    opts.cache.mkdir(parents=True, exist_ok=True)
    for site in opts.sites:
        export(site, opts.cache)


if __name__ == "__main__":
    main()
