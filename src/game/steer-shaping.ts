import { clamp, type Controls, type Discipline } from "./types";
import { PIVOT_STEER } from "./athlete/dynamics";

/** Speed-dependent steering sensitivity at the human-input boundary.
 *
 * It reads only the player's own input and the skier's speed: no gate, line
 * or terrain knowledge, and no steering of its own (not an assistance).
 *
 * Keys, d-pad and touch give 0 or ±1. The edge command starts at a fraction
 * of full lock on the first frame of a press and builds to full lock while
 * the key is held, so a tap is a small correction and a held key the full
 * edge. The start fraction falls with speed, where a full-lock tap would
 * over-edge the ski. A reversal restarts from the start fraction of the new
 * side, so left-right-left stays immediate. Sticks get a response curve that
 * flattens the centre at speed for the same reason. */
export const SHAPING_SLOW_MS = 8, SHAPING_FAST_MS = 20;
/** Fraction of full lock on the first frame of a press, slow → fast. */
export const TAP_START = [.72, .48] as const;
/** Seconds from the start fraction to full lock while a key is held. */
export const BUILD_SECONDS = .1;
/** The same in super-G and downhill. A key at full lock turns the skier by 40 to
 * 50° a second there; within 0.1 s it was all or nothing, and by the time the
 * player saw the turn he had overshot. Built up over this time, a tap corrects
 * and a held key still gives the full edge (docs/APPUI_CONTINU.md). */
export const SPEED_BUILD_SECONDS = .6;
/** Slalom and giant slalom, brake and arrow key together. A key is worth full lock, and
 * braking at full lock pivots the skis across the travel at about 100°/s: a
 * short press already overshot the gate, which no player could take back in
 * time. The press is first an ordinary braked turn, just short of the pivot;
 * holding both keys this long (s) asks for the pivot, which then builds up.
 * The super-G and the downhill keep the immediate pivot: it changes nothing
 * for their players in super-G, and it helps them in downhill
 * (docs/CHANGEMENT_DE_CARRE.md). In slalom only a brake already held when
 * the arrow goes down waits: a stab of the brake pivots at once
 * (docs/SLALOM_CLAVIER.md). */
export const PIVOT_HOLD_SECONDS = .4;
const PIVOT_BUILD_SECONDS = .15, BRAKED_TURN = PIVOT_STEER[0] - .02;

const highSpeed = (speed: number) =>
  clamp(((Number.isFinite(speed) ? speed : 0) - SHAPING_SLOW_MS) / (SHAPING_FAST_MS - SHAPING_SLOW_MS), 0, 1);

export function digitalSteer(sign: number, held: number, speed: number, build = BUILD_SECONDS): number {
  if (!sign) return 0;
  const start = TAP_START[0] + (TAP_START[1] - TAP_START[0]) * highSpeed(speed);
  return Math.sign(sign) * (start + (1 - start) * clamp(held / build, 0, 1));
}

export function analogSteer(axis: number, speed: number): number {
  const x = clamp(Number.isFinite(axis) ? axis : 0, -1, 1);
  return Math.sign(x) * Math.abs(x) ** (1 + .7 * highSpeed(speed));
}

/** The axis that gives this steer: what a player used to the stick puts in. */
export const analogAxis = (steer: number, speed: number) => Math.sign(steer) * Math.abs(steer) ** (1 / (1 + .7 * highSpeed(speed)));

export class SteerShaper {
  private sign = 0;
  private held = 0;
  private braked = 0;
  private brakeWas = false;
  private stab = false;
  reset() { this.sign = 0; this.held = 0; this.braked = 0; this.brakeWas = false; this.stab = false; }
  apply(c: Controls, analog: boolean, speed: number, dt: number, discipline?: Discipline): Controls {
    const raw = clamp(Number.isFinite(c.steer) ? c.steer : 0, -1, 1);
    if (analog) { this.reset(); return { ...c, steer: analogSteer(raw, speed) }; }
    const sign = Math.sign(raw), step = Math.max(0, Number.isFinite(dt) ? dt : 0);
    this.braked = c.brake && sign && sign === this.sign ? this.braked + step : 0;
    // Slalom: a brake pressed with the arrow or during the turn is a stab that
    // asks for the pivot; a brake already held when the arrow goes down only
    // checks the speed.
    if (c.brake && sign && !this.brakeWas) this.stab = true;
    else if (!c.brake || !sign || sign !== this.sign) this.stab = false;
    this.brakeWas = c.brake;
    if (sign !== this.sign) { this.sign = sign; this.held = 0; }
    else if (sign) this.held += step;
    // With the brake, the arrow asks for the pivot and keeps its immediate answer.
    const build = (discipline === "SG" || discipline === "DH") && !c.brake ? SPEED_BUILD_SECONDS : BUILD_SECONDS;
    const steer = digitalSteer(sign, this.held, speed, build) * Math.abs(raw);
    if ((discipline !== "GS" && discipline !== "SL") || !c.brake || (discipline === "SL" && this.stab)) return { ...c, steer };
    const most = BRAKED_TURN + (1 - BRAKED_TURN) * clamp((this.braked - PIVOT_HOLD_SECONDS) / PIVOT_BUILD_SECONDS, 0, 1);
    return { ...c, steer: clamp(steer, -most, most) };
  }
}
