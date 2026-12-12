#!/usr/bin/env python3
"""Stage measured Cortina bare-earth elevations for offline course alignment."""
import argparse
import hashlib
import json
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory
from zipfile import ZipFile

# Regione del Veneto's public DTM LIDAR 5M download. The original ZIP
# digests are pinned in SHA256SUMS alongside the source and generated data.
ROOT = Path(__file__).resolve().parents[2]
DATA = ROOT / "data/terrain/cortina-veneto"
TILES = (
    (144, "12_2K_0164"), (145, "12_2K_0165"), (146, "12_2K_0166"),
    (174, "12_2K_0195"), (175, "12_2K_0196"), (176, "12_2K_0197"),
)
ENDPOINT = "https://idt2.regione.veneto.it/idt/download/layerDownload/downloadDtmLidar5"
EXPECTED_TRANSFORM = [3004000.0, 5.0, 0.0, 5158000.0, 0.0, -5.0]


def run(*args, **kwargs):
    return subprocess.run(args, check=True, **kwargs)


def verified_archive(directory, tile_id, checksum, fetch):
    archive = directory / f"lidar-{tile_id}.zip"
    if archive.is_file() and hashlib.sha256(archive.read_bytes()).hexdigest() == checksum:
        return archive
    if not fetch:
        raise ValueError(f"{archive}: missing or incorrect SHA-256; use --fetch to repair")

    directory.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(prefix=f".lidar-{tile_id}-", dir=directory) as tmp:
        download = Path(tmp) / archive.name
        # curl counts retries after the first transfer: at most five attempts.
        run("curl", "--fail", "--silent", "--show-error", "--location",
            "--connect-timeout", "300", "--max-time", "300", "--retry", "4", "--retry-all-errors",
            "--output", str(download), f"{ENDPOINT}?dataDtmLidarId={tile_id}")
        if hashlib.sha256(download.read_bytes()).hexdigest() != checksum:
            raise ValueError(f"LiDAR tile {tile_id}: downloaded ZIP differs from the pinned SHA-256")
        download.replace(archive)
    return archive


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path, help="new GeoTIFF; cannot overwrite an existing file")
    parser.add_argument("--archives", type=Path, default=DATA / "tiles",
                        help="directory of lidar-<id>.zip files (default: tracked regional archives)")
    parser.add_argument("--fetch", action="store_true",
                        help="repair missing or damaged archives from the regional server")
    opts = parser.parse_args()
    output = opts.output.resolve()
    if output.exists():
        parser.error(f"{output} already exists")
    output.parent.mkdir(parents=True, exist_ok=True)
    checksums = {}
    for line in (DATA / "SHA256SUMS").read_text(encoding="ascii").splitlines():
        checksum, name = line.split()
        checksums[name] = checksum

    with TemporaryDirectory(prefix="cortina-veneto-", dir=output.parent) as tmp:
        work = Path(tmp)
        inputs = []
        for tile_id, tile in TILES:
            archive_path = (DATA / "tiles" / f"lidar-{tile_id}.zip").relative_to(ROOT).as_posix()
            archive = verified_archive(opts.archives, tile_id, checksums[archive_path], opts.fetch)
            name = f"{tile}.asc"
            with ZipFile(archive) as source:
                (work / name).write_bytes(source.read(name))
            inputs.append(str(work / name))

        # Fuso 12, RDN2008. The ASCII files do not declare a CRS. The Veneto
        # producer specifies the frame; no coordinate or vertical resampling.
        vrt = str(work / "cortina.vrt")
        raster = work / "cortina.tif"
        run("gdalbuildvrt", "-q", "-a_srs", "EPSG:7795", vrt, *inputs)
        run("gdal_translate", "-q", "-co", "COMPRESS=DEFLATE", "-co", "PREDICTOR=3", vrt, str(raster))
        info = json.loads(run("gdalinfo", "-json", "-stats", str(raster),
                              capture_output=True, text=True).stdout)
        valid = info["bands"][0]["metadata"][""]["STATISTICS_VALID_PERCENT"]
        if info["size"] != [1200, 800] or info["geoTransform"] != EXPECTED_TRANSFORM or float(valid) != 100:
            raise ValueError("unexpected grid extent, spacing or missing cells")
        # Retain the producer's attribution in the GeoTIFF.
        run("gdal_edit.py", "-mo", "SOURCE=Regione del Veneto - L.R. n. 28/76 - Formazione della Carta Tecnica Regionale",
            "-mo", "DESCRIPTION=DTM LiDAR 5m, six native unresampled Cortina tiles", str(raster))
        raster.rename(output)
        print(f"{output}: 1200 × 800 elevations, 5 m grid, EPSG:7795")


if __name__ == "__main__":
    main()
