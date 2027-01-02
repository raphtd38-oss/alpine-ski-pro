import { AHEAD_STEP_S, LOOKS } from "./athlete/body-path";
import { steerResponse } from "./steer-response";
import { clamp, type Controls, type Discipline } from "./types";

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
/** The same in super-G and downhill. A key at full lock turns the skier by 30 to
 * 45° a second there; within 0.1 s it was all or nothing, and by the time the
 * player saw the turn he had overshot. Built up over this time, a tap corrects
 * and a held key still gives the full edge (docs/APPUI_CONTINU.md). */
export const SPEED_BUILD_SECONDS = .5;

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
  reset() { this.sign = 0; this.held = 0; }
  apply(c: Controls, analog: boolean, speed: number, dt: number, discipline?: Discipline): Controls {
    const raw = clamp(Number.isFinite(c.steer) ? c.steer : 0, -1, 1);
    if (analog) { this.reset(); return { ...c, steer: analogSteer(raw, speed) }; }
    const sign = Math.sign(raw), step = Math.max(0, Number.isFinite(dt) ? dt : 0);
    if (sign !== this.sign) { this.sign = sign; this.held = 0; }
    else if (sign) this.held += step;
    const build = discipline === "SG" || discipline === "DH" ? SPEED_BUILD_SECONDS : BUILD_SECONDS;
    const at = (later: number) => digitalSteer(sign, this.held + later, speed, build) * Math.abs(raw);
    if (!discipline) return { ...c, steer: at(0) };
    // A held key goes on building the edge: the racer's body gets ready for it.
    return { ...c, steer: at(0), ahead: Array.from({ length: LOOKS + 1 }, (_, k) => steerResponse(discipline, speed, at(k * AHEAD_STEP_S))) };
  }
}
