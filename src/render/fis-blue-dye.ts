import type { Course, Gate } from "../game/types";
import { gatePoles, turningPole } from "../game/gate-geometry";
import { measuredRacingLine } from "../game/race-spline";
import { indexAtZ, nearestSample, sampleAt, type RacingLine } from "../game/racing-line";

/** `alpha` (default 1) scales the mark at this point. */
export type DyePoint = { x: number; z: number; width: number; alpha?: number };
/**
 * inside: line on the inside of a speed turn, through the foot of the
 * turning pole (ICR 614.1.2.4, "inside of the racing line before and after
 * the gate"); link: dye from gate to gate between the turning poles of
 * gliding gates; transverse: across the course on the approach to a
 * change of terrain or a jump; pole: colour mark of a pole position
 * (ICR 614.1.2.2); finish: the finish line between the timing cells
 * (ICR 615.2).
 */
export type DyeKind = "inside" | "link" | "transverse" | "pole" | "finish";
export type DyeStroke = { kind: DyeKind; gate?: number; points: DyePoint[] };
type Ground = (x: number, z: number) => number;
/** Signed distance outside the safety nets (negative inside the piste). */
type Edge = (x: number, z: number) => number;

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const SPACING_M = .4;
/** Width of a sprayed line (World Cup speed events, ~25-35 cm). */
const width = (k: number) => .29 + .035 * Math.sin(k * .19) + .02 * Math.sin(k * .83);
/** Pole-position marks: a small sprayed patch at the foot of each pole. */
const POLE_MARK_M = .26;
/** Change of descent angle that gets a transverse line (see courseDye). */
export const LIP_RAD = .10, COMPRESSION_RAD = .15;

/** Left normal of a line sample (towards +x when heading downhill). */
const normal = (h: number) => ({ x: Math.cos(h), z: -Math.sin(h) });

function nearestOnLine(line: RacingLine, p: { x: number; z: number }) {
  const k = nearestSample(line, p.x, p.z, indexAtZ(line, p.z - 25), indexAtZ(line, p.z + 25));
  const q = line.samples[k], n = normal(q.heading);
  return { s: q.s, offset: (p.x - q.x) * n.x + (p.z - q.z) * n.z };
}

/** A line parallel to the racing line, its offset blended from a to b. */
function parallel(line: RacingLine, from: number, to: number, a: number, b: number, exact: { s: number; x: number; z: number }[]) {
  const points: DyePoint[] = [];
  const count = Math.max(1, Math.ceil((to - from) / SPACING_M));
  for (let k = 0; k <= count; k++) {
    const s = from + (to - from) * k / count, q = sampleAt(line, s), n = normal(q.heading);
    const f = count ? k / count : 0, d = a + (b - a) * (f * f * (3 - 2 * f));
    points.push({ x: q.x + d * n.x, z: q.z + d * n.z, width: width(s) });
  }
  // The pole feet are exact points of the line, not approximations.
  for (const e of exact) {
    let best = 0;
    for (let k = 1; k < points.length; k++) if (Math.abs(from + (to - from) * k / count - e.s) < Math.abs(from + (to - from) * best / count - e.s)) best = k;
    points[best] = { ...points[best], x: e.x, z: e.z };
  }
  return points;
}

/**
 * Blue marking of a course, built from the final pole coordinates
 * (gate-geometry.ts, shared with the render, the collisions and the judge)
 * and from the racing line those poles define. Speed events (DH, SG): an
 * inside line through the turning pole of each direction change, dye from
 * gate to gate between gliding gates, and lines across the course before
 * lips and breaks of slope. Technical events (SL, GS): pole-position marks
 * only, as at Schladming and Adelboden; the finish line comes from
 * finishDye. Pure visual geometry: gates, judge and physics are unchanged.
 */
export function courseDye(course: Course, ground: Ground, edge: Edge): DyeStroke[] {
  const gates = course.gates;
  if (course.length < 25 || !gates.length) return [];
  const strokes: DyeStroke[] = [];
  // The holes of the two poles of the opening (ICR 614.1.2.2: "may be
  // marked", the gate keepers' reference to reset a pole). Not the second
  // pole of a speed panel.
  for (const g of gates) for (const pole of gatePoles(g)) if (pole.panel === "inner") {
    const h = g.heading ?? 0, a = { x: Math.sin(h) * POLE_MARK_M / 2, z: Math.cos(h) * POLE_MARK_M / 2 };
    strokes.push({ kind: "pole", gate: g.id, points: [
      { x: pole.x - a.x, z: pole.z - a.z, width: POLE_MARK_M },
      { x: pole.x, z: pole.z, width: POLE_MARK_M },
      { x: pole.x + a.x, z: pole.z + a.z, width: POLE_MARK_M },
    ] });
  }
  if (course.id !== "SG" && course.id !== "DH") return strokes;
  const line = measuredRacingLine(gates, course.length);
  const at = gates.map(g => { const tp = turningPole(g); return { tp, ...nearestOnLine(line, tp) }; });
  const gliding = (g: Gate) => g.id > 0 && g.turning === false;
  for (const [i, g] of gates.entries()) {
    const here = at[i], prev = at[i - 1], next = at[i + 1];
    if (g.turning !== false && !gliding(g)) {
      // Inside line: from before the gate to after it, through the foot of
      // the turning pole, parallel to the racer's line at that distance.
      const before = clamp(.3 * (prev ? here.s - prev.s : 30), 8, 20);
      const after = clamp(.2 * (next ? next.s - here.s : 20), 4, 12);
      const from = Math.max(prev ? prev.s + 4 : 0, here.s - before), to = Math.min(next ? next.s - 4 : line.length, here.s + after);
      strokes.push({ kind: "inside", gate: g.id, points: parallel(line, from, to, here.offset, here.offset, [{ s: here.s, ...here.tp }]) });
    }
    // Gate to gate between the turning poles of gliding gates, when both
    // poles are on the same side of the racing line: a line that crossed it
    // would read as a false trajectory.
    if (next && (gliding(g) || gliding(gates[i + 1])) && here.offset * next.offset > 0)
      strokes.push({ kind: "link", gate: g.id, points: parallel(line, here.s, next.s, here.offset, next.offset, [{ s: here.s, ...here.tp }, { s: next.s, ...next.tp }]) });
  }
  // Breaks of slope along the racing line: the descent angle over the next
  // 12 m against the previous 12 m. Lips (at least 0.10 rad, about 6 deg,
  // steeper after: jumps and drop-offs) get a line across at the edge and one
  // on the approach; strong compressions (0.15 rad flatter after) one line.
  const height = (s: number) => { const q = sampleAt(line, s); return ground(q.x, q.z); };
  const descent = (a: number, b: number) => Math.atan2(height(a) - height(b), b - a);
  const first = at[0].s - 20, last = at.at(-1)!.s + 10;
  const breaks: { s: number; score: number; lip: boolean }[] = [];
  for (let s = Math.max(14, first); s < Math.min(line.length - 14, last); s += 2) {
    const change = descent(s, s + 12) - descent(s - 12, s);
    if (change > LIP_RAD || change < -COMPRESSION_RAD) breaks.push({ s, score: Math.abs(change), lip: change > 0 });
  }
  const picked: typeof breaks = [];
  for (const b of breaks.sort((a, c) => c.score - a.score)) {
    if (picked.some(p => Math.abs(p.s - b.s) < 60)) continue;
    picked.push(b);
  }
  for (const b of picked.sort((a, c) => a.s - c.s)) for (const ds of b.lip ? [-2, -14] : [-4]) {
    // Across the piste, perpendicular to the racer's line, up to 1.5 m
    // inside the nets on both sides.
    const q = sampleAt(line, b.s + ds), n = normal(q.heading);
    const reach = (dir: -1 | 1) => {
      let d = 0;
      while (d < 100 && edge(q.x + dir * (d + SPACING_M) * n.x, q.z + dir * (d + SPACING_M) * n.z) < -1.5) d += SPACING_M;
      return dir * d;
    };
    const a = reach(-1), e = reach(1), count = Math.max(1, Math.ceil((e - a) / SPACING_M));
    const points: DyePoint[] = [];
    for (let k = 0; k <= count; k++) {
      const d = a + (e - a) * k / count;
      points.push({ x: q.x + d * n.x, z: q.z + d * n.z, width: .24 + .03 * Math.cos(k * .8) });
    }
    strokes.push({ kind: "transverse", points });
  }
  return strokes;
}

/** Finish line, every discipline (ICR 615.2: "The finish line between the
 * timing cells must be clearly marked horizontally with colouring
 * substance"). Painted like the other lines (dyeMesh), on the snow between
 * the two timing cells of the finish (finish-timing.ts). */
export const FINISH_LINE_WIDTH_M = .46;
export function finishDye(finish: { x: number; z: number; half: number }): DyeStroke {
  const count = Math.max(1, Math.ceil(2 * finish.half / SPACING_M)), points: DyePoint[] = [];
  for (let k = 0; k <= count; k++)
    points.push({ x: finish.x - finish.half + 2 * finish.half * k / count, z: finish.z, width: FINISH_LINE_WIDTH_M });
  return { kind: "finish", points };
}

export type DyeMesh = { positions: number[]; indices: number[]; uvs: number[]; colors: number[] };
/** Affine scalar fields whose whole-number level sets are the creases of the
 * ground (edges of its triangles); none for a smooth analytic ground. */
type Field = (x: number, z: number) => number;
/** `finer`: fields of a finer part of the ground, around a point inside it. */
export type Creases = Field[] & { finer?: (x: number, z: number) => Field[] | undefined };

/** Vertex in the plane: x, z, texture u, v, opacity. */
type V = [number, number, number, number, number];
const mix = (a: V, b: V, t: number) => a.map((ai, k) => ai + (b[k] - ai) * t) as V;

/** Split a convex polygon along every whole-number level of `field`. */
function clip(polygon: V[], field: (x: number, z: number) => number): V[][] {
  const f = polygon.map(p => field(p[0], p[1]));
  const lo = Math.floor(Math.min(...f)) + 1, hi = Math.ceil(Math.max(...f)) - 1;
  let pieces: { poly: V[]; f: number[] }[] = [{ poly: polygon, f }];
  for (let k = lo; k <= hi; k++) {
    const next: typeof pieces = [];
    for (const { poly, f } of pieces) {
      if (f.every(v => v >= k) || f.every(v => v <= k)) { next.push({ poly, f }); continue; }
      const below: V[] = [], above: V[] = [], fb: number[] = [], fa: number[] = [];
      for (let i = 0; i < poly.length; i++) {
        const j = (i + 1) % poly.length, a = poly[i], b = poly[j], ga = f[i], gb = f[j];
        if (ga <= k) { below.push(a); fb.push(ga); }
        if (ga >= k) { above.push(a); fa.push(ga); }
        if ((ga < k && gb > k) || (ga > k && gb < k)) {
          const c = mix(a, b, (k - ga) / (gb - ga));
          below.push(c); fb.push(k); above.push(c); fa.push(k);
        }
      }
      if (below.length >= 3) next.push({ poly: below, f: fb });
      if (above.length >= 3) next.push({ poly: above, f: fa });
    }
    pieces = next;
  }
  return pieces.map(p => p.poly);
}

/**
 * Ribbon mesh of the strokes, draped on the ground. Each ribbon triangle is
 * cut along the creases of the ground (the edges of the terrain triangles
 * shared by the physics and the terrain mesh), so every piece lies on one
 * ground plane and the paint follows the snow exactly, `lift` above it. The
 * material adds a depth bias against z-fighting. The texture repeats every
 * `repeatM` metres along the stroke.
 */
export function dyeMesh(strokes: { points: DyePoint[] }[], ground: Ground, creases: Creases, lift = .008,
  repeatM = 1.6): DyeMesh {
  const positions: number[] = [], indices: number[] = [], uvs: number[] = [], colors: number[] = [];
  const polygon = (poly: V[]) => {
    let pieces = [poly];
    for (const field of creases) pieces = pieces.flatMap(p => clip(p, field));
    const { finer } = creases;
    if (finer) pieces = pieces.flatMap(p => {
      const centre = [0, 1].map(k => p.reduce((sum, v) => sum + v[k], 0) / p.length);
      return (finer(centre[0], centre[1]) ?? []).reduce((parts, field) => parts.flatMap(q => clip(q, field)), [p]);
    });
    for (const piece of pieces) {
      const base = positions.length / 3;
      for (const [x, z, u, v, a] of piece) {
        positions.push(x, ground(x, z) + lift, z);
        uvs.push(u, v);
        colors.push(1, 1, 1, a);
      }
      for (let k = 1; k < piece.length - 1; k++) indices.push(base, base + k, base + k + 1);
    }
  };
  for (const stroke of strokes) {
    const pts = stroke.points;
    if (pts.length < 2) continue;
    const along = [0];
    for (let j = 1; j < pts.length; j++) along.push(along[j - 1] + Math.hypot(pts[j].x - pts[j - 1].x, pts[j].z - pts[j - 1].z));
    const total = along.at(-1)!, ramp = Math.min(1.2, total / 2);
    // Left, centre and right of each point, from the local direction.
    const rows = pts.map((c, j): V[] => {
      const a = pts[Math.max(0, j - 1)], b = pts[Math.min(pts.length - 1, j + 1)];
      const dx = b.x - a.x, dz = b.z - a.z, l = Math.max(1e-6, Math.hypot(dx, dz));
      const ox = dz / l * c.width / 2, oz = -dx / l * c.width / 2, s = along[j];
      const fade = Math.max(.25, Math.min(1, s / ramp, (total - s) / ramp)) * (c.alpha ?? 1), v = s / repeatM;
      return [[c.x - ox, c.z - oz, 0, v, fade], [c.x, c.z, .5, v, fade], [c.x + ox, c.z + oz, 1, v, fade]];
    });
    for (let j = 0; j < rows.length - 1; j++) for (let k = 0; k < 2; k++) {
      const a = rows[j][k], b = rows[j][k + 1], c = rows[j + 1][k], d = rows[j + 1][k + 1];
      polygon([a, c, b]); polygon([b, c, d]);
    }
  }
  return { positions, indices, uvs, colors };
}

/** Seamless pigment mask in texture space. Soft edge, grain and thin overspray. */
export function blueDyeAlpha(u: number, v: number, grain: number): number {
  const edge = Math.abs(u - .5) * 2;
  const irregular = edge + .075 * Math.sin(v * Math.PI * 4) + .04 * Math.cos(v * Math.PI * 10);
  const fade = clamp((1 - irregular) / .55, 0, 1);
  return fade * fade * (.40 + .60 * clamp(grain, 0, 1)) * (grain < .07 ? .25 : 1);
}
