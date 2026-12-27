import { courseCenterX, courseNet, courseNetX, terrainHeight } from "./course";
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
/** How steep it stands where it was cut away with shovels, and how far from the walls of the tent below. */
const CUT = 2.4;
export const CLEARED_M = .3;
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

/** The net or fence that holds a racer back: how far (x, z) is past it (m,
 * negative on the racers' side), on which side of the piste, and the way
 * straight out through it. Along the piste it is the safety net. From the top of
 * the funnel on it is the padded fence, as drawn: the nets of the piste went on
 * behind the line, where nothing shows, and racers fell against them in the
 * middle of the arena. */
export function safetyNet(x: number, z: number, course: Course) {
  if (!course.corridor || z <= course.length - FUNNEL_M - 5) return courseNet(x, z, course);
  const { line, lane, end } = finishCompound(course), u = x - line.x, v = z - line.z, side = u < 0 ? -1 : 1, straight = end - END_CURVE_M;
  if (v <= -FUNNEL_M) return courseNet(x, z, course);
  if (v < straight) {
    const opens = 2 * (lane(v + .25, side) - lane(v - .25, side)), l = Math.hypot(1, opens);
    return { edge: (Math.abs(u) - lane(v, side)) / l, side, nx: side / l, nz: -opens / l };
  }
  const a = u / RUNOUT_HALF_M, b = (v - straight) / END_CURVE_M, r = Math.max(1e-6, Math.hypot(a, b)), gx = a / (RUNOUT_HALF_M * r), gz = b / (END_CURVE_M * r), l = Math.max(1e-6, Math.hypot(gx, gz));
  return { edge: (r - 1) / l, side, nx: gx / l, nz: gz / l };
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
  /** On the racers' side of the fence, or no more than `past` metres behind it. */
  const amid = (u: number, v: number, past = 0) => v > -FUNNEL_M && Math.abs(u) < lane(v, Math.sign(u) || 1) + past && v < closed(Math.min(RUNOUT_HALF_M, Math.abs(u)));
  // The best racer waits at the edge of the runout, past the side stands, where the snow is flattest and hides the least from the public of the end.
  const deep = (p: Plot) => Math.max(...[-1, 0, 1].flatMap(x => [-1, 0, 1].map(z => p.level - ground(...onPlot(p, x * p.wide, z * p.deep)))));
  /** Share of its width that stands before the public of the end. */
  const hides = (p: Plot) => p.v < end - 9 ? 0 : endStand.reduce((sum, b) => sum + Math.max(0, Math.min(p.u + p.wide, b.u + STAND.width / 2) - Math.max(p.u - p.wide, b.u - STAND.width / 2)), 0) / (2 * p.wide);
  const path = barrier(1);
  /** A place `off` metres in front of the fence, at the metre `k` of its path, turned away from it. */
  const edge = (k: number, off: number) => {
    const [a, b] = path[Math.max(0, k - 1)], [d, e] = path[Math.min(path.length - 1, k + 1)], l = Math.hypot(d - a, e - b), n = [(e - b) / l, (a - d) / l];
    return { u: path[k][0] + n[0] * off, v: path[k][1] + n[1] * off, yaw: Math.atan2(n[0], n[1]) };
  };
  const { corner, metre } = path.map((_, k) => k).filter(k => standSide * path[k][0] > 4 && path[k][1] > Math.min(56, end - 3)).map(k => {
    // Where the fence turns, farther from it: the corners of the stage stay clear of the mats.
    let off = STAGE.deep + .6;
    const clear = () => [-1, 1].every(x => { const [u, v] = onPlot(edge(k, off), x * (STAGE.wide + .2), -STAGE.deep - .45); return amid(u, v); });
    while (off < 6 && !clear()) off += .2;
    const { u, v, yaw } = edge(k, off), p = level(u, v, yaw, STAGE.wide, STAGE.deep, STAGE.floor);
    return { corner: p, metre: k, cost: deep(p) + .4 * hides(p) };
  }).reduce((best, one) => one.cost < best.cost - .02 ? one : best);
  /** The edge of the runout beside that stage, `along` metres from its middle, to the right of who faces it. */
  const besideStage = (along: number, off: number) => edge(Math.max(0, Math.min(path.length - 1, metre - Math.round(along))), off);
  const archTowers = [-1, 1].map(k => level(k * (line.half + ARCH.beside), 0, 0, ARCH.foam, ARCH.foam, 0, 0));
  /** What holds the stays of the arch: blocks behind the mats, uphill and downhill of each tower. The one that would cross
   * the timekeepers' window goes farther, over it. */
  const stays = [-1, 1].flatMap(k => [-3.4, k === tentSide ? 6.2 : 3.4].map(v => level(k * Math.max(line.half + ARCH.beside + 1.7, lane(v, k) + 1), v, Math.sign(v) * .4, .6, .3, 0, 0)));
  const screenFacing = Math.atan2(-screen.u, end * .4 - screen.v);
  /** Floors for which snow was banked up: their own snow lies `floor` lower. */
  const pads: Plot[] = [...tents.map(p => ({ ...p, level: p.level - .09 })), { ...cabin, level: cabin.level - CABIN.floor }, { ...corner, level: corner.level - STAGE.floor }];
  /** The snow banked up for one of them, and how high the shovels have left it beside the others: on a slope,
   * the bank of a tent would go into the tent below. */
  const cleared = (k: number, u: number, v: number) => pads.reduce((low, p, j) => j === k ? low : Math.min(low, p.level - .04 + CUT * Math.max(0, beside(p, u, v) - CLEARED_M)), Infinity);
  const heap = (k: number, u: number, v: number) => Math.min(banked(pads[k], u, v), cleared(k, u, v));
  /** The snow, with what was banked up. Behind the mats it goes no further than their foam. */
  const snow = (u: number, v: number) => {
    let top = ground(u, v);
    pads.forEach((_, k) => { if (k === pads.length - 1 ? amid(u, v) : !amid(u, v, .3)) top = Math.max(top, heap(k, u, v)); });
    return top;
  };
  /** Whether nothing stands within `room` metres of a place, nor any banked snow. */
  const free = (u: number, v: number, room: number) =>
    snow(u, v) < ground(u, v) + .03 && [...tents, cabin, tower, corner, ...archTowers, ...stays].every(p => beside(p, u, v) > room);
  return { line, end, ground, lane, barrier, amid, heap, cleared, standSide, sideStand, endStand, screen, screenFacing,
    tents, cabin, tower, corner, besideStage, archTowers, stays, pads, snow, free };
}
export type FinishCompound = ReturnType<typeof layout>;
