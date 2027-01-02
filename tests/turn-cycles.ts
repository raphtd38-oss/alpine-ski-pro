// The turns of a run, told as Gilgien et al. (2018) told those of World Cup
// races: the way of the centre of mass, a turn from one change of side to the
// next, and the force of the snow over the weight of the racer.
import { BODY_SHARE, TOTAL_MASS } from "../src/game/athlete/dynamics";
import { FIXED_DT } from "../src/game/physics";
import type { Discipline } from "../src/game/types";
import { drawnRun, type Player } from "./drawn-run";

const G = 9.81;
/** Radius (m) under which they count a racer as turning. */
const TURNING_M = 125;
/** A turn lasts longer (s) and turns harder (g) than a swerve. */
const LEAST_S = .25, LEAST_G = .35;

const mean = (a: readonly number[]) => a.reduce((x, y) => x + y, 0) / a.length;
export const median = (a: readonly number[]) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];
/** Mean of the `n` values around each one. */
function smooth(a: readonly number[], n: number) {
  const half = n >> 1, sum = [0]; for (const v of a) sum.push(sum[sum.length - 1] + v);
  return a.map((_, i) => { const from = Math.max(0, i - half), to = Math.min(a.length, i + half + 1); return (sum[to] - sum[from]) / (to - from); });
}
const slope = (a: readonly number[]) => a.map((_, i) => { const from = Math.max(0, i - 1), to = Math.min(a.length - 1, i + 1); return (a[to] - a[from]) / ((to - from) * FIXED_DT); });

export interface Turns {
  time: number;
  /** Force of the snow (body weights): over the run, and by tenth of a turn, mean of all the turns. */
  median: number; tenths: number[];
  /** Turns of the run: how many, their mean time (s), and the share of the run spent turning. */
  count: number; cycle: number; turning: number;
}
/** The run of the reference racer, or of another player, on a course already loaded. */
export function turnsOf(id: Discipline, player?: Player): Turns {
  const x: number[] = [], z: number[] = [], force: number[] = [];
  const race = drawnRun(id, (_, __, ___, s) => {
    const m = s.mechanics!; let fx = 0, fy = 0, fz = 0;
    for (const ski of m.skis) for (const c of ski.contacts) { fx += c.fx; fy += c.fy; fz += c.fz; }
    x.push(s.x + BODY_SHARE * (m.sway?.x ?? 0)); z.push(s.z + BODY_SHARE * (m.sway?.z ?? 0));
    force.push(Math.hypot(fx, fy, fz) / (TOTAL_MASS * G));
  }, { stride: 1, player });
  const vx = smooth(slope(x), 13), vz = smooth(slope(z), 13), way: number[] = [];
  vx.forEach((v, i) => { const a = Math.atan2(v, vz[i]); way.push(i ? way[i - 1] + Math.atan2(Math.sin(a - way[i - 1]), Math.cos(a - way[i - 1])) : a); });
  const rate = smooth(slope(way), 13), speed = vx.map((v, i) => Math.hypot(v, vz[i])), side = smooth(rate.map((r, i) => r * speed[i] / G), 25);
  const under = speed.map(v => v > 5), changes = side.flatMap((s, i) => i && Math.sign(s) !== Math.sign(side[i - 1]) ? [i] : []);
  const turns = changes.slice(1).map((to, k) => [changes[k], to]).filter(([from, to]) =>
    under[from] && (to - from) * FIXED_DT >= LEAST_S && Math.max(...side.slice(from, to).map(Math.abs)) >= LEAST_G);
  const run = force.map((_, i) => i).filter(i => under[i]);
  return {
    time: race.time, median: median(run.map(i => force[i])), count: turns.length, cycle: mean(turns.map(([from, to]) => (to - from) * FIXED_DT)),
    turning: mean(run.map(i => speed[i] / Math.max(1e-4, Math.abs(rate[i])) < TURNING_M ? 1 : 0)),
    tenths: Array.from({ length: 10 }, (_, k) => mean(turns.map(([from, to]) => mean(force.slice(Math.floor(from + (to - from) * k / 10), Math.floor(from + (to - from) * (k + 1) / 10)))))),
  };
}
