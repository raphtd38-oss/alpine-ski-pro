"""The measured heights as triangles that are small where the eye can tell, and large elsewhere (right-angled triangles cut in two, again and again: Evans, Kirkpatrick
and Townsend, « Right-triangulated irregular networks », Algorithmica 30, 2001). A triangle is cut while the ground leaves it by more than a given angle, seen from the
nearest point of the course. No vertex is moved: each one is a measured node."""
import numpy as np
from numba import njit, prange

from place import NODES, STEP


@njit(cache=True, fastmath=True)
def _distance(i, j, line, step):
    """Metres from a node to a straight line (start - finish), not under 600 m."""
    x0, y0, x1, y1 = line
    dx, dy = x1 - x0, y1 - y0
    t = ((i - x0) * dx + (j - y0) * dy) / (dx * dx + dy * dy)
    t = min(1., max(0., t))
    return max(600., step * np.sqrt((i - x0 - t * dx) ** 2 + (j - y0 - t * dy) ** 2))


@njit(cache=True, fastmath=True, parallel=True)
def misfit(z, weight, line, metres=STEP):
    """For each node, the largest angle (milliradians) by which the ground leaves the triangles that would lack it, itself and all that depends on it."""
    n = z.shape[0]
    side = n - 1
    out = np.zeros(z.shape, np.float32)
    k = weight.shape[0] - 1
    q = side // k
    step = 1
    while 2 * step <= side:                                          # hypotenuse of 2 * step: first the upright ones, then the slanted ones
        # nodes in the middle of an upright or level edge of length 2 * step
        for r in prange(0, side // step + 1):
            j = r * step
            start = step if (r & 1) == 0 else 0
            for i in range(start, n, 2 * step):
                m = z[j, i]
                if start:
                    e = abs((z[j, i - step] + z[j, i + step]) * .5 - m)
                else:
                    e = abs((z[j - step, i] + z[j + step, i]) * .5 - m)
                e = e / _distance(i, j, line, metres) * 1000. * weight[min(j // q, k), min(i // q, k)]
                h = step // 2
                if h:                                                # the four middles of the finer slanted edges around
                    if i >= h and j >= h: e = max(e, out[j - h, i - h])
                    if i + h < n and j >= h: e = max(e, out[j - h, i + h])
                    if i >= h and j + h < n: e = max(e, out[j + h, i - h])
                    if i + h < n and j + h < n: e = max(e, out[j + h, i + h])
                out[j, i] = e
        # nodes in the middle of a slanted edge, in the centre of a square of side 2 * step
        for r in prange(0, side // (2 * step)):
            j = (2 * r + 1) * step
            for i in range(step, n, 2 * step):
                m = z[j, i]
                a, b = i - step, i + step
                c, d = j - step, j + step
                # the slant turns from one square to the next
                if (((i - step) // (2 * step) + (j - step) // (2 * step)) & 1) == 0:
                    e = abs((z[c, a] + z[d, b]) * .5 - m)
                else:
                    e = abs((z[c, b] + z[d, a]) * .5 - m)
                e = e / _distance(i, j, line, metres) * 1000. * weight[min(j // q, k), min(i // q, k)]
                e = max(e, out[j, a], out[j, b], out[c, i], out[d, i])
                out[j, i] = e
        step *= 2
    return out


@njit(cache=True)
def triangles(error, limit, room):
    """The triangles, in the order of a walk down the tree of cuts: (three nodes each, one mark by triangle met: 1 when it is cut)."""
    n = error.shape[0]
    side = n - 1
    out = np.empty((room, 3), np.int32)
    marks = np.empty(4 * room, np.uint8)
    count = met = 0
    stack = np.empty((128, 6), np.int64)                             # hypotenuse a-b, right angle c: columns and rows
    for k, v in enumerate((side, side, 0, 0, 0, side)):
        stack[0, k] = v
    for k, v in enumerate((0, 0, side, side, side, 0)):
        stack[1, k] = v
    top = 2
    while top:
        top -= 1
        ax, ay, bx, by = stack[top, 0], stack[top, 1], stack[top, 2], stack[top, 3]
        cx, cy = stack[top, 4], stack[top, 5]
        mx, my = (ax + bx) >> 1, (ay + by) >> 1
        cut = abs(ax - cx) + abs(ay - cy) > 1 and error[my, mx] > limit
        marks[met] = cut
        met += 1
        if cut:
            for k, v in enumerate((bx, by, cx, cy, mx, my)):
                stack[top, k] = v
            for k, v in enumerate((cx, cy, ax, ay, mx, my)):
                stack[top + 1, k] = v
            top += 2
        else:
            out[count, 0], out[count, 1], out[count, 2] = ay * n + ax, by * n + bx, cy * n + cx
            count += 1
    return out[:count], marks[:met]
