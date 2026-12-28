"""Companion for the ODbL export. Run roads.py in a writable copy of open-data.
The JSON files are directly readable. Only rebuilding the original road masks
and building footprints requires Python packages and the Overture release."""
import json
from pathlib import Path

import numpy as np

WORK = Path(__file__).resolve().parent
SITES = sorted(f.stem for f in WORK.glob("*.json"))
SPAN = 51200.0


class Site:
    def __init__(self, name):
        if name not in SITES:
            raise ValueError(name)
        self.name = name
        self.data = json.loads((WORK / (name + ".json")).read_text(encoding="utf-8"))
        self.crs = self.data["crs"]
        self.east, self.north = self.data["rasterOrigin"]
        (WORK / name).mkdir(exist_ok=True)

    def course(self):
        axis = np.asarray(self.data["axis"])
        way = np.asarray(self.data["direction"])
        along = np.arange(0, self.data["finishProjectedDistance"] + 1, 50.0)
        across = np.interp(along, axis[:, 0], axis[:, 1])
        return (np.asarray(self.data["start"]) + along[:, None] * way
                + across[:, None] * np.array([-way[1], way[0]]))
