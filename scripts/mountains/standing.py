"""standing.py <site ...>: the houses that the game builds itself, in <WORK>/<site>/standing.npy.
The painter sees a house from above: its picture lies on the ground behind it, and looks like a slab for who goes by lower down. As for the trees
(leaning, in prepare.py), those that would look so from the course are taken out of the picture (pack.py) and stand in the game, with the ones near the piste."""
import sys

import numpy as np
from scipy.ndimage import maximum_filter

from place import SITES, STEP, WORK, Site
from prepare import leaning

TOWN = 60.0                                                           # metres inside the edge of the ground that the game draws: the painting begins there


def standing(site):
    folder = WORK / site.name
    z, seen, scene = np.load(folder / "heights.npy"), np.load(folder / "seen.npy"), np.load(folder / "scene.npz")
    h, eye = scene["houses"].astype(np.float64), scene["eye"]
    chosen = np.zeros(len(h), bool)
    chosen[leaning(site, z, eye, np.c_[h[:, :3], h[:, 6] / .92])] = True
    m, (a, b, c, d) = site.near, site.near["nativeWindow"]
    west, north = site.node(m["east"] + 5 * a + TOWN, m["north"] - 5 * b - TOWN)
    east, south = site.node(m["east"] + 5 * c - TOWN, m["north"] - 5 * d + TOWN)
    i, j = h[:, 0] / STEP + eye[0], eye[1] - h[:, 1] / STEP
    inside = (i > west) & (i < east) & (j > north) & (j < south)
    visible = maximum_filter(seen > 0, 5)[np.clip(np.round(j / 2).astype(int), 0, 4096), np.clip(np.round(i / 2).astype(int), 0, 4096)]
    keep = chosen | (inside & visible)
    # east, north, altitude of the foot, length, width, way of the ridge from the east, height of the ridge; 1 when the picture has to lose it
    return np.c_[site.east + i * STEP, site.north - j * STEP, h[:, 2] + eye[2], h[:, 3:], chosen | inside][keep]


if __name__ == "__main__":
    for name in sys.argv[1:] or SITES:
        rows = standing(Site(name))
        np.save(WORK / name / "standing.npy", rows)
        print(name, len(rows), "houses stand in the game;", int(rows[:, 7].sum()), "leave the picture; longest", round(rows[:, 3].max(), 1), "m, highest", round(rows[:, 6].max(), 1), "m")
