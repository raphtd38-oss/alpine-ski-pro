import { EdgeDosage, expected } from "./edge-dosage";
import { FOR_A_PLAYER, raceLineControls } from "./race-line-driver";
import { SteerShaper } from "./steer-shaping";
import type { Controls, Course, Discipline, SkierState } from "./types";

/** How fast the arrows move the edge command (full lock per second of race):
 * a press or a change of side builds it over a few hundredths of a second. */
export const ARROW_RATE = 12;
/** The same in slalom, where a whole turn lasts less than a second. */
export const SLALOM_ARROW_RATE = 25;

/** Command eased toward its target at a bounded rate. It always gets there. */
export class SteerEase {
  private value = 0;
  reset() { this.value = 0; }
  apply(target: number, rate: number, dt: number, direct = false): number {
    if (!(dt > 0)) return this.value;
    // With direct keys, release the previous edge faster on explicit
    // countersteer. Spend only the remaining fraction of the tick loading
    // the other side. The body and snow still limit actual force transfer.
    if (direct && this.value * target < 0) {
      // Cap release at the existing slalom rate (25 ms from full lock).
      const release = Math.min(40, rate * 3);
      const duration = Math.min(dt, Math.abs(this.value) / release);
      this.value -= Math.sign(this.value) * release * duration;
      dt -= duration;
    }
    const step = rate * dt;
    this.value += Math.max(-step, Math.min(step, target - this.value));
    return this.value;
  }
}

/** Who sets the edge: the racer, as much as the turn needs (edge-dosage.ts), or
 * the player, for whom a pressed arrow is then full lock. */
export type EdgeControl = "racer" | "player" | "manual";

/** From what the player presses to the edge the athlete sets, one 120 Hz step at
 * a time. The game and the simulated players of the tests both go through it. */
export class PlayerSteer {
  private readonly shaper = new SteerShaper();
  private readonly dosage: EdgeDosage;
  private readonly ease = new SteerEase();
  /** `margin`: how much of what his skis hold the racer counts on; by default
   * the share the game keeps for a player on each course. */
  constructor(private readonly margin?: number) { this.dosage = new EdgeDosage(margin); }
  reset() { this.shaper.reset(); this.dosage.reset(); this.ease.reset(); }
  /** `analog`: the command comes from a stick or the mouse. */
  apply(input: Controls, analog: boolean, edge: EdgeControl, s: SkierState, course: Course, nextGate: number, dt: number, discipline: Discipline): Controls {
    let c = this.shaper.apply(input, analog, Math.hypot(s.vx, s.vz), dt, discipline);
    // The shaping starts an arrow below full lock: there is nothing to soften
    // when the racer doses it.
    if (edge === "racer") c = this.dosage.apply(analog ? c : input, s, course, nextGate, dt);
    // Direct mode retains course anticipation. In manual mode use only
    // the shaper’s forecast of held keys. In direct mode the athlete turns
    // his skis across when he comes too fast, and leans before the turn begins.
    else if (edge === "player" && !s.crashCause) {
      const racer = raceLineControls(s, course, nextGate, this.margin ?? FOR_A_PLAYER[course.id]);
      c = { ...c, check: racer.check, ahead: expected(racer, s, course, c.steer) };
    }
    // Ask for early weight transfer only when the player is steering.
    // The leg controller still needs actual roll towards the requested side.
    if (edge !== "racer" && c.steer && !s.crashCause) c.transfer = c.steer;
    if (analog) {
      // A stick or mouse takes over completely. On returning to the keys,
      // never resume an old turn from before the device switch.
      this.ease.reset();
      return c;
    }
    return { ...c, steer: this.ease.apply(c.steer, discipline === "SL" ? SLALOM_ARROW_RATE : ARROW_RATE, dt, edge !== "racer") };
  }
}
