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

/** What stands on the snow: a rectangle of half sizes `wide`, along its front, and `deep`,
 * its front turned to `yaw` as a stand is, its floor at `level`. */
export interface Plot { u: number; v: number; yaw: number; wide: number; deep: number; level: number }
/** Half sizes (m) of the tents, of the timekeepers' cabin, of the stage of the best time and of the cameras' tower. */
export const TENT_HALF = 2.6, CABIN = { wide: 3.03, deep: 1.22, floor: .42, window: 1.17 } as const,
  STAGE = { wide: 3.2, deep: 1.5, floor: .30 } as const, TOWER = { half: 1.1, deck: 3.6 } as const;
/** The towers of the arch, from the axis: past the mats. Their foam, and where the arch hangs over the highest snow of the line. */
export const ARCH = { beside: 2.05, foam: .62, clear: 4.7, height: 1.75 } as const;
/** How steep the snow that was banked up for a level floor falls away, and how far it goes on level round that floor. */
const BANKED = .78;
export const SHOULDER_M = .45;
/** From a point to a plot: how far outside of its rectangle, 0 within it (m). */
export function beside(p: Plot, u: number, v: number, wide = p.wide, deep = p.deep) {
  const c = Math.cos(p.yaw), s = Math.sin(p.yaw), du = u - p.u, dv = v - p.v;
  return Math.hypot(Math.max(0, Math.abs(c * du - s * dv) - wide), Math.max(0, Math.abs(s * du + c * dv) - deep));
}
/** A point of a plot in the layout: `x` along its front, to the right of who faces it, `z` out of its front. */
export const onPlot = (p: { u: number; v: number; yaw: number }, x: number, z: number): [number, number] =>
  [p.u + Math.cos(p.yaw) * x + Math.sin(p.yaw) * z, p.v - Math.sin(p.yaw) * x + Math.cos(p.yaw) * z];
/** Height of the snow banked up round a plot. */
export function banked(p: Plot, u: number, v: number) {
  const d = beside(p, u, v, p.wide + SHOULDER_M, p.deep + SHOULDER_M);
  return p.level - BANKED * (Math.hypot(d, .16) - .16);
}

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
  /** Level with the highest snow under it, up to `more` metres round it. */
  const level = (u: number, v: number, yaw: number, wide: number, deep: number, floor = 0, more = .5): Plot => {
    let top = -Infinity;
    for (let i = -4; i <= 4; i++) for (let j = -4; j <= 4; j++) top = Math.max(top, ground(...onPlot({ u, v, yaw }, (wide + more) * i / 4, (deep + more) * j / 4)));
    return { u, v, yaw, wide, deep, level: top + .03 + floor };
  };
  // Tents behind the mats, opposite the stand, in line with them.
  const tentSide = -standSide;
  const tents = [14, 21, 28, 35, 42].filter(v => v < end - 14).map(v => {
    const slope = (lane(v + .5, tentSide) - lane(v - .5, tentSide)), l = Math.hypot(1, slope), out = [tentSide / l, -slope / l];
    return level(tentSide * lane(v, tentSide) + out[0] * 5.5, v + out[1] * 5.5, Math.atan2(-out[0], -out[1]), TENT_HALF, TENT_HALF, .09);
  });
  // The timekeepers look along the line, past the tower of the arch.
  const cabin = level(tentSide * (lane(0, tentSide) + 4.6), 2 - tentSide * CABIN.window, -tentSide * Math.PI / 2, CABIN.wide, CABIN.deep, CABIN.floor);
  const tower = level(standSide * (lane(-7, standSide) + 3), -7, Math.atan2(-standSide * .5, -1), TOWER.half, TOWER.half, TOWER.deck, 0);
  /** The fence at its closed end. */
  const closed = (u: number) => end - END_CURVE_M + END_CURVE_M * Math.sqrt(Math.max(0, 1 - (u / RUNOUT_HALF_M) ** 2));
  // The best racer waits where the end of the runout is flattest, away from the screen.
  const deep = (p: Plot) => Math.max(...[-1, 0, 1].flatMap(x => [-1, 0, 1].map(z => p.level - ground(...onPlot(p, x * p.wide, z * p.deep)))));
  const corner = Array.from({ length: 11 }, (_, k) => standSide * (8 + k)).map(u => {
    const turn = Math.atan(closed(u + .5) - closed(u - .5)), out = STAGE.deep + .6;
    return level(u + Math.sin(turn) * out, closed(u) - Math.cos(turn) * out, Math.atan2(Math.sin(turn), -Math.cos(turn)), STAGE.wide, STAGE.deep, STAGE.floor);
  }).reduce((best, p) => deep(p) < deep(best) - .02 ? p : best);
  const archTowers = [-1, 1].map(k => level(k * (line.half + ARCH.beside), 0, 0, ARCH.foam, ARCH.foam, 0, 0));
  const screenFacing = Math.atan2(-screen.u, end * .4 - screen.v);
  /** Floors for which snow was banked up: their own snow lies `floor` lower. */
  const pads: Plot[] = [...tents.map(p => ({ ...p, level: p.level - .09 })), { ...cabin, level: cabin.level - CABIN.floor }, { ...corner, level: corner.level - STAGE.floor }];
  /** The snow, with what was banked up. Behind the mats it goes no further than their foam. */
  const snow = (u: number, v: number) => {
    let top = ground(u, v);
    const inside = v > -FUNNEL_M && Math.abs(u) < lane(v, Math.sign(u) || 1) + .3 && v < closed(u);
    pads.forEach((p, k) => { if ((k === pads.length - 1) === inside) top = Math.max(top, banked(p, u, v)); });
    return top;
  };
  /** Whether nothing stands within `room` metres of a place, nor any banked snow. */
  const free = (u: number, v: number, room: number) =>
    snow(u, v) < ground(u, v) + .03 && [...tents, cabin, tower, corner, ...archTowers].every(p => beside(p, u, v) > room);
  return { line, end, ground, lane, barrier, closed, standSide, sideStand, endStand, screen, screenFacing,
    tents, cabin, tower, corner, archTowers, pads, snow, free };
}
export type FinishCompound = ReturnType<typeof layout>;
