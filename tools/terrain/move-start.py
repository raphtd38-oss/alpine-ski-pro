#!/usr/bin/env python3
"""Move the start or the finish of an exported site along its measured piste.

Rewrites public/terrain/<site>.json (frame and axis) from the pinned OSM way
and the elevation grid already in the repository: nothing is downloaded and
the grid is untouched. Same method as export-site.py, whose SITES entry gives
the elevations. Requires numpy and pyproj.

  python3 tools/terrain/move-start.py wengen
"""
import argparse
import ast
import hashlib
import json
import math
from pathlib import Path

import numpy as np
from pyproj import Transformer

ROOT = Path(__file__).resolve().parents[2]
SOURCE = (ROOT / "tools/terrain/export-site.py").read_text()


def exporter():
    """The exporter's own frame code, without its raster dependencies."""
    wanted = {"SITES", "sample", "dense", "crossing", "align", "SPACING"}
    body = [node for node in ast.parse(SOURCE).body
            if (isinstance(node, ast.FunctionDef) and node.name in wanted)
            or (isinstance(node, ast.Assign) and getattr(node.targets[0], "id", "") in wanted)]
    space = {"np": np, "math": math}
    exec(compile(ast.Module(body, []), "export-site.py", "exec"), space)
    return space


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("site")
    parser.add_argument("--start", type=float, help="start elevation (default: SITES)")
    parser.add_argument("--out", type=Path, default=ROOT / "public/terrain")
    opts = parser.parse_args()
    tool, terrain = exporter(), ROOT / "public/terrain"
    spec = tool["SITES"][opts.site]
    meta = json.loads((terrain / f"{opts.site}.json").read_text())
    data = np.fromfile(terrain / f"{opts.site}.f32", "<f4").reshape(meta["rows"], meta["columns"]).astype(float)
    ways = json.loads((ROOT / "data/terrain" / opts.site / "osm-runs.geojson").read_text())["features"][:spec.get("ways", 99)]
    project = Transformer.from_crs("EPSG:4326", meta["crs"], always_xy=True).transform
    points = []
    for way in ways:
        for lon, lat in way["geometry"]["coordinates"]:
            point = np.array(project(lon, lat))
            if not points or np.linalg.norm(point - points[-1]) > 1e-6:
                points.append(point)
    height = lambda p: tool["sample"](data, meta["east"], meta["north"], p)
    start_elevation = opts.start or spec["start_elevation"]
    start, finish, direction, axis, _, path = tool["align"](points, height, start_elevation, spec["finish_elevation"])
    meta.update(start=start.tolist(), direction=direction, startElevation=start_elevation, axis=axis,
                horizontalPisteProxyLength=path, finishProjectedDistance=axis[-1][0])
    target = opts.out / f"{opts.site}.json"
    target.write_text(json.dumps(meta, ensure_ascii=False))
    if opts.out == terrain:
        sums = ROOT / "data/terrain" / opts.site / "OUTPUTS.SHA256"
        name = f"public/terrain/{opts.site}.json"
        lines = [f"{hashlib.sha256(target.read_bytes()).hexdigest()}  {name}" if line.endswith(name) else line
                 for line in sums.read_text().splitlines()]
        sums.write_text("\n".join(lines) + "\n")
    print(f"start {start_elevation:.1f} m, chord {axis[-1][0]:.0f} m, path {path:.0f} m, {len(axis)} axis points")


if __name__ == "__main__":
    main()
