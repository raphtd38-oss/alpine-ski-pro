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

/** Perpendicular distance outside (+) or inside (-) the nets, with the width
 * of the piste beside the nearest point of its axis. Only the course setter
 * still reads it: the gates were set with it, and it leaps in tight bends. */
export function corridorEdge(axis: PisteAxis, corridor: CourseCorridor | undefined, halfWidth: number,
  x: number, z: number): { edge: number; frame: AxisFrame; side: number } {
  const frame = axisFrame(axis, x, z), side = Math.sign(frame.lateral) || 1;
  return { edge: Math.abs(frame.lateral) - halfWidthAt(corridor, frame.station, side, halfWidth), frame, side };
}

/** Half-widths of the piste at the points of its axis, the most of each block
 * of segments and the most of all (pruning). Index 0: the -x side, 1: the +x
 * side. */
interface Widths { of: readonly [Float64Array, Float64Array]; most: readonly [Float64Array, Float64Array]; widest: readonly number[]; corridor: CourseCorridor | undefined; halfWidth: number }
const widthsOf = new WeakMap<PisteAxis, Widths>();
function widths(axis: PisteAxis, corridor: CourseCorridor | undefined, halfWidth: number): Widths {
  const known = widthsOf.get(axis);
  if (known && known.corridor === corridor && known.halfWidth === halfWidth) return known;
  const of = [-1, 1].map(side => axis.z.map(z => halfWidthAt(corridor, z, side, halfWidth))) as unknown as Widths["of"];
  const most = of.map(w => axis.xmin.map((_, b) => Math.max(...w.subarray(b * BLOCK, (b + 1) * BLOCK + 1)))) as unknown as Widths["most"];
  const value = { of, most, widest: most.map(m => Math.max(...m)), corridor, halfWidth };
  widthsOf.set(axis, value);
  return value;
}

/** The nets near (x, z): how far outside (+) or inside (-) them it is, on which
 * side of the piste, and the way straight out through them.
 *
 * The piste is all the ground that lies nearer to a point of its axis than the
 * half-width measured there, so that this distance changes no faster than one
 * moves. Read at the nearest point of the axis alone, as corridorEdge does, it
 * leapt by up to 10 m where the piste bends more tightly than it is wide: that
 * point goes at once from one arc of the bend to another, where the piste has
 * another width. The nets had steps there, and a racer who slid along them was
 * put 5 m aside from one picture to the next (docs/FILETS.md). */
export function pisteNet(axis: PisteAxis, corridor: CourseCorridor | undefined, halfWidth: number, x: number, z: number) {
  const { z: Z, x: X, step, xmin, xmax } = axis, last = Z.length - 1, blocks = xmin.length;
  const at = Math.max(0, Math.min(last, (z - Z[0]) / step)), home = Math.min(last - 1, Math.floor(at));
  const side = x < X[home] + (X[home + 1] - X[home]) * (at - home) ? -1 : 1, all = widths(axis, corridor, halfWidth), k = side < 0 ? 0 : 1;
  const W = all.of[k], M = all.most[k], widest = all.widest[k];
  let edge = Infinity, bx = X[home], bz = Z[home];
  const home0 = Math.floor(home / BLOCK);
  for (let pass = 0; pass < 2; pass++) for (let b = pass ? home0 - 1 : home0, db = pass ? -1 : 1; b >= 0 && b < blocks; b += db) {
    const i0 = b * BLOCK, i1 = Math.min(last, i0 + BLOCK), gz = Math.max(0, Z[i0] - z, z - Z[i1]);
    if (gz - widest >= edge) break;
    const gx = Math.max(0, xmin[b] - x, x - xmax[b]);
    if (Math.sqrt(gx * gx + gz * gz) - M[b] >= edge) continue;
    for (let i = i0; i < i1; i++) {
      // Along a segment the half-width grows evenly, by `grow` a metre.
      const ax = X[i], az = Z[i], dx = X[i + 1] - ax, dz = Z[i + 1] - az, long = Math.sqrt(dx * dx + dz * dz), ux = dx / long, uz = dz / long;
      const along = (x - ax) * ux + (z - az) * uz, off = Math.abs((x - ax) * uz - (z - az) * ux), grow = (W[i + 1] - W[i]) / long;
      const t = Math.abs(grow) < 1 ? Math.max(0, Math.min(long, along + grow * off / Math.sqrt(1 - grow * grow))) : grow > 0 ? long : 0;
      const far = Math.sqrt(off * off + (along - t) * (along - t)) - W[i] - grow * t;
      if (far < edge) { edge = far; bx = ax + ux * t; bz = az + uz * t; }
    }
  }
  const ox = x - bx, oz = z - bz, l = Math.sqrt(ox * ox + oz * oz);
  return l > 1e-9 ? { edge, side, nx: ox / l, nz: oz / l } : { edge, side, nx: side, nz: 0 };
}

/** Offset in x, from the axis point of station z, where a row of constant
 * z meets the net on `side` (the first crossing outwards). */
export function corridorNetX(axis: PisteAxis, corridor: CourseCorridor | undefined, halfWidth: number,
  centreX: number, z: number, side: number): number {
  const edge = (r: number) => pisteNet(axis, corridor, halfWidth, centreX + side * r, z).edge;
  let lo = 0, hi = 2;
  while (edge(hi) < 0 && hi < 2000) { lo = hi; hi *= 1.6; }
  for (let k = 0; k < 30 && hi - lo > .005; k++) { const mid = (lo + hi) / 2; if (edge(mid) < 0) lo = mid; else hi = mid; }
  return (lo + hi) / 2;
}

/** The net on one side of the piste from station `from` to station `to`, a
 * point every `step` metres along it, or a line `out` metres behind it. A net
 * that is read row after row of z has its posts far apart where the piste runs
 * across the slope. */
export function netLine(axis: PisteAxis, corridor: CourseCorridor | undefined, halfWidth: number,
  centre: (z: number) => number, from: number, to: number, side: number, step: number, out = 0): [number, number][] {
  const near = (x: number, z: number) => {
    // Back onto the net after a step along it. The net has no corner that
    // points outwards, so that this settles at once.
    let net = pisteNet(axis, corridor, halfWidth, x, z);
    for (let k = 0; k < 6 && Math.abs(net.edge - out) > .002; k++) { x -= net.nx * (net.edge - out); z -= net.nz * (net.edge - out); net = pisteNet(axis, corridor, halfWidth, x, z); }
    return { x, z, net };
  };
  let at = near(centre(from) + side * corridorNetX(axis, corridor, halfWidth, centre(from), from, side), from);
  const line: [number, number][] = [[at.x, at.z]], most = 6 * (to - from) / step;
  while (at.z < to && line.length < most) {
    // Down the course with the piste on the inner side.
    at = near(at.x - side * at.net.nz * step, at.z + side * at.net.nx * step);
    line.push([at.x, at.z]);
  }
  return line;
}
