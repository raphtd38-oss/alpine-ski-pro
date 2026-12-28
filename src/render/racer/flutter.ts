import { RUNNING_FRACTION, type RaceEquipment } from "../../game/athlete/ski";
import { clamp } from "../../game/types";
import type { Point } from "../../game/snow-throw";

/* The two free ends of a ski beat as it runs over the small bumps of a piste
 * (docs/POSITION_DE_VITESSE.md). Ahead of the boot, and behind it, the ski is a
 * blade held at one end: a bump that goes by faster than the blade and the
 * weight on it can follow throws it up, and it falls back. The faster and the
 * lighter the ski, the more it beats; on a loaded edge it keeps to the snow.
 *
 * Shown only: the forces of the turn come from the whole ski (dynamics.ts). So
 * it is worked out as he is drawn, picture after picture: a replay and a ghost,
 * which keep 30 pictures a second, could not hold beats as fast as these. */

/** One free end: how high it is over the smooth snow where the ski touches it
 * (m), how fast it goes up (m/s), and the bump under it (m). */
export interface FreeEnd { up: number; rate: number; bump: number }
/** Tail, then shovel, as the stations of a ski. */
export type FreeEnds = [FreeEnd, FreeEnd];
export const restingEnds = (): FreeEnds => [{ up: 0, rate: 0, bump: 0 }, { up: 0, rate: 0, bump: 0 }];

/** Times it beats in a second, for a ski of one metre: 16 for a giant-slalom
 * shovel. The shins of racers shake most between 10 and 20 Hz, skis chatter
 * between 15 and 25 (Spörri et al. 2017). The tail is a shorter blade. */
const BEATS = 60, TAIL = 1.35;
/** Share of the critical damping, mass that beats (kg), and share of the load
 * of the ski that presses an end on the snow. */
const DAMPED = .07, BLADE = .3, PRESSED = .02;
/** Size (m) of the bumps of a race piste, and height (m) of the highest: half
 * of the snow has none. A bump gives way under a slow ski and under a loaded
 * one: speed (m/s) at which two thirds of it hold, load (N) that halves it. The
 * tail finds what the rest of the ski has left of it. */
const BUMPS = [[1.1, .045], [.45, .010]] as const, HOLDS = 20, HALVES = 900, LEFT = .5;

/** A number from 0 to 1 for each square of the piste, always the same. */
function dice(x: number, z: number) {
  let n = Math.imul(x, 374761393) + Math.imul(z, 668265263) | 0;
  n = Math.imul(n ^ n >>> 13, 1274126177);
  return ((n ^ n >>> 16) >>> 0) / 4294967296;
}
/** Height (m) of the small bumps of the piste over its smooth snow. */
export function bumpAt(x: number, z: number) {
  let high = 0;
  for (const [size, most] of BUMPS) {
    const u = x / size, v = z / size, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, s = a * a * (3 - 2 * a), t = b * b * (3 - 2 * b);
    const n = Math.max(0, 2 * ((dice(i, j) * (1 - s) + dice(i + 1, j) * s) * (1 - t) + (dice(i, j + 1) * (1 - s) + dice(i + 1, j + 1) * s) * t) - 1);
    high += most * n * n * (3 - 2 * n);
  }
  return high;
}

/** Moves the ends of a ski by `h` seconds. `at`: where its tail and its shovel
 * touch the snow, `speed` (m/s), `load` (N) on it, none in the air; `soft`: from
 * 0 on a race piste to 1 in fresh snow, which gives way under them. */
export function beat(ends: FreeEnds, e: RaceEquipment, at: readonly { x: number; z: number }[], speed: number, load: number, soft: number, h: number) {
  const firm = (1 - .7 * soft) * (1 - Math.exp(-speed / HOLDS)) / (1 + (load / HALVES) ** 2);
  ends.forEach((end, i) => {
    const w = 2 * Math.PI * BEATS * (i ? 1 : TAIL) / e.length ** 2, bump = bumpAt(at[i].x, at[i].z) * firm * (i ? 1 : LEFT), rising = (bump - end.bump) / h;
    end.bump = bump;
    end.rate = (end.rate - h * w * w * (end.up + PRESSED * load / (BLADE * w * w))) / (1 + 2 * DAMPED * w * h);
    end.up += h * end.rate;
    if (load > 0 && end.up < bump) { end.up = bump; end.rate = Math.max(end.rate, Math.min(rising, 2)); }
  });
}

/** Where a blade starts to bend, as a share of half the ski. */
const HELD = .3;
/** Height (m) that the beat of its ends gives to a ski at a share of its half
 * length (-1 tail, 1 tip). */
export function beatAt(t: number, ends: readonly number[]) {
  const s = Math.max(0, (Math.abs(t) - HELD) / (RUNNING_FRACTION - HELD));
  return s * s * ends[t > 0 ? 1 : 0];
}

/** Longest step (s) of the beat, and how far (m) from its place a ski may be
 * found at the next picture before it starts again at rest: a replay that is
 * wound on. */
const STEP = 1 / 360, LOST = 6;
/** The two skis of a racer, right then left, beating from picture to picture. */
export class BeatingSkis {
  readonly ends = [restingEnds(), restingEnds()];
  private at?: [Point, Point][];
  /** The skis are now there, tail then tip, `dt` seconds of race later, with
   * these loads (N) on them: none in the air, or when he has fallen. */
  move(e: RaceEquipment, at: [Point, Point][], loads: readonly (number | undefined)[], dt: number, soft = 0) {
    const from = this.at; this.at = at;
    if (!from || Math.hypot(at[0][1].x - from[0][1].x, at[0][1].z - from[0][1].z) > LOST) { this.ends.forEach(pair => pair.forEach(end => Object.assign(end, { up: 0, rate: 0, bump: 0 }))); return; }
    if (dt <= 0) return;
    const steps = Math.ceil(dt / STEP - 1e-6);
    at.forEach((ski, i) => {
      const speed = Math.hypot(ski[1].x - from[i][1].x, ski[1].z - from[i][1].z) / dt;
      for (let k = 1; k <= steps; k++) beat(this.ends[i], e, ski.map((p, j) => { const q = from[i][j], u = k / steps; return { x: q.x + (p.x - q.x) * u, z: q.z + (p.z - q.z) * u }; }), speed, clamp(loads[i] ?? 0, 0, 6000), soft, dt / steps);
    });
  }
  /** Height (m) of the tail and of the shovel of a ski over the smooth snow. */
  flap(i: number) { return this.ends[i].map(end => end.up); }
}
