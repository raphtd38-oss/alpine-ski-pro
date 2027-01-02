import type { Frame } from "./types";

/* The slow motions of the replay (docs/TELEVISION.md): the television shows a
 * run at its own speed, and slows down for a fall, a jump, the turns where he
 * is pressed the hardest, and the line. */

export type Why = "fall" | "jump" | "turn" | "line";
/** A moment shown in slow motion, in seconds of the run. */
export interface Moment { from: number; to: number; why: Why }

/** Seconds of the run in a second of slow motion. */
export const SLOW = .3;
/** Seconds of the run over which the picture slows down, and as many over which it speeds up again. */
const EASE = .22;
/** Skis higher than this over the snow (m), for that long (s), make a jump. */
const AIR_M = .12, AIR_S = .45;
/** Seconds of the run from the end of a slow motion to the next one, at the least, and how many turns are shown. */
const APART = 7, TURNS = 3;
/** A turn is shown from this long before he is pressed the hardest until that long after (s). */
const BEFORE = .55, AFTER = .45;

/** `line`: z of the finish. `cuts`: where the picture goes from an operator to the next one (z): no slow motion there. */
export function slowMoments(frames: readonly Frame[], line: number, cuts: readonly number[] = []): Moment[] {
  const found: Moment[] = [], last = frames.length - 1;
  if (last < 2) return found;
  const crossing = frames.findIndex(f => f.z >= line), end = crossing < 0 ? frames[last].t : frames[crossing].t;
  const fall = frames.find(f => f.crashCause);
  if (fall) found.push({ from: fall.t - .5, to: fall.t + 1.6, why: "fall" });
  else if (crossing > 0) found.push({ from: end - .3, to: end + .25, why: "line" });
  const until = fall ? fall.t : end;
  const free = (from: number, to: number) => from > 5 && to < until - 1 && found.every(m => from > m.to + APART || to < m.from - APART);
  // The longest jump.
  let jump: Moment | undefined;
  for (let a = 0, b; a <= last; a = b + 1) {
    for (b = a; b <= last && frames[b].height > AIR_M; b++);
    if (b > a && frames[b - 1].t - frames[a].t > Math.max(AIR_S, jump ? jump.to - jump.from - .5 : 0) && free(frames[a].t - .15, frames[b - 1].t + .35))
      jump = { from: frames[a].t - .15, to: frames[b - 1].t + .35, why: "jump" };
  }
  if (jump) found.push(jump);
  // The turns where he is pressed the hardest, over a tenth of a second on each side.
  const press = frames.map((f, k) => { let sum = 0, n = 0; for (let j = Math.max(0, k - 3); j <= Math.min(last, k + 3); j++, n++) sum += Math.abs(frames[j].lateralAcceleration ?? 0); return sum / n; });
  const hardest = frames.map((_, k) => k).filter(k => press[k] > 4).sort((a, b) => press[b] - press[a]);
  let turns = 0;
  for (const k of hardest) {
    if (turns === TURNS) break;
    const { t } = frames[k], from = t - BEFORE, to = t + AFTER;
    if (!free(from, to)) continue;
    const near = frames.filter(f => f.t > from - EASE && f.t < to + EASE), a = near[0].z, b = near[near.length - 1].z;
    if (cuts.some(z => z > a && z < b)) continue;
    found.push({ from, to, why: "turn" });
    turns++;
  }
  return found.sort((a, b) => a.from - b.from);
}
/** The moment that the replay shows slowly at `t`. */
export const momentAt = (moments: readonly Moment[], t: number) => moments.find(m => t >= m.from - EASE && t <= m.to + EASE);
/** Seconds of the run in a second of the replay, `t` seconds after the start. */
export function replayPace(moments: readonly Moment[], t: number) {
  const m = momentAt(moments, t);
  if (!m) return 1;
  const k = Math.max(0, Math.min(1, Math.max(m.from - t, t - m.to) / EASE));
  return SLOW + (1 - SLOW) * k * k * (3 - 2 * k);
}
