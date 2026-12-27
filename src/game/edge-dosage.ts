import { AHEAD_STEP_S } from "./athlete/body-path";
import { AIRBORNE_M, FOR_A_PLAYER, GAP_LASTS_S, raceLineControls } from "./race-line-driver";
import { fullSteerAcceleration, steerResponse } from "./steer-response";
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
/** From this edge on (share of full lock) the course does ask for the turn, even
 * for a gentle one: the player who holds his arrow there gets the gentle turn. */
const ASKED_FOR = .1;
/** An arrow held where the course does not ask for it has the last word: after
 * this time (s) the edge grows, up to full lock over the second one. */
export const PATIENCE_S = .6, GROWTH_S = .6;
/** In slalom, where a turn lasts one second: the same times. An arrow held a
 * little too long at the end of a turn is not meant to go on turning, so the
 * racer first flattens his skis, to this share of full lock. */
export const SLALOM_PATIENCE_S = .3, LATE_EDGE = .05;

/** Once the arrow is let go, the racer finishes his turn: he takes his edge off
 * over this time (s), for as long as the course still turns that way. A player
 * lets go a tenth too soon as often as too late, and the skis went flat at once
 * in the middle of a slalom turn. */
export const FINISH_S = .2;

export class EdgeDosage {
  private side = 0;
  /** Time (s) the arrow has been held without the course asking for the turn. */
  private alone = 0;
  private wanted = false;
  /** Edge set by the last arrow, and time (s) since it was let go. */
  private set = 0; private free = FINISH_S;
  constructor(private readonly margin?: number) {}
  reset() { this.side = 0; this.alone = 0; this.wanted = false; this.set = 0; this.free = FINISH_S; }
  apply(input: Controls, s: SkierState, course: Course, nextGate: number, dt: number): Controls {
    const side = Math.sign(input.steer);
    if (side !== this.side) { this.side = side; this.alone = 0; this.wanted = false; }
    if (s.crashCause) return input;
    const racer = raceLineControls(s, course, nextGate, this.margin ?? FOR_A_PLAYER[course.id]);
    if (!side) {
      this.free = Math.min(FINISH_S, this.free + dt);
      const was = Math.sign(this.set), steer = was * clamp(was * racer.steer, 0, Math.abs(this.set) * (1 - this.free / FINISH_S));
      return { ...input, steer, ahead: expected(racer, s, course, steer) };
    }
    this.free = 0;
    const asked = side * racer.steer;
    if (asked > ASKED_FOR) { this.alone = Math.max(0, this.alone - dt); this.wanted = true; }
    else if (s.height <= AIRBORNE_M) this.alone += dt;
    const quick = course.id === "SL", patience = quick ? SLALOM_PATIENCE_S : PATIENCE_S, growth = quick ? SLALOM_PATIENCE_S : GROWTH_S;
    const least = quick && this.wanted ? LEAST_EDGE + (LATE_EDGE - LEAST_EDGE) * clamp(-asked / .4, 0, 1) : LEAST_EDGE;
    const own = least + (1 - least) * clamp((this.alone - patience) / growth, 0, 1);
    const steer = this.set = side * Math.min(Math.abs(input.steer), clamp(asked, own, 1));
    // Too fast for what comes, he sets his skis a little across his way in the
    // turn the player gives him, as racers do on a tight set.
    return { ...input, steer, check: racer.check, ahead: expected(racer, s, course, steer) };
  }
}

/** The turns the racer expects while the player steers him (Controls.ahead). He
 * knows the course: his body gets ready for the turn that is coming, as a
 * racer's does. What the player gives more or less than this turn asks for
 * counts too, less and less as time goes: a key that is late is about to come. */
export function expected(racer: Controls, s: SkierState, course: Course, steer: number) {
  const v = Math.hypot(s.vx, s.vz), snow = s.snowHold ?? 1, most = snow * fullSteerAcceleration(course.id, v);
  const gap = snow * (steerResponse(course.id, v, steer) - steerResponse(course.id, v, racer.steer));
  return racer.ahead?.map((a, k) => clamp(a + gap * Math.exp(-k * AHEAD_STEP_S / GAP_LASTS_S), -most, most));
}
