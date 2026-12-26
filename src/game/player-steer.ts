import { EdgeDosage } from "./edge-dosage";
import { SteerShaper } from "./steer-shaping";
import type { Controls, Course, Discipline, SkierState } from "./types";

/** How fast the arrows move the edge command (full lock per second of race):
 * a press or a change of side builds it over a few hundredths of a second. */
export const ARROW_RATE = 12;

/** Command eased toward its target at a bounded rate. It always gets there. */
export class SteerEase {
  private value = 0;
  reset() { this.value = 0; }
  apply(target: number, rate: number, dt: number): number {
    if (!(dt > 0)) return this.value;
    const step = rate * dt;
    this.value += Math.max(-step, Math.min(step, target - this.value));
    return this.value;
  }
}

/** Who sets the edge: the racer, as much as the turn needs (edge-dosage.ts), or
 * the player, for whom a pressed arrow is then full lock. */
export type EdgeControl = "racer" | "player";

/** From what the player presses to the edge the athlete sets, one 120 Hz step at
 * a time. The game and the simulated players of the tests both go through it. */
export class PlayerSteer {
  private readonly shaper = new SteerShaper();
  private readonly dosage = new EdgeDosage();
  private readonly ease = new SteerEase();
  reset() { this.shaper.reset(); this.dosage.reset(); this.ease.reset(); }
  /** `analog`: the command comes from a stick or the mouse. */
  apply(input: Controls, analog: boolean, edge: EdgeControl, s: SkierState, course: Course, nextGate: number, dt: number, discipline: Discipline): Controls {
    let c = this.shaper.apply(input, analog, Math.hypot(s.vx, s.vz), dt, discipline);
    // The shaping starts an arrow below full lock: there is nothing to soften
    // when the racer doses it.
    if (edge === "racer") c = this.dosage.apply(analog ? c : input, s, course, nextGate, dt);
    return analog ? c : { ...c, steer: this.ease.apply(c.steer, +((globalThis as any).process?.env?.ARATE ?? (discipline === "SL" ? 25 : ARROW_RATE)), dt) };
  }
}
