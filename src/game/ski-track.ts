import { DENSITY, EDGE, depthOf, FIRM, thrownBySki, type SnowTelemetry } from "./snow-throw";
import type { SnowSurface } from "./surface";
import { clamp } from "./types";

/* What a racer leaves on the snow (docs/NEIGE_PROJETEE.md): the groove of the
 * running edge, the band that a ski swept as it slid, and the bank of snow it
 * pushed aside. Pure: laid on the piste by src/render/ski-tracks.ts. */

export interface Cut {
  /** Side the snow is pushed to: 1 towards the +X side of the ski. */
  side: -1 | 1;
  /** Depth of the groove (m) and slope of its floor (rad), down to the edge. */
  depth: number; tilt: number;
  /** Width of the groove (m), from the edge to the side the snow goes to, and
   * width swept on the other side, between the ways of the tail and the tip. */
  groove: number; swept: number;
  /** Bank of pushed snow: width and height (m). */
  bank: number; high: number;
  /** Crumbs that fall beside it, 0 to 1. */
  crumbs: number;
}
/** Width (m) of a race ski under the boot, and longest band it sweeps. */
const WAIST = .066, LONGEST = 1.8;
/** Share of the thrown snow that stays along the groove, and that of the bank
 * that its height is of its width. */
const STAYS = .35, HEAP = .3;

/** What a ski leaves at this instant, if it is on the snow. */
export function cutOf(s: SnowTelemetry, ski: 0 | 1, snow: Pick<SnowSurface, "ice" | "depth"> = FIRM): Cut | undefined {
  const load = (ski ? s.normalForceRight : s.normalForceLeft) ?? 450, pace = Math.hypot(s.vx, s.vz);
  if (!(s.height <= .005) || !(pace > .8) || !(load > 15) || s.crashCause) return undefined;
  const { mass, side, yaw, splash } = thrownBySki(s, ski, snow), edge = Math.abs((ski ? s.edgeRight : s.edgeLeft) ?? s.edge ?? 0);
  const across = Math.abs(s.vx * Math.cos(yaw) - s.vz * Math.sin(yaw)), depth = depthOf(load, snow), tilt = clamp(edge, .04, 1.1);
  const heap = Math.sqrt(STAYS * (mass + splash) / (DENSITY * pace) / (.5 * HEAP));
  return { side, depth, tilt, groove: Math.min(WAIST, Math.max(.012, depth / Math.tan(tilt))), swept: Math.min(LONGEST, EDGE * across / pace),
    bank: clamp(heap, .015, .3), high: HEAP * clamp(heap, .015, .3), crumbs: clamp((mass + splash) / pace / .25, 0, 1) };
}

export type HeightAt = (x: number, z: number) => number;
/** Points of the snow across a track, from the side the ski leans to: where
 * they are (m), how the snow leans there (rad, positive to the side the snow
 * goes to), and how much they hide of the piste; and height of the bank (m). */
export interface Row { at: number[]; lean: number[]; cover: number[]; high: number }
/** Points across a track. The last two bear the crumbs that fell beside it. */
export const ACROSS = 9;
/** Width (m) over which a track fades into the piste, and of its cut wall. */
const FADE = .025, WALL = .012;

export function rowOf(c: Cut): Row {
  const from = -c.swept, to = c.groove, end = to + c.bank, floor = -Math.min(.45, c.tilt) * c.groove / (c.groove + c.swept), wall = clamp(c.depth / WALL, .3, 1);
  return { at: [from - WALL - FADE, from - WALL, from, to, to + .35 * c.bank, to + .75 * c.bank, end + FADE, to + .2 * c.bank, end + .15 + .7 * c.crumbs],
    lean: [0, wall, floor, floor, -.55, .55, 0, .1, 0], cover: [0, 1, 1, 1, 1, 1, 0, c.crumbs, 0], high: c.high };
}
/** The trace of a fallen racer who slides, `width` metres across. */
export function slideRow(width: number): Row {
  const half = .5 * clamp(width, .25, 1.4);
  return { at: [-half - .14, -half - .05, -half, half, half + .05, half + .10, half + .16, half, half + .9], lean: [0, .45, -.15, .15, -.45, .45, 0, .1, 0], cover: [0, .9, .8, .8, .9, .9, 0, 1, 0], high: .03 };
}
