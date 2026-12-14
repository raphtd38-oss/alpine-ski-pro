import type { CourseCorridor } from "./types";
import { halfWidthAt } from "./setter-line";

/** Geometry of the netted piste, shared by the course setter, the physics
 * (net impacts), the judge's surroundings, the rendered nets and the blue
 * dye. The nets stand at a perpendicular distance from the piste axis
 * (the measured corridor half-widths, indexed by axis station z).
 *
 * The distance is the TRUE distance to the axis polyline. The earlier
 * formula |x - centre(z)| / hypot(1, dx/dz) is exact only where the axis is
 * straight over the corridor's width: at a sharp bend of the OSM axis
 * (Cortina, station 312: a 91 deg kink) it pulled the right-hand net 15 m
 * into the piste over one metre, an invisible notch the racing line passed
 * 1 m from. */
export interface PisteAxis {
  readonly z: Float64Array;
  readonly x: Float64Array;
  readonly step: number;
  /** x range of each block of BLOCK segments (pruning). */
  readonly xmin: Float64Array;
  readonly xmax: Float64Array;
}
const BLOCK = 16;
export interface AxisFrame {
  /** Signed distance from the axis, positive on the +x side of a skier
   * going down (+z). */
  lateral: number;
  /** Station (z) of the nearest axis point: where the corridor is read. */
  station: number;
  /** Unit vector from the nearest axis point towards (x, z). */
  nx: number;
  nz: number;
}

/** Samples the axis every `step` m between z0 and z1 (monotone in z). */
export function pisteAxis(center: (z: number) => number, z0: number, z1: number, step = 1): PisteAxis {
  const n = Math.ceil((z1 - z0) / step) + 1;
  const z = new Float64Array(n), x = new Float64Array(n);
  for (let i = 0; i < n; i++) { z[i] = z0 + i * step; x[i] = center(z[i]); }
  const blocks = Math.ceil((n - 1) / BLOCK), xmin = new Float64Array(blocks), xmax = new Float64Array(blocks);
  for (let b = 0; b < blocks; b++) {
    xmin[b] = Infinity; xmax[b] = -Infinity;
    for (let i = b * BLOCK; i <= Math.min(n - 1, (b + 1) * BLOCK); i++) { xmin[b] = Math.min(xmin[b], x[i]); xmax[b] = Math.max(xmax[b], x[i]); }
  }
  return { z, x, step, xmin, xmax };
}

/** Nearest point of the axis. Exact within `reach` m; beyond, the distance
 * returned is still at least `reach`. */
export function axisFrame(axis: PisteAxis, x: number, z: number, reach = 90): AxisFrame {
  const { z: Z, x: X, step, xmin, xmax } = axis, last = Z.length - 1, blocks = xmin.length;
  const home = Math.max(0, Math.min(last - 1, Math.floor((z - Z[0]) / step)));
  // Squared distances throughout (Math.hypot is slow); blocks of segments
  // visited outwards from the station of z, skipped when their bounding box
  // is farther than the best distance, stopped once z alone is.
  let best2 = Infinity, bx = X[home], bz = Z[home], tx = 0, tz = 1;
  const home0 = Math.floor(home / BLOCK);
  for (let pass = 0; pass < 2; pass++) for (let b = pass ? home0 - 1 : home0, db = pass ? -1 : 1; b >= 0 && b < blocks; b += db) {
    const i0 = b * BLOCK, i1 = Math.min(last, i0 + BLOCK);
    const gz = Math.max(0, Z[i0] - z, z - Z[i1]);
    if (gz * gz >= best2 || gz >= reach) break;
    const gx = Math.max(0, xmin[b] - x, x - xmax[b]);
    if (gx * gx >= best2) continue;
    for (let i = i0; i < i1; i++) {
      const ax = X[i], az = Z[i], dx = X[i + 1] - ax, dz = Z[i + 1] - az;
      let t = ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz);
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const px = ax + t * dx, pz = az + t * dz, ex = x - px, ez = z - pz, d2 = ex * ex + ez * ez;
      if (d2 < best2) { best2 = d2; bx = px; bz = pz; tx = dx; tz = dz; }
    }
  }
  const best = Math.sqrt(best2), ox = x - bx, oz = z - bz, side = Math.sign(tz * ox - tx * oz) || 1;
  if (best > 1e-9) return { lateral: side * best, station: bz, nx: ox / best, nz: oz / best };
  const l = Math.sqrt(tx * tx + tz * tz) || 1;
  return { lateral: 0, station: bz, nx: tz / l, nz: -tx / l };
}

/** Perpendicular distance outside (+) or inside (-) the nets. */
export function corridorEdge(axis: PisteAxis, corridor: CourseCorridor | undefined, halfWidth: number,
  x: number, z: number): { edge: number; frame: AxisFrame; side: number } {
  const frame = axisFrame(axis, x, z), side = Math.sign(frame.lateral) || 1;
  return { edge: Math.abs(frame.lateral) - halfWidthAt(corridor, frame.station, side, halfWidth), frame, side };
}

/** Offset in x, from the axis point of station z, where a row of constant
 * z meets the net on `side` (the first crossing outwards). */
export function corridorNetX(axis: PisteAxis, corridor: CourseCorridor | undefined, halfWidth: number,
  centreX: number, z: number, side: number): number {
  const edge = (r: number) => corridorEdge(axis, corridor, halfWidth, centreX + side * r, z).edge;
  let lo = 0, hi = 2;
  while (edge(hi) < 0 && hi < 2000) { lo = hi; hi *= 1.6; }
  for (let k = 0; k < 30 && hi - lo > .005; k++) { const mid = (lo + hi) / 2; if (edge(mid) < 0) lo = mid; else hi = mid; }
  return (lo + hi) / 2;
}
