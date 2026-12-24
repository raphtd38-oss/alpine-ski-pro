/* Snow in the air (docs/NEIGE_PROJETEE.md): crumbs that fly like stones, grains
 * that the air slows down, and dust that hangs in it and drifts in the wake of
 * the racer. Pure: drawn by src/render/snow-spray.ts. */

export const CRUMB = 0, GRAIN = 1, DUST = 2;
export type Kind = typeof CRUMB | typeof GRAIN | typeof DUST;
export const KINDS: readonly Kind[] = [CRUMB, GRAIN, DUST];
interface Flight {
  /** Seconds in which the air takes most of its speed: it ends up falling at
   * 9.81 times that. */
  drag: number;
  /** Half size (m) at birth, least and most, and what the square root of a
   * second adds to it. */
  from: number; to: number; grows: number;
  /** Seconds it is seen, least and most. */
  short: number; long: number;
}
export const FLIGHTS: readonly Flight[] = [
  { drag: .9, from: .005, to: .020, grows: 0, short: .6, long: 1.4 },
  { drag: .3, from: .045, to: .10, grows: .20, short: .3, long: .8 },
  { drag: .075, from: .07, to: .15, grows: .34, short: .7, long: 2.1 },
];
/** Air that the racer drags along: share of his speed, and seconds it lasts. */
const WAKE = .2, WAKE_LASTS = .8;
const GRAVITY = 9.81;

/** The snow under a flake: height at a point, and slopes. */
export interface Patch { x: number; z: number; height: number; slopeX: number; slopeZ: number }

/** A bounded crowd of flakes, in flat arrays. */
export class SnowCloud {
  count = 0;
  readonly at: Float32Array; readonly speed: Float32Array;
  readonly age: Float32Array; readonly life: Float32Array; readonly size: Float32Array;
  /** A number from 0 to 1 of its own. */
  readonly seed: Float32Array;
  readonly kind: Uint8Array;
  /** Snow under each flake: height at x = z = 0, and slopes. */
  readonly plane: Float32Array;
  private readonly wake: Float32Array;

  constructor(readonly limit: number, private readonly random: () => number) {
    const three = () => new Float32Array(limit * 3), one = () => new Float32Array(limit);
    this.at = three(); this.speed = three(); this.plane = three(); this.wake = new Float32Array(limit * 2);
    this.age = one(); this.life = one(); this.size = one(); this.seed = one(); this.kind = new Uint8Array(limit);
  }
  clear() { this.count = 0; }
  /** Share of the crowd that may still come: the fuller, the fewer. */
  get room() { const full = this.count / this.limit; return 1 - full * full; }

  /** One more flake, `since` seconds after it left (x, y, z) at (vx, vy, vz).
   * The racer goes at (alongX, alongZ). */
  add(kind: Kind, x: number, y: number, z: number, vx: number, vy: number, vz: number, on: Patch, alongX: number, alongZ: number, since = 0) {
    if (this.count >= this.limit) return;
    const i = this.count++, a = i * 3, f = FLIGHTS[kind], { at, speed, plane } = this;
    at[a] = x; at[a + 1] = y; at[a + 2] = z; speed[a] = vx; speed[a + 1] = vy; speed[a + 2] = vz;
    plane[a] = on.height - on.slopeX * on.x - on.slopeZ * on.z; plane[a + 1] = on.slopeX; plane[a + 2] = on.slopeZ;
    this.wake[i * 2] = alongX * WAKE; this.wake[i * 2 + 1] = alongZ * WAKE;
    this.kind[i] = kind; this.age[i] = 0; this.seed[i] = this.random();
    this.life[i] = f.short + (f.long - f.short) * this.random(); this.size[i] = f.from + (f.to - f.from) * this.random() ** 2;
    if (since > 0) { const keeps = Math.exp(-since / f.drag); this.fly(i, since, keeps, f.drag * (1 - keeps), Math.exp(-since / WAKE_LASTS)); }
  }
  /** Height of a flake above the snow (m). */
  above(i: number) {
    const a = i * 3; return this.at[a + 1] - this.plane[a] - this.plane[a + 1] * this.at[a] - this.plane[a + 2] * this.at[a + 2];
  }
  /** Half size (m) it has now. */
  radius(i: number) { return this.size[i] + FLIGHTS[this.kind[i]].grows * Math.sqrt(this.age[i]); }

  step(dt: number) {
    if (!(dt > 0)) return;
    const keeps = FLIGHTS.map(f => Math.exp(-dt / f.drag)), glide = FLIGHTS.map((f, k) => f.drag * (1 - keeps[k])), calm = Math.exp(-dt / WAKE_LASTS);
    for (let i = this.count - 1; i >= 0; i--) {
      const kind = this.kind[i];
      this.fly(i, dt, keeps[kind], glide[kind], calm);
      if (this.age[i] >= this.life[i] || (kind !== DUST && this.above(i) < (kind === CRUMB ? 0 : -.6 * this.radius(i)))) this.drop(i);
    }
  }
  /** Exact flight in an air that slows it down, whatever the time step. */
  private fly(i: number, dt: number, keeps: number, glide: number, calm: number) {
    const a = i * 3, w = i * 2, { at, speed, wake } = this, fall = -GRAVITY * FLIGHTS[this.kind[i]].drag;
    const x = speed[a] - wake[w], y = speed[a + 1] - fall, z = speed[a + 2] - wake[w + 1];
    at[a] += wake[w] * dt + x * glide; at[a + 1] += fall * dt + y * glide; at[a + 2] += wake[w + 1] * dt + z * glide;
    speed[a] = wake[w] + x * keeps; speed[a + 1] = fall + y * keeps; speed[a + 2] = wake[w + 1] + z * keeps;
    wake[w] *= calm; wake[w + 1] *= calm; this.age[i] += dt;
    // Dust rolls on the snow instead of sinking into it.
    if (this.kind[i] === DUST) { const low = .25 * this.radius(i) - this.above(i); if (low > 0) { at[a + 1] += low; speed[a + 1] = Math.max(0, speed[a + 1]); } }
  }
  /** The last flake takes the place of one that is gone. */
  private drop(i: number) {
    const last = --this.count; if (i === last) return;
    for (const list of [this.at, this.speed, this.plane]) list.copyWithin(i * 3, last * 3, last * 3 + 3);
    this.wake.copyWithin(i * 2, last * 2, last * 2 + 2);
    for (const list of [this.age, this.life, this.size, this.seed, this.kind]) list[i] = list[last];
  }
}
