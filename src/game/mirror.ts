import type { AthleteSample, LimbSample } from "./athlete/anatomy";
import type { Frame } from "./types";

/* A recorded picture as it would be on the same course seen in a mirror. The
 * races recorded before the mountains were turned the right way round
 * (docs/ENDROIT.md) are read through it. */

/** The same with what is signed across the course on its other side. */
function turned<T extends object>(o: T, signed: readonly (keyof T)[]): T {
  const r = { ...o };
  for (const k of signed) if (typeof r[k] === "number") (r as Record<keyof T, unknown>)[k] = -r[k];
  return r;
}
const limb = (l: LimbSample): LimbSample => ({ ...turned(l, ["roll", "twist"]), ...(l.tip && { tip: [-l.tip[0], l.tip[1], l.tip[2]] }) });
const athlete = (a: AthleteSample): AthleteSample => ({ ...turned(a, ["fallShift", "axial", "bank", "counter"]), legs: [limb(a.legs[1]), limb(a.legs[0])],
  ...(a.pose && { pose: turned(a.pose, ["incline", "roll", "bend", "shift", "lead"]) }), ...(a.gaze && { gaze: [-a.gaze[0], a.gaze[1]] }) });
const ACROSS = ["x", "vx", "heading", "skiHeading", "edge", "yawRate", "lateralAcceleration", "poleImpactSide", "crashTravelHeading", "gateCrashSide", "finishLookYaw"] as const;
/** What is told of each ski: signed for the first two. */
const PAIRS = [["edgeLeft", "edgeRight"], ["skiYawLeft", "skiYawRight"], ["normalForceLeft", "normalForceRight"]] as const;
export function mirrored(f: Frame): Frame {
  const m = turned(f, ACROSS);
  PAIRS.forEach(([left, right], k) => {
    const sign = k < 2 ? -1 : 1, was = [f[left], f[right]];
    if (was[1] !== undefined) m[left] = sign * was[1];
    if (was[0] !== undefined) m[right] = sign * was[0];
  });
  if (f.athlete) m.athlete = athlete(f.athlete);
  return m;
}
