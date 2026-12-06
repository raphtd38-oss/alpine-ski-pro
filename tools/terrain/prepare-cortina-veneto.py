#!/usr/bin/env python3
"""Stage measured Cortina bare-earth elevations for offline course alignment."""
import argparse
import hashlib
import json
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory
from zipfile import ZipFile

# Regione del Veneto's public DTM LIDAR 5M download. Pin the verified inputs.
TILES = (
    (144, "12_2K_0164", "07669b9819126b0c87b772029370f0d66cb2d020bedde01a411758bbe4134ef5"),
    (145, "12_2K_0165", "0c62b096e6adac38d84305a604c584dc91086608ed468879266018969d2bac8c"),
    (146, "12_2K_0166", "dfd2975f2df80814cfd8c516ffe7426214eb8ae878196baa9cf6195757b6ae76"),
    (174, "12_2K_0195", "a923044b9b549f572caa8592b6c31a34ae8cde27d783056d7f1df1096b194351"),
    (175, "12_2K_0196", "5b091b4cb3b41ca4fc45b75bbd22fb92e5dacf6bd57295099fc19aea3c61aeb9"),
    (176, "12_2K_0197", "232f0c11c6bef5a9e9bf65c9eea2195d5ed72875347584d052511ce97df7509d"),
)
ENDPOINT = "https://idt2.regione.veneto.it/idt/download/layerDownload/downloadDtmLidar5"
EXPECTED_TRANSFORM = [3004000.0, 5.0, 0.0, 5158000.0, 0.0, -5.0]


def run(*args, **kwargs):
    return subprocess.run(args, check=True, **kwargs)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path, help="new GeoTIFF; cannot overwrite an existing file")
    parser.add_argument("--archives", type=Path, help="optional directory of lidar-<id>.zip files")
    opts = parser.parse_args()
    output = opts.output.resolve()
    if output.exists():
        parser.error(f"{output} already exists")
    output.parent.mkdir(parents=True, exist_ok=True)

    with TemporaryDirectory(prefix="cortina-veneto-", dir=output.parent) as tmp:
        work = Path(tmp)
        inputs = []
        for tile_id, tile, checksum in TILES:
            archive = (opts.archives or work) / f"lidar-{tile_id}.zip"
            if opts.archives is None:
                run("curl", "--fail", "--silent", "--show-error", "--location",
                    "--max-time", "60", "--retry", "1",
                    f"{ENDPOINT}?dataDtmLidarId={tile_id}", "--output", str(archive))
            if hashlib.sha256(archive.read_bytes()).hexdigest() != checksum:
                raise ValueError(f"{archive}: source archive differs from the verified input")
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
        if info["size"] != [1200, 800] or info["geoTransform"] != EXPECTED_TRANSFORM or valid != "100":
            raise ValueError("unexpected grid extent, spacing or missing cells")
        # Assign attribution without embedding a source file in the repository.
        run("gdal_edit.py", "-mo", "SOURCE=Regione del Veneto - L.R. n. 28/76 - Formazione della Carta Tecnica Regionale",
            "-mo", "DESCRIPTION=DTM LiDAR 5m, six native unresampled Cortina tiles", str(raster))
        raster.rename(output)
        print(f"{output}: 1200 × 800 elevations, 5 m grid, EPSG:7795")


if __name__ == "__main__":
    main()
