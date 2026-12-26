"""What the tools of this folder share: the four sites, their frames, and where the big files go (MOUNTAINS_WORK, by default .cache/mountains).
The grid of the mountains: 8193 x 8193 nodes, 6.25 m apart (51.2 km), row 0 in the north, column 0 in the west. Its nodes fall on those of the surroundings of the
game (50 m), hence on the edge of the measured rectangle around the piste, which the mountains leave free."""
import json, os
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[2]
TERRAIN = ROOT / "public/terrain"
WORK = Path(os.environ.get("MOUNTAINS_WORK", ROOT / ".cache/mountains"))
SITES = ("cortina", "adelboden", "planai", "wengen")
STEP, NODES = 6.25, 8193
SPAN = STEP * (NODES - 1)
# Close to the piste the survey of three sites is much finer: a grid of its own for the picture, FINER times as fine, REACH nodes on each side of the middle one.
CLOSE = ("adelboden", "planai", "wengen")
MIDDLE, REACH, FINER = (NODES - 1) // 2, 1024, 4
# Sun of the race, degrees: where it stands on the map (from the north, clockwise) and over the horizon.
SUN = {"cortina": (170.0, 33.0), "adelboden": (145.0, 33.0), "planai": (220.0, 33.0), "wengen": (220.0, 33.0)}


class Site:
    def __init__(self, name):
        self.name = name
        self.near = json.loads((TERRAIN / f"{'cortina-veneto' if name == 'cortina' else name}.json").read_text())
        self.far = json.loads((TERRAIN / f"{name}-context.json").read_text())
        self.crs = self.far["crs"]
        near, far = self.near, self.far
        self.start = np.array(near["start"], float)
        self.way = np.array(near["direction"], float)                 # the course goes that way, (east, north)
        self.length = float(near["finishProjectedDistance"])
        middle = self.start + self.way * self.length / 2
        i, j = round((middle[0] - far["east"]) / 50), round((far["north"] - middle[1]) / 50)
        self.east, self.north = far["east"] + 50 * i - SPAN / 2, far["north"] - 50 * j + SPAN / 2
        f = int(50 / STEP)
        dx, dy = round((far["east"] - self.east) / STEP), round((self.north - far["north"]) / STEP)
        a = far["lidarInner"]
        self.inner = [a[0] * f + dx, a[1] * f + dy, a[2] * f + dx, a[3] * f + dy]   # measured terrain of the piste: first and last column, first and last row

    def lidar(self):
        """Measured heights around the piste, 5 m apart."""
        n = self.near
        name = "cortina-veneto.f32" if self.name == "cortina" else f"{self.name}.f32"
        return np.fromfile(TERRAIN / name, "<f4").reshape(n["rows"], n["columns"])

    def course(self, every=50.0):
        """Points of the axis of the piste: (east, north)."""
        a = np.array(self.near["axis"], float)                        # [along, across to the left]
        along = np.arange(0, self.length + 1, every)
        left = np.array([-self.way[1], self.way[0]])
        return self.start + along[:, None] * self.way + np.interp(along, a[:, 0], a[:, 1])[:, None] * left

    def node(self, e, n, step=STEP):
        """Column and row (not rounded) of a place."""
        return (np.asarray(e) - self.east) / step, (self.north - np.asarray(n)) / step

    def sun(self):
        """Towards the sun of the race: (east, north, up)."""
        a, h = np.radians(SUN[self.name])
        return np.array([np.sin(a) * np.cos(h), np.cos(a) * np.cos(h), np.sin(h)])
