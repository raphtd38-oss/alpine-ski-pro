import type { Frame } from "./types";

/**
 * Running time gap to a reference run (the personal-best ghost) at the same
 * course station, like the "virtual leader" line of alpine TV coverage.
 *
 * The reference time at station z is the first crossing of z by the recorded
 * frames, linearly interpolated. A cursor makes each query O(1) amortised at
 * HUD rate; it restarts if the station decreases (restart, replay seek).
 */
export class LiveGap {
  private frames: readonly Frame[] = [];
  private cursor = 0;
  private lastZ = -Infinity;
  constructor(frames: readonly Frame[] = []) {
    this.reset(frames);
  }
  reset(frames: readonly Frame[]) {
    this.frames = frames;
    this.cursor = 0;
    this.lastZ = -Infinity;
  }
  get available() {
    return this.frames.length >= 2;
  }
  /** Seconds behind (+) or ahead (−) of the reference; undefined outside it. */
  gap(z: number, time: number): number | undefined {
    const f = this.frames;
    if (f.length < 2 || !Number.isFinite(z) || !Number.isFinite(time)) return undefined;
    if (z < this.lastZ) this.cursor = 0;
    this.lastZ = z;
    if (z < f[0].z) return undefined;
    while (this.cursor < f.length - 2 && f[this.cursor + 1].z < z) this.cursor++;
    const a = f[this.cursor], b = f[this.cursor + 1];
    if (z > b.z) return undefined;
    const u = (z - a.z) / Math.max(1e-9, b.z - a.z);
    return time - (a.t + Math.max(0, Math.min(1, u)) * (b.t - a.t));
  }
}
