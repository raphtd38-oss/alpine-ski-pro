#!/usr/bin/env python3
"""Rebuild Cortina from the tracked source data and verify the shipped relief."""
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory

import numpy as np
import rasterio

TOOLS = Path(__file__).resolve().parent
ROOT = TOOLS.parents[1]
DATA = ROOT / "data/terrain/cortina-veneto"
PUBLIC = ROOT / "public/terrain"


def verify_hashes():
    files = [
        *(DATA / "tiles").glob("*.zip"),
        *(DATA / "osm").glob("*.xml"),
        DATA / "cortina-veneto.tif",
        PUBLIC / "cortina-veneto.f32",
        PUBLIC / "cortina-veneto.json",
    ]
    remaining = {path.relative_to(ROOT).as_posix() for path in files}
    for line in (DATA / "SHA256SUMS").read_text(encoding="ascii").splitlines():
        checksum, name = line.split("  ", 1)
        if name not in remaining:
            raise ValueError(f"{name}: missing file, unexpected path or duplicate checksum")
        if hashlib.sha256((ROOT / name).read_bytes()).hexdigest() != checksum:
            raise ValueError(f"{name}: SHA-256 mismatch")
        remaining.remove(name)
    if remaining:
        raise ValueError(f"missing checksums for {', '.join(sorted(remaining))}")
    print(f"Verified SHA-256 of {len(files)} terrain files.", flush=True)


def verify_rasters(mosaic, exported_grid):
    shipped = (PUBLIC / "cortina-veneto.f32").read_bytes()
    if exported_grid.read_bytes() != shipped:
        raise ValueError("the exported elevations differ from the shipped Float32 grid")
    with rasterio.open(DATA / "cortina-veneto.tif") as stored, rasterio.open(mosaic) as rebuilt:
        if (stored.crs, stored.transform, stored.nodatavals) != (rebuilt.crs, rebuilt.transform, rebuilt.nodatavals):
            raise ValueError("GeoTIFF coordinate system, grid transform or nodata changed")
        for raster in (stored, rebuilt):
            if raster.shape != (800, 1200) or raster.dtypes != ("float32",) or not raster.read_masks(1).all():
                raise ValueError(f"{raster.name}: expected a complete native single-band Float32 grid")
            if raster.read(1).astype("<f4", copy=False).tobytes() != shipped:
                raise ValueError(f"{raster.name}: sample bytes differ from the shipped grid")


def verify_metadata(exported_metadata):
    saved = json.loads((PUBLIC / "cortina-veneto.json").read_text(encoding="utf-8"))
    rebuilt = json.loads(exported_metadata.read_text(encoding="utf-8"))
    # PROJ and NumPy versions can differ in the last digits of an OSM projection.
    # Tolerate a micrometre on projected distances. Elevations use exact bytes above.
    tolerances = {"start": 1e-6, "axis": 1e-6, "horizontalPisteProxyLength": 1e-6,
                  "finishProjectedDistance": 1e-6, "direction": 1e-12}
    for field, tolerance in tolerances.items():
        expected, actual = np.asarray(saved.pop(field)), np.asarray(rebuilt.pop(field))
        if actual.shape != expected.shape or not np.allclose(actual, expected, atol=tolerance, rtol=0):
            raise ValueError(f"rebuilt course metadata differs at {field}")
    if saved != rebuilt:
        raise ValueError("rebuilt native grid metadata or attribution differs")


def main():
    verify_hashes()
    with TemporaryDirectory(prefix="verify-cortina-") as directory:
        work = Path(directory)
        mosaic = work / "cortina.tif"
        offline = {**os.environ, "PROJ_NETWORK": "OFF"}
        subprocess.run([sys.executable, TOOLS / "prepare-cortina-veneto.py", mosaic,
                        "--archives", DATA / "tiles"], check=True, env=offline)
        subprocess.run([sys.executable, TOOLS / "export-cortina-veneto.py", mosaic,
                        "--osm-dir", DATA / "osm", "--output", work], check=True, env=offline)
        verify_rasters(mosaic, work / "cortina-veneto.f32")
        verify_metadata(work / "cortina-veneto.json")
    print("Verified 960,000 native elevations byte for byte and reproduced the Cortina course frame.")


if __name__ == "__main__":
    main()
