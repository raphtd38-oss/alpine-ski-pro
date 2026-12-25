import { AIRBORNE_M, raceLineControls } from "./race-line-driver";
import { clamp, type Controls, type Course, type SkierState } from "./types";

/** An arrow gives a side, not an angle. Taken as full lock it cut the turn
 * short and cost the skier half of his speed: the four courses could then be
 * finished only by tapping the arrow, and a player who simply held it through
 * the turn never did (docs/VITESSE_REELLE.md).
 *
 * The racer sets the edge himself, as racers do: as much as the turn to the next
 * gate asks for at this speed (race-line-driver.ts), never more than the player
 * gives. The player keeps what makes the run: which side, when to start the
 * turn, when to let go of it, and the speed. Pressed early, the turn cuts
 * inside; pressed late, it runs wide. Nothing turns without the player, and no
 * edge is ever set against him. It is the same with the brake held: full lock
 * then threw a careful player inside the gates, and he fell more often than one
 * who never brakes. */

/** Edge a pressed arrow always gives, even where the course asks for none
 * (share of full lock). */
export const LEAST_EDGE = .25;
/** An arrow held where the course does not ask for it has the last word: after
 * this time (s) the edge grows, up to full lock over the second one. */
export const PATIENCE_S = .6, GROWTH_S = .6;

export class EdgeDosage {
  private side = 0;
  /** Time (s) the arrow has been held without the course asking for the turn. */
  private alone = 0;
  reset() { this.side = 0; this.alone = 0; }
  apply(input: Controls, s: SkierState, course: Course, nextGate: number, dt: number): Controls {
    const side = Math.sign(input.steer);
    if (side !== this.side) { this.side = side; this.alone = 0; }
    if (!side || s.crashCause) return input;
    const asked = side * raceLineControls(s, course, nextGate).steer;
    if (asked > LEAST_EDGE) this.alone = Math.max(0, this.alone - dt);
    else if (s.height <= AIRBORNE_M) this.alone += dt;
    const own = LEAST_EDGE + (1 - LEAST_EDGE) * clamp((this.alone - PATIENCE_S) / GROWTH_S, 0, 1);
    return { ...input, steer: side * Math.min(Math.abs(input.steer), clamp(asked, own, 1)) };
  }
}
