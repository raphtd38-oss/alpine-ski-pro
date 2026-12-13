#!/usr/bin/env python3
"""Fetch the OpenStreetMap race pistes of Planai, Adelboden and Wengen.

OpenStreetMap is read through its Overture Maps republication on AWS (theme
base, type land_use, subtype winter_sports): the same OSM ways with their
tags and record ids (w<way id>@<version>), ODbL 1.0. The selected features are
pinned in data/terrain/<site>/osm-runs.geojson; export-site.py reads those.

Requires pyarrow (pip install pyarrow shapely).
"""
import json
from pathlib import Path

import pyarrow.compute as pc
import pyarrow.dataset as ds
import pyarrow.fs as fs
from shapely import wkb

ROOT = Path(__file__).resolve().parents[2]
RELEASE = "overturemaps-us-west-2/release/2026-11-18.0/theme=base/type=land_use"
# Overture ids of the OSM ways of each race piste, in descent order.
SITES = {
    "planai": {"bbox": (13.66, 47.36, 13.72, 47.40),
               "ids": ("0bcbf8ef", "70b1aef1", "2495ff71")},          # WM Herrenstrecke (1)
    "adelboden": {"bbox": (7.52, 46.47, 7.58, 46.51),
                  "ids": ("a8e00d0b", "1de1559d")},                    # Weltcup (80)
    "wengen": {"bbox": (7.89, 46.56, 7.99, 46.62),
               "ids": ("7b6d841e", "35690335", "92a1d082", "7453a22a",
                       "a536e454", "6b562d1f", "1283eccd")},           # Lauberhorn Weltcup-Abfahrt (45)
}


def main():
    dataset = ds.dataset(RELEASE, filesystem=fs.S3FileSystem(anonymous=True, region="us-west-2"),
                         format="parquet")
    for site, spec in SITES.items():
        x0, y0, x1, y1 = spec["bbox"]
        bbox = ((pc.field("bbox", "xmin") < x1) & (pc.field("bbox", "xmax") > x0) &
                (pc.field("bbox", "ymin") < y1) & (pc.field("bbox", "ymax") > y0))
        rows = dataset.to_table(filter=bbox & (pc.field("subtype") == "winter_sports"),
                                columns=["id", "class", "names", "geometry", "sources", "source_tags"]).to_pylist()
        features = []
        for prefix in spec["ids"]:
            row = next(r for r in rows if r["id"].startswith(prefix))
            geometry = wkb.loads(row["geometry"])
            features.append({"type": "Feature", "properties": {
                "overture_id": row["id"], "name": (row.get("names") or {}).get("primary"),
                "tags": dict(row["source_tags"] or {}), "sources": row["sources"]},
                "geometry": {"type": "LineString", "coordinates": [list(c) for c in geometry.coords]}})
        out = ROOT / "data/terrain" / site / "osm-runs.geojson"
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_text(json.dumps({"type": "FeatureCollection", "features": features},
                                  ensure_ascii=False, default=str))
        print(site, len(features), "ways")


if __name__ == "__main__":
    main()
