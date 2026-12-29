import type { SkierState } from "./types";

/** Percentage of normal impulse over the last 8 physics steps (67 ms).
 * Use the skier's own left (+X facing downhill) and right (-X), even
 * with a different camera. Do not mix the landing with the last turn. */
const WINDOW = 8;
export type SkiLoads = { left: number; right: number; newtons: number } | "air" | "unloaded";
export class SkiLoadMeter {
  private left = new Float64Array(WINDOW);
  private right = new Float64Array(WINDOW);
  private next = 0;
  private count = 0;
  private empty?: "air" | "unloaded";

  reset() {
    this.next = this.count = 0;
    this.empty = undefined;
  }

  sample({ normalForceRight: left, normalForceLeft: right, height }:
    Pick<SkierState, "normalForceLeft" | "normalForceRight" | "height">) {
    // Same support threshold as the leg controller.
    if (!(left + right > 15)) {
      this.reset();
      this.empty = height > .1 ? "air" : "unloaded";
      return;
    }
    this.left[this.next] = left;
    this.right[this.next] = right;
    this.next = (this.next + 1) % WINDOW;
    this.count = Math.min(this.count + 1, WINDOW);
  }

  read(): SkiLoads | undefined {
    if (!this.count) return this.empty;
    let left = 0, right = 0;
    for (let i = 0; i < this.count; i++) {
      left += this.left[i];
      right += this.right[i];
    }
    const percent = Math.round(100 * left / (left + right));
    return { left: percent, right: 100 - percent, newtons: Math.round((left + right) / this.count) };
  }
}
