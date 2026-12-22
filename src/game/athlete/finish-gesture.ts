import { clamp } from "../types";
import type { FinishMood } from "../finish-runout";
import { RAD } from "./anatomy";

/** Arm posture in the heading frame: flexion of the shoulder and elbow as in
 * LimbSample, sideways share of the upper arm and forearm, pole attitude. */
export interface ArmGesture { shoulder: number; elbow: number; out: number; fore: number; pole: number }
export interface FinishGesture {
  /** 0: the posture solved from the forces, 1: the gesture alone. */
  share: number;
  /** Added trunk flexion, head pitch (up is negative) and head turn. */
  flex: number; nod: number; look: number;
  /** Right arm first, as the legs of AthleteSample. */
  arms: [ArmGesture, ArmGesture];
}
const arm = (shoulder: number, elbow: number, out: number, fore: number, pole: number): ArmGesture =>
  ({ shoulder: shoulder * RAD, elbow: elbow * RAD, out, fore, pole: pole * RAD });

/**
 * What the racer does once stopped, reading the giant screen: arms up for the
 * best time, one arm for a good one, folded over the poles for a poor one,
 * catching breath in training. `t` is the time since the gesture began; the
 * joints stay inside the ranges of ANATOMICAL_RANGES (tests/finish-gesture).
 */
export function finishGesture(mood: FinishMood, share: number, look: number, t: number): FinishGesture {
  share = clamp(share, 0, 1);
  look = clamp(look, -55, 55) * RAD;
  // Hard breathing after the run, 40 breaths a minute, slowly settling.
  const breath = Math.sin(t * 4.2) * (1.6 + 1.4 * Math.exp(-t / 6)) * RAD;
  if (mood === "leader") {
    // Both arms thrown up, shaken three times, then held high.
    const shake = Math.sin(t * 9.5) * 11 * Math.exp(-t / 2.4);
    const up = arm(146 + shake, 24 - shake * .5, .44, .30, 205);
    return { share, flex: -7 * RAD + breath, nod: -16 * RAD, look: look * .8, arms: [up, { ...up, shoulder: up.shoulder - shake * .3 * RAD }] };
  }
  if (mood === "satisfied") {
    const wave = Math.sin(t * 5.2) * .16;
    return { share, flex: -3 * RAD + breath, nod: -8 * RAD, look,
      arms: [arm(138, 30, .40, .26 + wave, 200), arm(24, 42, .30, .10, 32)] };
  }
  if (mood === "disappointed") {
    // Head shaken slowly, then hanging: both hands on the planted poles.
    const no = Math.sin(t * 3.1) * 13 * Math.exp(-t / 3) * RAD;
    const rest = arm(48, 34, .30, .06, 14);
    return { share, flex: 17 * RAD + breath * 1.5, nod: 24 * RAD, look: look * .25 + no, arms: [rest, rest] };
  }
  const calm = arm(30, 46, .32, .10, 24);
  return { share, flex: 5 * RAD + breath * 1.3, nod: -3 * RAD, look, arms: [calm, calm] };
}
