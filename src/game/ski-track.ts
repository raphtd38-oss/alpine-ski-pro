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
/** The groove that stays is that of the boot, which presses about twice as much
 * as the ski does on average. */
const BOOT = 2;
/** Share of the thrown snow that stays along the groove, and that of the bank
 * that its height is of its width. */
const STAYS = .35, HEAP = .3;

/** What a ski leaves at this instant, if it is on the snow. */
export function cutOf(s: SnowTelemetry, ski: 0 | 1, snow: Pick<SnowSurface, "ice" | "depth"> = FIRM): Cut | undefined {
  const load = (ski ? s.normalForceRight : s.normalForceLeft) ?? 450, pace = Math.hypot(s.vx, s.vz);
  if (!(s.height <= .005) || !(pace > .8) || !(load > 15) || s.crashCause) return undefined;
  const { mass, side, yaw, splash } = thrownBySki(s, ski, snow), edge = Math.abs((ski ? s.edgeRight : s.edgeLeft) ?? s.edge ?? 0);
  const across = Math.abs(s.vx * Math.cos(yaw) - s.vz * Math.sin(yaw)), depth = BOOT * depthOf(load, snow), tilt = clamp(edge, .04, 1.1);
  const heap = Math.sqrt(STAYS * (mass + splash) / (DENSITY * pace) / (.5 * HEAP));
  return { side, depth, tilt, groove: Math.min(WAIST, Math.max(.012, depth / Math.tan(tilt))), swept: Math.min(LONGEST, EDGE * across / pace),
    bank: clamp(heap, .015, .3), high: HEAP * clamp(heap, .015, .3), crumbs: clamp((mass + splash) / pace / .25, 0, 1) };
}

export type HeightAt = (x: number, z: number) => number;
/** Points of the snow across a track, from the side the ski leans to: where they
 * are (m), how high over the piste (m: a groove is under it) and how much they
 * hide of it. */
export interface Row { at: number[]; high: number[]; cover: number[] }
/** Points across a track: its relief, then two that bear the crumbs beside it. */
export const RELIEF = 10, ACROSS = RELIEF + 2;
/** Width (m) over which a track fades into the piste. */
const FADE = .02;

export function rowOf({ depth, tilt, groove, swept, bank, high, crumbs }: Cut): Row {
  // The side wall of the ski cuts its groove square to its base; the band it
  // sweeps is scraped less deep than the groove of its tail.
  const wall = clamp(depth * Math.tan(tilt), .004, .04), floor = .4 * depth * clamp(swept / .05, 0, 1), rest = Math.max(0, depth - groove * Math.tan(tilt)), end = groove + .006 + bank;
  return { at: [-swept - wall - FADE, -swept - wall, -swept - .3 * wall, -.3 * wall, 0, groove, groove + .006, groove + .006 + .4 * bank, end, end + FADE, groove + .3 * bank, end + .15 + .7 * crumbs],
    high: [0, 0, -floor, -floor, -depth, -rest, 0, high, 0, 0, 0, 0], cover: [0, 1, 1, 1, 1, 1, 1, 1, .6, 0, crumbs, 0] };
}
/** The trace of a fallen racer who slides, `width` metres across. */
export function slideRow(width: number): Row {
  const half = .5 * clamp(width, .25, 1.4);
  return { at: [-half - .2, -half - .13, -half - .08, -half, -half + .06, half - .06, half, half + .08, half + .13, half + .2, half, half + .9],
    high: [0, 0, .035, 0, -.02, -.02, 0, .035, 0, 0, 0, 0], cover: [0, .7, 1, .9, .8, .8, .9, 1, .7, 0, 1, 0] };
}
/** The line of a ski that goes on without its racer: half as wide as the least of
 * these traces, and shallow, for it weighs four kilos. */
export const strayRow = (({ at, high, cover }: Row): Row => ({ at: at.map(v => .5 * v), high: high.map(v => .3 * v), cover: cover.map(v => .7 * v) }))(slideRow(0));

/** How the snow leans at each point across a track (tangent, up towards +u). */
export function slopesOf({ at, high }: Row): number[] {
  return at.map((_, i) => i === 0 || i >= RELIEF - 1 ? 0 : clamp((high[i + 1] - high[i - 1]) / Math.max(.004, at[i + 1] - at[i - 1]), -1.3, 1.3));
}
/** Share of the sun that the relief of a track lets through to each of its
 * points. `aside`: part of the sun's direction across the track; `up`: over it. */
export function sunlitOf({ at, high }: Row, aside: number, up: number): number[] {
  const climb = up / Math.max(1e-3, Math.abs(aside)), towards = Math.sign(aside);
  return at.map((u, i) => {
    let hidden = 0;
    for (let j = 0; j < RELIEF && i < RELIEF; j++) { const far = (at[j] - u) * towards; if (far > 0) hidden = Math.max(hidden, high[j] - high[i] - far * climb); }
    return 1 - clamp(hidden / .006, 0, 1);
  });
}
