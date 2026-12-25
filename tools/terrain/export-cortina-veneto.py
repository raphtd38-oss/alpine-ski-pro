#!/usr/bin/env python3
"""Export native Veneto cells and an estimated OSM race-axis frame, without resampling.

Requires numpy, rasterio, pyproj. OSM is a public ski-piste centreline, not a
survey of the Olympic gates. Fail rather than fabricate missing terrain.
"""
import argparse
import json
from pathlib import Path
import math
from urllib.request import urlopen, Request
import xml.etree.ElementTree as ET

import numpy as np
import rasterio
from pyproj import Transformer

WAYS = (99343082, 243086802)
PINNED_OSM = Path(__file__).resolve().parents[2] / "data/terrain/cortina-veneto/osm"


def osm_way(way, directory=None):
    if directory:
        raw = (directory / f"{way}.xml").read_bytes()
    else:
        request = Request(f"https://api.openstreetmap.org/api/0.6/way/{way}/full",
                          headers={"User-Agent": "AlpineSkiPro terrain experiment/1.0"})
        with urlopen(request, timeout=60) as response:
            raw = response.read()
    root = ET.fromstring(raw)
    nodes = {n.attrib["id"]: (float(n.attrib["lon"]), float(n.attrib["lat"]))
             for n in root.findall("node")}
    refs = root.find(f"way[@id='{way}']")
    if refs is None:
        raise ValueError(f"missing OSM way {way}")
    transform = Transformer.from_crs("EPSG:4326", "EPSG:7795", always_xy=True)
    return np.array([transform.transform(*nodes[n.attrib["ref"]]) for n in refs.findall("nd")])


def sample(data, east, north, point):
    """Same B-C triangular interpolation as the TypeScript mesh."""
    u, v = (point[0] - east) / 5, (north - point[1]) / 5
    rows, cols = data.shape
    if not (0 <= u <= cols-1 and 0 <= v <= rows-1):
        raise ValueError(f"axis outside LiDAR: {point}")
    i, j = min(cols-2, int(u)), min(rows-2, int(v))
    u, v = u-i, v-j
    a, b = map(float, data[j, i:i+2])
    c, d = map(float, data[j+1, i:i+2])
    return a+u*(b-a)+v*(c-a) if u+v <= 1 else d+(1-u)*(c-d)+(1-v)*(b-d)


def join_ways(a, b, height):
    options = [(np.linalg.norm(x[-1]-y[0]), x, y)
               for x in (a, a[::-1]) for y in (b, b[::-1])]
    distance, a, b = min(options, key=lambda x: x[0])
    if distance > 80:
        raise ValueError(f"OSM way join too far: {distance:.1f} m")
    route = np.concatenate((a, b))
    if height(route[0]) < height(route[-1]):
        route = route[::-1]
    return route


def dense(route, step=1):
    points = [route[0]]
    for a, b in zip(route, route[1:]):
        length = np.linalg.norm(b-a)
        if length < 1e-6:
            continue
        n = math.ceil(length/step)
        points.extend(a+(b-a)*i/n for i in range(1,n+1))
    return np.array(points)


def crossing(points, height, target, first=True):
    matches = []
    for i, (a, b) in enumerate(zip(points, points[1:])):
        ha, hb = height(a), height(b)
        if ha >= target >= hb and ha > hb:
            # Bisect against the actual triangle surface, not a smoothed profile.
            for _ in range(25):
                mid = (a+b)/2
                if height(mid) > target:
                    a = mid
                else:
                    b = mid
            matches.append((i, (a+b)/2))
    if not matches:
        raise ValueError(f"OSM axis does not cross {target} m")
    return matches[0 if first else -1]


def align(route, height):
    p = dense(route)
    # The mapped piste ends just above the timing area in the reference notes.
    # Extend the last observed direction only when the 1560 m crossing is absent.
    try:
        crossing(p, height, 1560, False)
    except ValueError:
        delta = p[-1]-p[max(0,len(p)-21)]
        length = np.linalg.norm(delta)
        if length < 1:
            raise ValueError("cannot estimate finish approach direction")
        p = np.concatenate((p, dense(np.array([p[-1], p[-1]+100*delta/length]))[1:]))
    i, start = crossing(p, height, 2195)
    j, finish = crossing(p, height, 1560, False)
    if j <= i:
        raise ValueError("start and finish order incorrect")
    line = np.concatenate(([start], p[i+1:j+1], [finish]))
    vector = finish-start
    length = float(np.linalg.norm(vector))
    if not 1000 < length < 2105:
        raise ValueError(f"implausible horizontal finish distance {length:.1f}")
    de, dn = vector/length
    delta = line-start
    z = delta @ np.array([de,dn])
    # x grows to the racer's left: the game's axes are right-handed, y up.
    x = delta @ np.array([-dn,de])
    # Small digitising reversals are not valid station knots. Fail for a
    # materially folded route rather than silently move it onto another slope.
    axis = [[0.,0.]]
    for station, lateral in zip(z[1:-1],x[1:-1]):
        if station < axis[-1][0]-15 or station > length+15:
            raise ValueError("OSM axis folds in longitudinal frame; manual alignment required")
        if station > axis[-1][0]+2 and station < length-2:
            axis.append([float(station),float(lateral)])
    axis.append([length,0.])
    path_length = float(sum(np.linalg.norm(b-a) for a,b in zip(line,line[1:])))
    return start, finish, [float(de),float(dn)], axis, line, path_length


def export(source, output, osm_dir=PINNED_OSM, route_file=None):
    with rasterio.open(source) as src:
        if (src.crs.to_epsg() != 7795 or src.width != 1200 or src.height != 800 or
            tuple(src.transform)[:6] != (5.,0.,3004000.,0.,-5.,5158000.)):
            raise ValueError("unexpected native Veneto mosaic")
        all_data = src.read(1, masked=True)
        if np.any(np.ma.getmaskarray(all_data)) or not np.isfinite(all_data).all():
            raise ValueError("missing LiDAR elevations")
        all_data = np.asarray(all_data)
        east, north = src.transform * (.5,.5)
        height = lambda p: sample(all_data,east,north,p)
        if route_file:
            route = np.asarray(json.loads(route_file.read_text())["coordinates"],dtype=float)
            if route.ndim != 2 or route.shape[1] != 2:
                raise ValueError("route must be an EPSG:7795 LineString")
        else:
            route = join_ways(*(osm_way(w,osm_dir) for w in WAYS),height)
        start,finish,direction,axis,line,path_length = align(route,height)
        # Native rectangular crop; no raster resampling. Include the braking zone.
        de,dn = direction
        pad = np.vstack([line, start-150*np.array(direction), finish+200*np.array(direction)])
        min_e,min_n = pad.min(axis=0)-300
        max_e,max_n = pad.max(axis=0)+300
        c0=max(0,math.floor((min_e-east)/5)); c1=min(src.width,math.ceil((max_e-east)/5)+1)
        r0=max(0,math.floor((north-max_n)/5)); r1=min(src.height,math.ceil((north-min_n)/5)+1)
        # Keep the entire six-tile mosaic for the distant Dolomite skyline.
        # The inclusive near window retains every 5 m triangle for racing.
        data = np.asarray(all_data,dtype="<f4")
        e,n = east,north
        meta = dict(version=1,crs="EPSG:7795",spacing=5,columns=data.shape[1],rows=data.shape[0],
                    east=e,north=n,start=start.tolist(),direction=direction,
                    nativeWindow=[c0,r0,c1-1,r1-1],
                    startElevation=2195,finishElevation=1560,axis=axis,
                    attribution="Regione del Veneto – L.R. n. 28/76 – Formazione della Carta Tecnica Regionale; axis © OpenStreetMap contributors",
                    axisSource="manual EPSG:7795 LineString" if route_file else "OSM ways 99343082, 243086802; endpoint elevation crossings estimated",
                    horizontalPisteProxyLength=path_length, finishProjectedDistance=axis[-1][0])
        # Ensure the playable lane and runout are actually covered before writing.
        zs,xs=np.array(axis).T
        for z in np.arange(-90,axis[-1][0]+131,5):
            x0=float(np.interp(z,zs,xs,left=0,right=0))
            for x in (x0-70,x0+70):
                sample(data,e,n,start+np.array([z*de-x*dn,x*de+z*dn]))
        output.mkdir(parents=True,exist_ok=True)
        (output/"cortina-veneto.f32").write_bytes(data.tobytes(order="C"))
        (output/"cortina-veneto.json").write_text(json.dumps(meta,ensure_ascii=False),encoding="utf-8")
        print(f"Full native {data.shape[1]}×{data.shape[0]} grid; race window {c1-c0}×{r1-r0}; projected finish {axis[-1][0]:.1f} m; proxy horizontal length {path_length:.1f} m")
        print("All course/finish positions estimated from public piste axis; not surveyed Olympic gate coordinates.")


if __name__ == "__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("mosaic",type=Path)
    parser.add_argument("--output",type=Path,default=Path("public/terrain"))
    axis_source = parser.add_mutually_exclusive_group()
    axis_source.add_argument("--osm-dir",type=Path,default=PINNED_OSM,help="offline OSM files named <way>.xml (default: tracked geometry)")
    axis_source.add_argument("--live-osm",dest="osm_dir",action="store_const",const=None,help="request the current ways from OSM instead")
    parser.add_argument("--route",type=Path,help="optional reviewed EPSG:7795 LineString JSON")
    args=parser.parse_args()
    export(args.mosaic,args.output,args.osm_dir,args.route)
