"""close.py <site ...>: the relief within 6.4 km of the middle of the piste, every 1.56 m, where the survey is that fine (Switzerland and Austria; that of the Dolomites is not).
It is only for the picture: ledges, gullies and crags too small for the triangles of the game, and where the snow holds on them.
Writes <WORK>/<site>/close.npy (metres, row 0 in the north) and holds.png (red: slope, 90 degrees for 255; green: how much the ground stands out of the 8 metres around)."""
import sys, time

import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter

from heights import read
from place import CLOSE, FINER, MIDDLE, REACH, STEP, WORK, Site

if __name__ == "__main__":
    for name in sys.argv[1:] or CLOSE:
        if name not in CLOSE:
            continue
        t0, site, step = time.time(), Site(name), STEP / FINER
        a, b = MIDDLE - REACH, MIDDLE + REACH + 1
        fine = read(site, 15, a * FINER, (b - 1) * FINER + 1, a * FINER, (b - 1) * FINER + 1, step)
        # The survey of the piste was put into the large grid (heights.py): the same correction goes here.
        gap = np.load(WORK / name / "heights.npy", mmap_mode="r")[a:b, a:b] - read(site, 14, a, b, a, b)
        side = fine.shape[0]
        for rows in np.array_split(np.arange(side), 16):
            j, t = np.minimum(rows // FINER, 2 * REACH - 1), rows / FINER
            t = (t - j)[:, None]
            g = gap[j] * (1 - t) + gap[j + 1] * t
            i, u = np.minimum(np.arange(side) // FINER, 2 * REACH - 1), np.arange(side) / FINER
            u = u - i
            fine[rows] += (g[:, i] * (1 - u) + g[:, i + 1] * u).astype(np.float32)
        np.save(WORK / name / "close.npy", fine)
        gy, gx = np.gradient(gaussian_filter(fine, 1.0), step)
        slope = np.degrees(np.arctan(np.hypot(gx, gy)))
        out = (fine - gaussian_filter(fine, 8 / step)) / 3
        picture = np.stack([slope / 90, np.clip(.5 + .5 * out, 0, 1), np.zeros_like(slope)], -1)
        Image.fromarray((255 * picture + .5).astype(np.uint8)).save(WORK / name / "holds.png")
        print(name, "gap with the large grid", round(float(np.abs(gap).mean()), 2), "m; steeper than 50 degrees:", round(100 * float((slope > 50).mean()), 1), "%;", round(time.time() - t0), "s", flush=True)
