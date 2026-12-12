/** Gameplay model of an alpine racing start wand, in metres and degrees.
 * FIS Timing Booklet v2.65 (31 Oct 2025), sections 15.2 and 15.2.1:
 * a SINGLE 0.50–0.80 m wand, 0.35–0.50 m above snow, electrical impulse
 * between 10° and 30°, remaining OPEN after activation. NOT homologated.
 * https://assets.fis-ski.com/f/252177/x/09a7c495f1/alpine-timing-booklet-v2_65_e.pdf
 */
export const ALPINE_START_GATE = Object.freeze({
  z: 4.05,
  postX: 0.77,
  height: 0.43,
  wandLength: 0.70,
  triggerAngle: 20,
  maximumAngle: 68,
  // The bar touches the left shin; the athlete's centre must be inside the bay.
  lateralClearance: 0.58,
  contactBeginZ: 3.88,
  degreesPerMetre: 100,
});

/** Boot position of a racer waiting in the Super-G start house. Racers set
 * their shins a few centimetres behind the wand with both poles planted
 * beyond it; the first push opens the gate. */
export const START_STANCE_Z = ALPINE_START_GATE.contactBeginZ - 0.05;

export function startGateAngle(course: string, z: number, x = 0): number {
  if (course !== "SG" || !Number.isFinite(z) || !Number.isFinite(x) ||
      Math.abs(x) > ALPINE_START_GATE.lateralClearance) return 0;
  return Math.max(0, Math.min(ALPINE_START_GATE.maximumAngle,
    (z - ALPINE_START_GATE.contactBeginZ) * ALPINE_START_GATE.degreesPerMetre));
}

/** Exact fractional tick when the mechanical arm reaches its trigger angle.
 * Allows race time to begin from contact, not the countdown's GO signal.
 * When the racer strays far outside the start bay, the wand cannot fire.
 */
export function startGateImpulseFraction(
  course: string,
  fromZ: number, toZ: number,
  fromX = 0, toX = 0,
): number | null {
  if (course !== "SG" || !(toZ > fromZ)) return null;
  const threshold = ALPINE_START_GATE.contactBeginZ +
    ALPINE_START_GATE.triggerAngle / ALPINE_START_GATE.degreesPerMetre;
  if (fromZ >= threshold || toZ < threshold) return null;
  const fraction = (threshold - fromZ) / (toZ - fromZ);
  const lateralX = fromX + (toX - fromX) * fraction;
  return Math.abs(lateralX) <= ALPINE_START_GATE.lateralClearance
    ? Math.max(0, Math.min(1, fraction)) : null;
}
