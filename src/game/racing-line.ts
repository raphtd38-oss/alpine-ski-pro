import type { Gate } from "./types";

/** A racing point; `heading` (radians, 0 = +z) fixes the line's direction
 * there instead of the chord rule. */
type Point = { x: number; z: number; heading?: number };
/** One sample of the racing line, every RACING_LINE_STEP_M along it. */
export interface LineSample { x: number; z: number; s: number; heading: number; curvature: number }
export interface RacingLine {
  samples: LineSample[];
  /** Index of the sample at each racing point (start, gates..., finish). */
  knots: number[];
  length: number;
  /** Running maximum of z along the samples, for lookups by z. */
  zmax: number[];
}
export const RACING_LINE_STEP_M = .25;

/**
 * The racer's line through a sequence of racing points, as a skier carves
 * it: between two points, two circular arcs that meet tangentially
 * (a biarc). The heading at each point is the direction from the previous
 * point to the next one (unless the point fixes it), so the line swings out between gates and passes
 * each racing point in the middle of its turn. Curvature is constant on
 * each arc and changes at the edge change, as on skis.
 */
export function biarcLine(points: readonly Point[]): RacingLine {
  const n = points.length;
  const dir = (a: Point, b: Point) => { const l = Math.hypot(b.x - a.x, b.z - a.z) || 1; return { x: (b.x - a.x) / l, z: (b.z - a.z) / l }; };
  const tangents = points.map((p, i) => p.heading !== undefined ? { x: Math.sin(p.heading), z: Math.cos(p.heading) }
    : i === 0 ? dir(p, points[1]) : i === n - 1 ? dir(points[n - 2], p) : dir(points[i - 1], points[i + 1]));
  const samples: LineSample[] = [];
  const knots: number[] = [];
  let s = 0;
  const push = (x: number, z: number, heading: number, curvature: number) => samples.push({ x, z, s, heading, curvature });
  const arc = (p: Point, heading: number, target: Point) => {
    // Arc from p with the given heading through target: the chord makes
    // the angle delta with the start heading, the arc turns 2 delta.
    const cx = target.x - p.x, cz = target.z - p.z, chord = Math.hypot(cx, cz);
    if (chord < 1e-6) return heading;
    const delta = Math.atan2(Math.sin(Math.atan2(cx, cz) - heading), Math.cos(Math.atan2(cx, cz) - heading));
    const curvature = Math.abs(delta) < 1e-6 ? 0 : 2 * Math.sin(delta) / chord;
    const length = Math.abs(delta) < 1e-6 ? chord : 2 * delta / curvature;
    const steps = Math.max(1, Math.ceil(length / RACING_LINE_STEP_M));
    for (let k = 1; k <= steps; k++) {
      const u = length * k / steps, h = heading + curvature * u;
      const x = curvature === 0 ? p.x + Math.sin(heading) * u : p.x + (Math.cos(heading) - Math.cos(h)) / curvature;
      const z = curvature === 0 ? p.z + Math.cos(heading) * u : p.z + (Math.sin(h) - Math.sin(heading)) / curvature;
      s += length / steps;
      push(x, z, h, curvature);
    }
    return heading + 2 * delta;
  };
  push(points[0].x, points[0].z, Math.atan2(tangents[0].x, tangents[0].z), 0);
  knots.push(0);
  for (let i = 0; i + 1 < n; i++) {
    const p0 = points[i], p1 = points[i + 1], t0 = tangents[i], t1 = tangents[i + 1];
    const v = { x: p1.x - p0.x, z: p1.z - p0.z }, t = { x: t0.x + t1.x, z: t0.z + t1.z };
    const vt = v.x * t.x + v.z * t.z, vv = v.x * v.x + v.z * v.z, a = 2 * (t0.x * t1.x + t0.z * t1.z - 1);
    // Equal tangent lengths d: |v - d (t0 + t1)| = 2 d.
    const d = Math.abs(a) < 1e-9 ? vv / Math.max(1e-9, 2 * vt) : (vt - Math.sqrt(Math.max(0, vt * vt - a * vv))) / a;
    const heading0 = Math.atan2(t0.x, t0.z);
    if (!(d > 0) || d > 4 * Math.sqrt(vv)) {
      arc(p0, Math.atan2(v.x, v.z), p1);
    } else {
      const joint = { x: (p0.x + d * t0.x + p1.x - d * t1.x) / 2, z: (p0.z + d * t0.z + p1.z - d * t1.z) / 2 };
      const h = arc(p0, heading0, joint);
      arc(joint, h, p1);
    }
    knots.push(samples.length - 1);
  }
  // The arc law sets the curvature after each sample: the first sample of
  // an arc carries the curvature of the arc it starts.
  for (let i = 0; i + 1 < samples.length; i++) samples[i].curvature = samples[i + 1].curvature;
  const zmax: number[] = [];
  for (const [i, p] of samples.entries()) zmax.push(i ? Math.max(zmax[i - 1], p.z) : p.z);
  return { samples, knots, length: s, zmax };
}

/** Nearest sample to (x, z) between two sample indices. */
export function nearestSample(line: RacingLine, x: number, z: number, from = 0, to = line.samples.length - 1) {
  let best = Math.max(0, from), bestD = Infinity;
  for (let i = Math.max(0, from); i <= Math.min(line.samples.length - 1, to); i++) {
    const p = line.samples[i], d = (p.x - x) ** 2 + (p.z - z) ** 2;
    if (d < bestD) { bestD = d; best = i; }
  }
  return best;
}

/** Sample at arc length s (clamped). */
export function sampleAt(line: RacingLine, s: number): LineSample {
  const i = Math.max(0, Math.min(line.samples.length - 1, Math.round(s / (line.length / Math.max(1, line.samples.length - 1)))));
  // Arc length is not exactly uniform across arcs: walk to the right sample.
  let k = i;
  while (k > 0 && line.samples[k].s > s) k--;
  while (k + 1 < line.samples.length && line.samples[k + 1].s <= s) k++;
  return line.samples[k];
}

/** Cache helper keyed by the gate list. */
export function cachedLine(cache: WeakMap<readonly Gate[], { end: number; line: RacingLine }>, gates: readonly Gate[], end: number, build: () => RacingLine) {
  const c = cache.get(gates);
  if (c?.end === end) return c.line;
  const line = build();
  cache.set(gates, { end, line });
  return line;
}

/** First sample index where the line reaches z. */
export function indexAtZ(line: RacingLine, z: number) {
  let lo = 0, hi = line.zmax.length - 1;
  if (z <= line.zmax[0]) return 0;
  if (z >= line.zmax[hi]) return hi;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (line.zmax[m] >= z) hi = m; else lo = m; }
  return hi;
}
