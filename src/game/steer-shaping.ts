import { clamp, type Controls } from "./types";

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

const highSpeed = (speed: number) =>
  clamp(((Number.isFinite(speed) ? speed : 0) - SHAPING_SLOW_MS) / (SHAPING_FAST_MS - SHAPING_SLOW_MS), 0, 1);

export function digitalSteer(sign: number, held: number, speed: number): number {
  if (!sign) return 0;
  const start = TAP_START[0] + (TAP_START[1] - TAP_START[0]) * highSpeed(speed);
  return Math.sign(sign) * (start + (1 - start) * clamp(held / BUILD_SECONDS, 0, 1));
}

export function analogSteer(axis: number, speed: number): number {
  const x = clamp(Number.isFinite(axis) ? axis : 0, -1, 1);
  return Math.sign(x) * Math.abs(x) ** (1 + .7 * highSpeed(speed));
}

export class SteerShaper {
  private sign = 0;
  private held = 0;
  reset() { this.sign = 0; this.held = 0; }
  apply(c: Controls, analog: boolean, speed: number, dt: number): Controls {
    const raw = clamp(Number.isFinite(c.steer) ? c.steer : 0, -1, 1);
    if (analog) { this.reset(); return { ...c, steer: analogSteer(raw, speed) }; }
    const sign = Math.sign(raw);
    if (sign !== this.sign) { this.sign = sign; this.held = 0; }
    else if (sign) this.held += Math.max(0, Number.isFinite(dt) ? dt : 0);
    return { ...c, steer: digitalSteer(sign, this.held, speed) * Math.abs(raw) };
  }
}
