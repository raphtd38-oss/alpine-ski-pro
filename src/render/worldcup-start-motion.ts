/**
 * Procedural, original skeletal acting for the racer who waits behind the start.
 * Unlike the player's race rig this has no physics authority: no ski impulses,
 * timekeeping, start-gate motion, collisions or changes to replays. The staff
 * around them plays recorded gestures (start-human-actors.ts).
 *
 * Every channel is eased and retimed per performer, avoiding synchronous
 * mannequin sways. The 25-bone GLB is animated per joint in the compound.
 */
export interface WaitingAthletePose {
  pelvisY: number;
  pelvisRoll: number;
  hipPitch: number;
  kneePitch: number;
  anklePitch: number;
  spinePitch: number;
  spineRoll: number;
  chestYaw: number;
  neckYaw: number;
  headYaw: number;
  headPitch: number;
  leftShoulderPitch: number;
  rightShoulderPitch: number;
  leftShoulderRoll: number;
  rightShoulderRoll: number;
  leftElbow: number;
  rightElbow: number;
  leftWrist: number;
  rightWrist: number;
  leftHipOffset: number;
  rightHipOffset: number;
  leftKneeOffset: number;
  rightKneeOffset: number;
  /** Named active action for debug overlays and automated tests. */
  beat: "scan" | "shoulders" | "knee-flex" | "weight-shift" | "adjust-gear" | "wait";
}
const TAU = Math.PI * 2;
const clamp = (x: number, a: number, b: number) =>
  Math.max(a, Math.min(b, Number.isFinite(x) ? x : a));
const smooth = (x: number) => {
  const q = clamp(x, 0, 1);
  return q * q * (3 - 2 * q);
};
const envelope = (t: number, a: number, b: number, fade = .36) =>
  smooth((t - a) / fade) * smooth((b - t) / fade);
const cycle = (seconds: number, shift: number, length: number) =>
  ((Math.max(0, Number.isFinite(seconds) ? seconds : 0) + shift) % length + length) % length;

/** The reserve starts a knee bend as the camera cuts to the queue. The
 * entire televised sequence uses simulation time, including on a restart. */
export function waitingAthletePose(
  seconds: number, performer: number, startPhase?: number,
): WaitingAthletePose {
  const onAir = startPhase !== undefined && Number.isFinite(startPhase) &&
    startPhase >= -10 && startPhase < 3;
  const safeSeconds = onAir ? clamp(10 + startPhase, 0, 10) :
    Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  const t = onAir ? Math.min(10.5, 1.72 + safeSeconds + performer * .22) :
    cycle(safeSeconds, performer * 2.17, 10.7);
  const scan = envelope(t, .15, 2.24);
  const shoulders = envelope(t, 2.03, 4.12);
  const flex = envelope(t, 3.75, 5.87);
  const transfer = envelope(t, 5.51, 7.30);
  const adjust = envelope(t, 7.06, 9.07);
  const breathing = Math.sin(safeSeconds * 2.10 + performer * 1.11);
  const scanYaw = scan * Math.sin((t - .3) * 2.1) * 26;
  const shoulderRoll = shoulders * Math.sin((t - 2.1) * 2.2);
  const bend = flex * (.5 - .5 * Math.cos((t - 3.75) * TAU * .43));
  const weight = transfer * Math.sin((t - 5.55) * 2.9);
  const handUp = adjust * (.5 - .5 * Math.cos((t - 7.06) * 3.2));
  const hipPitch = 8 + bend * 17;
  const kneePitch = -12 - bend * 23;
  return {
    pelvisY: -.10 * bend,
    pelvisRoll: weight * 4.0,
    hipPitch, kneePitch, anklePitch: -(hipPitch + kneePitch) * .6,
    spinePitch: -6 - bend * 7 + breathing * .7,
    spineRoll: weight * 5 + shoulderRoll * 3.4,
    chestYaw: scanYaw * .28 - weight * 2,
    neckYaw: scanYaw * .38,
    headYaw: scanYaw * .58,
    headPitch: -4 + scan * Math.sin(t * 3.0) * 5 + handUp * 4,
    leftShoulderPitch: -18 + shoulderRoll * 20 - handUp * 55,
    rightShoulderPitch: -18 - shoulderRoll * 17 + handUp * 9,
    leftShoulderRoll: -8 - shoulderRoll * 5,
    rightShoulderRoll: 8 + shoulderRoll * 5,
    leftElbow: -22 - handUp * 48 + shoulderRoll * 8,
    rightElbow: -25 - handUp * 5 - shoulderRoll * 7,
    leftWrist: 8 + handUp * 25,
    rightWrist: -7 - shoulderRoll * 8,
    leftHipOffset: weight * 5, rightHipOffset: -weight * 5,
    leftKneeOffset: -weight * 3, rightKneeOffset: weight * 3,
    beat: t < 2.24 ? "scan" : t < 3.86 ? "shoulders" :
      t < 5.72 ? "knee-flex" : t < 7.13 ? "weight-shift" :
      t < 9.07 ? "adjust-gear" : "wait",
  };
}
