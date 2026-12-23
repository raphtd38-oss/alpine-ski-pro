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

/** The tips of his poles, planted ahead of the boots (m): 0.26 m beyond the
 * wand, at the edge of the deck. */
export const START_TIP_AHEAD = 0.48;

/** Orientation of each course's start house about the vertical axis through
 * the course origin, as a skier heading in radians: 0 faces +z, negative
 * turns towards -x. The house, its wand, the racer's stance and the TV start
 * shots are authored in this frame. Measured courses set it from the piste
 * axis (see configureVenetoCourse); every other course keeps 0. */
const startHeadings = new Map<string, number>();
export function setStartHeading(course: string, heading: number) {
  if (!Number.isFinite(heading) || Math.abs(heading) > Math.PI / 2)
    throw new Error("Start house must face down the course");
  if (heading === 0) startHeadings.delete(course); else startHeadings.set(course, heading);
}
export const startHeading = (course: string) => startHeadings.get(course) ?? 0;

/** World (x, z) -> start frame [lateral, along]: along runs down the start
 * axis from the course origin; lateral is +x when the house faces +z
 * (the chase camera's `right` vector). */
export function toStartFrame(course: string, x: number, z: number): [number, number] {
  const h = startHeading(course), c = Math.cos(h), s = Math.sin(h);
  return [x * c - z * s, x * s + z * c];
}
export function fromStartFrame(course: string, lateral: number, along: number): [number, number] {
  const h = startHeading(course), c = Math.cos(h), s = Math.sin(h);
  return [lateral * c + along * s, -lateral * s + along * c];
}

/** Where the racer waits in the start house: boots just behind the wand,
 * facing down the start axis. */
export function startPose(course: string) {
  const [x, z] = fromStartFrame(course, 0, START_STANCE_Z);
  const heading = startHeading(course);
  // The skis point where the racer does: at rest, no step turns them.
  return { x, z, heading, skiYawLeft: heading, skiYawRight: heading };
}

/** Whether a skier at rest is the racer waiting in the start house. */
export function waitsInGate(course: string, s: { x: number; z: number; vx: number; vz: number }) {
  if (!startHouses.has(course) || s.vx !== 0 || s.vz !== 0) return false;
  const [x, z] = toStartFrame(course, s.x, s.z);
  return Math.abs(x) < .02 && Math.abs(z - START_STANCE_Z) < .02;
}

/** Courses raced from a start house with a timed wand: the Super-G, and
 * every course set on a measured site (registered by configureMeasuredCourse).
 * Elsewhere the clock starts on GO. */
const startHouses = new Set<string>(["SG"]);
export function registerStartHouse(course: string) { startHouses.add(course); }
export const hasStartHouse = (course: string) => startHouses.has(course);

export function startGateAngle(course: string, worldZ: number, worldX = 0): number {
  if (!startHouses.has(course) || !Number.isFinite(worldZ) || !Number.isFinite(worldX)) return 0;
  const [x, z] = toStartFrame(course, worldX, worldZ);
  if (Math.abs(x) > ALPINE_START_GATE.lateralClearance) return 0;
  return Math.max(0, Math.min(ALPINE_START_GATE.maximumAngle,
    (z - ALPINE_START_GATE.contactBeginZ) * ALPINE_START_GATE.degreesPerMetre));
}

/** Exact fractional tick when the mechanical arm reaches its trigger angle.
 * Allows race time to begin from contact, not the countdown's GO signal.
 * When the racer strays far outside the start bay, the wand cannot fire.
 */
export function startGateImpulseFraction(
  course: string,
  fromWorldZ: number, toWorldZ: number,
  fromWorldX = 0, toWorldX = 0,
): number | null {
  if (!startHouses.has(course)) return null;
  const [fromX, fromZ] = toStartFrame(course, fromWorldX, fromWorldZ);
  const [toX, toZ] = toStartFrame(course, toWorldX, toWorldZ);
  if (!(toZ > fromZ)) return null;
  const threshold = ALPINE_START_GATE.contactBeginZ +
    ALPINE_START_GATE.triggerAngle / ALPINE_START_GATE.degreesPerMetre;
  if (fromZ >= threshold || toZ < threshold) return null;
  const fraction = (threshold - fromZ) / (toZ - fromZ);
  const lateralX = fromX + (toX - fromX) * fraction;
  return Math.abs(lateralX) <= ALPINE_START_GATE.lateralClearance
    ? Math.max(0, Math.min(1, fraction)) : null;
}
