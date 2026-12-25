import { courseCenterX, courseNetX, terrainHeight } from "./course";
import { finishGeometry } from "./finish-timing";
import type { Course, Discipline } from "./types";
import { activeVenetoTerrain } from "./veneto-terrain";

/**
 * Layout of the finish area, in metres from the middle of the finish line:
 * u across the piste, v down the hill. Pure geometry, shared by the scenery,
 * the skier's look at the scoreboard and the tests.
 *
 * The padded fence closes the runout further than any skier slides after the
 * line (measured with the runout solver, tests/finish-compound.test.ts).
 */
export const RUNOUT_LENGTH_M: Record<Discipline, number> = { SG: 88, GS: 64, SL: 54, DH: 82 };
/** Where the padded fence starts, uphill of the line. */
export const FUNNEL_M = 40;
/** Half-width of the runout past the line. */
export const RUNOUT_HALF_M = 30;
/** Radius of the closed end, along the hill. */
const END_CURVE_M = 13;

const smooth = (t: number) => { const k = Math.min(1, Math.max(0, t)); return k * k * (3 - 2 * k); };

/** The same line with points every `step` metres along it: the panels keep
 * their length where the fence opens quickly towards distant nets. */
function evenly(points: [number, number][], step: number) {
  const out: [number, number][] = [points[0]];
  let rest = step;
  for (let k = 1; k < points.length; k++) {
    const [a, b] = points[k - 1], [c, d] = points[k], length = Math.hypot(c - a, d - b);
    let at = rest;
    for (; at <= length; at += step) out.push([a + (c - a) * at / length, b + (d - b) * at / length]);
    rest = at - length;
  }
  if (rest < step * .7) out.push(points[points.length - 1]);
  return out;
}

export interface StandBlock {
  u: number; v: number;
  /** Direction the public looks, radians: 0 = down the hill, PI = up the hill. */
  facing: number;
  /** Height of the first row's floor. */
  level: number;
  /** Longest scaffold leg needed, metres. */
  drop: number;
}
export const STAND = { width: 13.4, rows: 9, rowDepth: .82, rowRise: .42 } as const;

const cache = new WeakMap<Course, { terrain: unknown; length: number; value: FinishCompound }>();
/** Cached: the layout samples the ground a few hundred times. */
export function finishCompound(course: Course): FinishCompound {
  const terrain = activeVenetoTerrain(), cached = cache.get(course);
  if (cached && cached.terrain === terrain && cached.length === course.length) return cached.value;
  const value = layout(course);
  cache.set(course, { terrain, length: course.length, value });
  return value;
}
function layout(course: Course) {
  const line = finishGeometry(course), end = RUNOUT_LENGTH_M[course.id as Discipline];
  const ground = (u: number, v: number) => terrainHeight(line.x + u, line.z + v, course);
  // Where the safety nets of the piste stop, seen from the finish axis.
  const top = line.z - FUNNEL_M;
  const netAtFunnel = [-1, 1].map(side =>
    side * (courseCenterX(top, course) - line.x) + courseNetX(top, side, course));

  /** Distance of the padded fence from the axis, on one side. */
  const lane = (v: number, side: number) => {
    const atLine = line.half + .75;
    if (v >= 0) return atLine + (RUNOUT_HALF_M - atLine) * smooth(v / 42);
    return atLine + (Math.max(atLine + 6, netAtFunnel[side < 0 ? 0 : 1]) - atLine) * Math.pow(Math.min(1, -v / FUNNEL_M), 1.35);
  };
  /** The fence as one line: down one side, round the end, up the other. */
  const barrier = (step = 1.5) => {
    const points: [number, number][] = [], straight = end - END_CURVE_M;
    for (let v = -FUNNEL_M; v < straight; v += step) points.push([-lane(v, -1), v]);
    const n = Math.ceil(Math.PI * (RUNOUT_HALF_M + END_CURVE_M) / 2 / step);
    for (let i = 0; i <= n; i++) {
      const a = Math.PI * i / n;
      points.push([-Math.cos(a) * RUNOUT_HALF_M, straight + Math.sin(a) * END_CURVE_M]);
    }
    for (let v = straight; v >= -FUNNEL_M; v -= step) points.push([lane(v, 1), v]);
    return evenly(points, step);
  };

  /** Lowest floor that keeps every row above the snow, and the leg length. */
  const block = (u: number, v: number, facing: number): StandBlock => {
    const fu = Math.sin(facing), fv = Math.cos(facing);
    let level = -Infinity, lowest = Infinity;
    for (let row = 0; row <= STAND.rows; row++)
      for (let k = -2; k <= 2; k++) {
        const s = k * STAND.width / 4, d = row * STAND.rowDepth;
        const h = ground(u - fu * d + fv * s, v - fv * d - fu * s);
        level = Math.max(level, h - row * STAND.rowRise);
        lowest = Math.min(lowest, h);
      }
    level += .55;
    return { u, v, facing, level, drop: level - lowest };
  };
  // The fence opens along them: the corner that is nearest to it leaves room to walk behind the mats.
  const alongSide = (side: number) => [13, 27.5, 42].map(v =>
    block(side * (Math.max(...[-.5, 0, .5].map(s => lane(v + s * STAND.width, side))) + 2.1), v, side > 0 ? -Math.PI / 2 : Math.PI / 2));
  const cost = (blocks: StandBlock[]) => Math.max(...blocks.map(b => b.drop));
  const left = alongSide(-1), right = alongSide(1);
  /** The side stand goes where the ground is flattest; tents go opposite. */
  const standSide = cost(left) <= cost(right) ? -1 : 1;
  const sideStand = standSide < 0 ? left : right;
  const endStand = [-1, 0, 1].map(k => block(standSide * (6 - k * 14.4), end + 4.2, Math.PI));
  /** Giant screen beside the end stand, turned to the line. */
  const screen = { u: -standSide * (RUNOUT_HALF_M + 2.5), v: end + 3, width: 10.4, height: 5.85 };
  return { line, end, ground, lane, barrier, standSide, sideStand, endStand, screen,
    screenFacing: Math.atan2(-screen.u, end * .4 - screen.v) };
}
export type FinishCompound = ReturnType<typeof layout>;
