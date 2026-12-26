"""seen.py <site ...>: which mountains can be seen from the piste, and from where they are best painted.
A place seen from a point is also seen from any point right above it: the highest cameras of the course (60 m over the snow, every 50 m, and 100 m on each side)
therefore see all that the others see. Writes <WORK>/<site>/seen.npy: for each node of a 12.5 m grid, 0 or the share of the course that sees it (1 to 255)."""
import sys, time

import numpy as np
from numba import njit, prange

from place import SITES, STEP, WORK, Site

EVERY = 2                                                             # one node out of two: 12.5 m
ABOVE = 60.0


@njit(parallel=True, fastmath=True, cache=True)
def view(z, x0, y0, eye, out, tall=0.0):
    """Marks the nodes seen from column x0, row y0, at the height eye: their ground, or what stands on it, that tall."""
    n = z.shape[0]
    side = n - 1
    for r in prange(4 * side):
        k, q = divmod(r, side)
        tx, ty = (q, 0) if k == 0 else (side, q) if k == 1 else (side - q, side) if k == 2 else (0, side - q)
        dx, dy = tx - x0, ty - y0
        steps = int(max(abs(dx), abs(dy)))
        ux, uy = dx / steps, dy / steps
        pace = np.sqrt(ux * ux + uy * uy)
        flat = abs(ux) >= abs(uy)                                    # walks one column (or one row) at a time
        best = -1e9
        for s in range(2, steps + 1):
            x, y = x0 + ux * s, y0 + uy * s
            if flat:
                i = int(round(x)); j = min(int(y), n - 2); f = y - j
                a, b = z[j, i], z[j + 1, i]
            else:
                j = int(round(y)); i = min(int(x), n - 2); f = x - i
                a, b = z[j, i], z[j, i + 1]
            t = (a + (b - a) * f - eye) / (pace * s)
            if t + tall / (pace * s) >= best - 2e-4:
                out[j, i] = 1
                if flat:
                    out[j + 1, i] = 1
                else:
                    out[j, i + 1] = 1
            if t > best:
                best = t


def eyes(site, z, above=ABOVE):
    """Places of the highest cameras: column, row, height."""
    step = STEP * EVERY
    axis = site.course(50.0)
    left = np.array([-site.way[1], site.way[0]])
    out = []
    for side in (-100.0, 0.0, 100.0):
        for e, n in axis + side * left:
            i, j = site.node(e, n, step)
            out.append((float(i), float(j), float(z[int(round(float(j))), int(round(float(i)))]) + above))
    return out


def load(site):
    return np.ascontiguousarray(np.load(WORK / site.name / "heights.npy", mmap_mode="r")[::EVERY, ::EVERY])


if __name__ == "__main__":
    for name in sys.argv[1:] or SITES:
        t0, site = time.time(), Site(name)
        z = load(site)
        total, places = np.zeros(z.shape, np.uint16), eyes(site, z)
        for x, y, h in places:
            one = np.zeros(z.shape, np.uint8)
            view(z, x, y, h, one)
            total += one
        seen = np.where(total > 0, np.maximum(1, np.round(total * 255. / len(places))), 0).astype(np.uint8)
        np.save(WORK / name / "seen.npy", seen)
        print(name, len(places), "cameras see", round(100 * float((seen > 0).mean()), 1), "% of the region", round(time.time() - t0), "s")
