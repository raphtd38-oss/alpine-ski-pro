"""houses.py <site ...>: the houses and the roads around a piste, from the open map of Overture (OpenStreetMap and Microsoft, ODbL), up to 13 km from the painter of
prepare.py. Writes <WORK>/<site>/houses.npz (middle, long and short side, way, height) and roads.npy (share of each pixel of 10 m that is a cleared road)."""
import os, sys, time

import numpy as np
import pyarrow.dataset as ds
import shapely
from pyarrow import fs
from pyproj import Transformer
from rasterio.features import rasterize
from rasterio.transform import from_origin

from place import SITES, SPAN, WORK, Site

RELEASE = "overturemaps-us-west-2/release/2026-12-16.0/theme={}/type={}/"
REACH = 13000.0
PIXEL = 10.0
# Width of the cleared part of a road, metres. The others stay white.
ROADS = {"motorway": 18, "trunk": 10, "primary": 8, "secondary": 7, "tertiary": 6, "residential": 4, "unclassified": 3.5, "living_street": 4}


def ask(site, theme, kind, columns):
    c = site.course()
    middle = c[len(c) // 2]
    to = Transformer.from_crs(site.crs, 4326, always_xy=True)
    corners = [to.transform(middle[0] + a * REACH, middle[1] + b * REACH) for a in (-1, 0, 1) for b in (-1, 0, 1)]
    x, y = [p[0] for p in corners], [p[1] for p in corners]
    inside = (ds.field("bbox", "xmax") > min(x)) & (ds.field("bbox", "xmin") < max(x)) & (ds.field("bbox", "ymax") > min(y)) & (ds.field("bbox", "ymin") < max(y))
    proxy = os.environ.get("HTTPS_PROXY")
    bucket = fs.S3FileSystem(anonymous=True, region="us-west-2", **({"proxy_options": proxy} if proxy else {}), **({"tls_ca_file_path": os.environ["CURL_CA_BUNDLE"]} if "CURL_CA_BUNDLE" in os.environ else {}))
    table = ds.dataset(RELEASE.format(theme, kind), filesystem=bucket, format="parquet").to_table(columns=[*columns, "geometry"], filter=inside)
    back = Transformer.from_crs(4326, site.crs, always_xy=True)
    shapes = shapely.transform(shapely.from_wkb(table["geometry"].to_pylist()), lambda p: np.stack(back.transform(p[:, 0], p[:, 1]), 1))
    return table, shapes


def houses(site):
    table, shapes = ask(site, "buildings", "building", ["height"])
    known = np.array([h or 0 for h in table["height"].to_pylist()], float)
    out = []
    for shape, tall in zip(shapes, known):
        area = shape.area
        if area < 25:
            continue
        r = np.array(shapely.minimum_rotated_rectangle(shape).exterior.coords)[:4]
        a, b = r[1] - r[0], r[2] - r[1]
        if np.hypot(*a) < np.hypot(*b):
            a, b = b, a
        long, short = np.hypot(*a), np.hypot(*b)
        k = np.sqrt(min(1., area / max(1., long * short)))           # a shape with wings keeps its area
        if tall < 2.5:
            tall = 4.5 if area < 70 else 8.5 if area < 350 else 10.5
        out.append((*r.mean(0), long * k, short * k, np.arctan2(a[1], a[0]), min(tall, 40.)))
    return np.array(out)


def roads(site):
    table, shapes = ask(site, "transportation", "segment", ["class", "subtype"])
    n = round(SPAN / PIXEL)
    lines = [(shapely.buffer(s, ROADS[c] / 2), 255) for s, c, t in zip(shapes, table["class"].to_pylist(), table["subtype"].to_pylist()) if t == "road" and c in ROADS]
    fine = rasterize(lines, (4 * n, 4 * n), transform=from_origin(site.east, site.north, PIXEL / 4, PIXEL / 4), dtype=np.uint8)
    return fine.reshape(n, 4, n, 4).mean((1, 3)).astype(np.uint8), len(lines)


if __name__ == "__main__":
    for name in sys.argv[1:] or SITES:
        t0, site = time.time(), Site(name)
        h = houses(site)
        r, count = roads(site)
        np.savez(WORK / name / "houses.npz", houses=h)
        np.save(WORK / name / "roads.npy", r)
        print(name, len(h), "houses,", count, "stretches of road,", round(time.time() - t0), "s", flush=True)
