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

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
/** Bends (1/m) of the two arcs of a biarc over a chord `l` that it leaves and
 * reaches at the angles `a` and `b` to it. */
function bends(l: number, a: number, b: number): readonly [number, number] {
  const c = Math.cos(a) + Math.cos(b), k = 2 * (Math.cos(a - b) - 1);
  const d = Math.abs(k) < 1e-9 ? l / Math.max(1e-9, 2 * c) : l * (c - Math.sqrt(Math.max(0, c * c - k))) / k;
  const x = (d * Math.cos(a) + l - d * Math.cos(b)) / 2, z = d * (Math.sin(a) - Math.sin(b)) / 2;
  const first = Math.atan2(z, x) - a, then = Math.atan2(-z, l - x) - (a + 2 * first);
  return [2 * Math.sin(first) / Math.hypot(x, z), 2 * Math.sin(wrap(then)) / Math.hypot(l - x, z)];
}
/** Passes to even the bends out. */
const EVEN_PASSES = 12;
/** The heading (rad) at each point. Pointed from the point before to the point
 * after, as it was, a turn between a long and a short way had a bend three times
 * tighter on the short side: 21 m in a super-G set for 43. */
function evenHeadings(points: readonly Point[]): number[] {
  const n = points.length, legs = points.slice(1).map((p, i) => Math.hypot(p.x - points[i].x, p.z - points[i].z) || 1);
  const ways = points.slice(1).map((p, i) => Math.atan2(p.x - points[i].x, p.z - points[i].z));
  // The circle through the three points to begin with.
  const headings = points.map((p, i) => p.heading ?? (i === 0 ? ways[0] : i === n - 1 ? ways[n - 2]
    : ways[i - 1] + wrap(ways[i] - ways[i - 1]) * legs[i - 1] / (legs[i - 1] + legs[i])));
  for (let pass = 0; pass < EVEN_PASSES; pass++) for (let i = 1; i < n - 1; i++) {
    if (points[i].heading !== undefined) continue;
    const before = bends(legs[i - 1], wrap(headings[i - 1] - ways[i - 1]), wrap(headings[i] - ways[i - 1]))[1];
    const after = bends(legs[i], wrap(headings[i] - ways[i]), wrap(headings[i + 1] - ways[i]))[0];
    headings[i] += (after - before) / (4 / legs[i - 1] + 4 / legs[i]);
  }
  return headings;
}

/**
 * The racer's line through a sequence of racing points, as a skier carves
 * it: between two points, two circular arcs that meet tangentially
 * (a biarc). The heading at each point is the one that gives the line the
 * same bend before and after it (unless the point fixes it), so the line swings out between gates and passes
 * each racing point in the middle of its turn. Curvature is constant on
 * each arc and changes at the edge change, as on skis.
 */
export function biarcLine(points: readonly Point[]): RacingLine {
  const n = points.length;
  const tangents = evenHeadings(points).map(h => ({ x: Math.sin(h), z: Math.cos(h) }));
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

/** How a racer shapes his turns. */
export interface TurnShape {
  /** Length (m) over which the bend fades at the end of a turn, and grows at the
   * start of the next, and the most each takes of a turn's length. */
  fade: number; grow: number; most: readonly [number, number];
  /** Share of the turn already done past its middle when he reaches the racing point. */
  early: number;
}

/** Averages of a curve over a sliding stretch of its own length: from `from(i)`
 * to `to(i)` metres past each sample. Straight on beyond both ends. */
function slide(at: readonly number[], values: readonly number[], from: (i: number) => number, to: (i: number) => number) {
  const n = at.length, sum = new Float64Array(n);
  for (let i = 1; i < n; i++) sum[i] = sum[i - 1] + (values[i] + values[i - 1]) / 2 * (at[i] - at[i - 1]);
  const first = (values[1] - values[0]) / (at[1] - at[0]), last = (values[n - 1] - values[n - 2]) / (at[n - 1] - at[n - 2]);
  let k = 0;
  /** Integral of the curve from its first sample to `u`; `u` moves little from one call to the next. */
  const integral = (u: number) => {
    if (u <= at[0]) { const d = u - at[0]; return d * (values[0] + first * d / 2); }
    if (u >= at[n - 1]) { const d = u - at[n - 1]; return sum[n - 1] + d * (values[n - 1] + last * d / 2); }
    while (k > 0 && at[k] > u) k--;
    while (k + 2 < n && at[k + 1] <= u) k++;
    const d = u - at[k], slope = (values[k + 1] - values[k]) / (at[k + 1] - at[k]);
    return sum[k] + d * (values[k] + slope * d / 2);
  };
  return at.map((u, i) => (integral(u + to(i)) - integral(u + from(i))) / (to(i) - from(i)));
}

/** How many times the turns are moved so that the rolled line passes through the racing points. */
const ROLL_PASSES = 14;

/**
 * The line as a racer can really ski it. Between two points a biarc jumps
 * from one arc to the opposite one: the skis would have to change edges, and
 * the body to cross over them, in no time. Here the bend grows, holds and
 * fades. The line still passes through every racing point, past the middle of
 * the turn by `early`.
 */
export function carvedLine(points: readonly Point[], shape: TurnShape): RacingLine {
  const n = points.length;
  if (n < 3) return biarcLine(points);
  const leg = points.slice(1).map((p, i) => Math.hypot(p.x - points[i].x, p.z - points[i].z));
  const least = (i: number) => Math.min(leg[Math.max(0, i - 1)], leg[Math.min(n - 2, i)]);
  const fades = points.map((_, i) => Math.min(shape.fade, shape.most[0] * least(i))), grows = points.map((_, i) => Math.min(shape.grow, shape.most[1] * least(i)));
  // The racing point is due `past` metres after the middle of the turn: the
  // averages below also carry the line along by a quarter of their difference.
  const past = points.map((p, i) => i === 0 || i === n - 1 ? 0 : (grows[i] - fades[i]) / 4 + (p.heading !== undefined ? 0 : shape.early * (leg[i - 1] + leg[i]) / 2));
  const ways = evenHeadings(points);
  const aim = points.map((p, i): Point => {
    if (!past[i]) return { ...p };
    return { x: p.x - past[i] * Math.sin(ways[i]), z: p.z - past[i] * Math.cos(ways[i]) };
  });
  for (let pass = 0; ; pass++) {
    const { samples, knots } = biarcLine(aim);
    // The arcs, with a sample added where each racing point is due.
    const at: number[] = [], x: number[] = [], z: number[] = [], middle: number[] = [], passage: number[] = [];
    let next = 0;
    for (const [k, q] of samples.entries()) {
      while (next < n && samples[knots[next]].s + past[next] < q.s - 1e-6) {
        const from = samples[k - 1], due = samples[knots[next]].s + past[next], t = (due - from.s) / (q.s - from.s);
        if (due > from.s + 1e-6) { at.push(due); x.push(from.x + (q.x - from.x) * t); z.push(from.z + (q.z - from.z) * t); }
        passage[next++] = at.length - 1;
      }
      at.push(q.s); x.push(q.x); z.push(q.z);
      if (knots[middle.length] === k) middle.push(at.length - 1);
    }
    while (next < n) passage[next++] = at.length - 1;
    // Between two turns the lengths go smoothly from those of one to the other's.
    const fade: number[] = [], grow: number[] = [];
    for (let i = 0; i + 1 < n; i++) for (let k = middle[i] + (i ? 1 : 0); k <= middle[i + 1]; k++) {
      const t = (at[k] - at[middle[i]]) / Math.max(1e-6, at[middle[i + 1]] - at[middle[i]]), u = t * t * (3 - 2 * t);
      fade.push(Math.max(.3, fades[i] + (fades[i + 1] - fades[i]) * u)); grow.push(Math.max(.3, grows[i] + (grows[i + 1] - grows[i]) * u));
    }
    // What lies ahead over `fade` and what lies behind over `grow` count for a
    // half each: a turn's bend fades over the first, grows over the second, and
    // is nil where the arcs meet. A short even average rounds the corners.
    const smooth = (values: number[]) => {
      const ahead = slide(at, values, () => 0, i => fade[i]), behind = slide(at, values, i => -grow[i], () => 0);
      return slide(at, ahead.map((v, i) => (v + behind[i]) / 2), i => -fade[i] / 4, i => fade[i] / 4);
    };
    const sx = smooth(x), sz = smooth(z);
    if (pass === ROLL_PASSES) return lineThrough(sx, sz, passage);
    for (let i = 0; i < n; i++) { aim[i].x += points[i].x - sx[passage[i]]; aim[i].z += points[i].z - sz[passage[i]]; }
  }
}

/** The line through close positions, with its headings and bends. */
function lineThrough(x: readonly number[], z: readonly number[], knots: number[]): RacingLine {
  const n = x.length, samples: LineSample[] = [], zmax: number[] = [];
  const leg = (i: number) => Math.hypot(x[i + 1] - x[i], z[i + 1] - z[i]), way = (i: number) => Math.atan2(x[i + 1] - x[i], z[i + 1] - z[i]);
  let s = 0;
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 1), b = Math.min(n - 2, i), before = way(a), after = way(b);
    const bend = Math.atan2(Math.sin(after - before), Math.cos(after - before)), legs = leg(a) + leg(b);
    samples.push({ x: x[i], z: z[i], s, heading: before + bend * leg(a) / legs, curvature: a === b ? 0 : 2 * bend / legs });
    zmax.push(i ? Math.max(zmax[i - 1], z[i]) : z[i]);
    if (i + 1 < n) s += leg(i);
  }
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
export const sampleAt = (line: RacingLine, s: number): LineSample => line.samples[indexAtS(line, s)];
/** Index of the sample at arc length s (clamped). */
export function indexAtS(line: RacingLine, s: number): number {
  const i = Math.max(0, Math.min(line.samples.length - 1, Math.round(s / (line.length / Math.max(1, line.samples.length - 1)))));
  // Arc length is not exactly uniform across arcs: walk to the right sample.
  let k = i;
  while (k > 0 && line.samples[k].s > s) k--;
  while (k + 1 < line.samples.length && line.samples[k + 1].s <= s) k++;
  return k;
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
