// What a carved turn costs in speed, and the speed a skier who never brakes
// reaches along a line. Used by the ski physics (athlete/dynamics.ts) and by
// the course setter, so that both speak of the same skier.
import type { LineSample } from "./racing-line";

/** Snow cut by a carving ski. An edge that cuts snow at an angle to its travel
 * is pushed back along it: Komissarov (2022) uses this cutting force, instead
 * of a high friction, for the slowing measured by Sahashi and Ichino in
 * skidded and wedge turns. This game applies the idea to a carved turn, which
 * is an assumption of its own: the shovel, which the sidecut sets at an angle
 * to the travel, cuts the groove the rest of the ski runs in. That angle is
 * half the running length over the sidecut radius: large for a slalom ski,
 * short and very curved, small for a downhill ski. The resistance is a share
 * of the edge's side force that grows with it, faster than in proportion (a
 * wider angle also cuts deeper).
 *
 * Factor and exponent are a calibration, not a measurement: with them, and in
 * the air measured on racers, a very good player who never brakes takes 3 to
 * 5 % less than the winners of the real races (docs/VITESSE_REELLE.md). */
const tune = (k: string, d: number) => +(((globalThis as any).process?.env?.[k]) ?? d);
export const GROOVE_CUT = tune('CUT', 4.6), GROOVE_EXPONENT = tune('CUTX', 1);
/** Resistance along the ski, as a share of the edge's side force. */
const GROOVE_MOST = tune('CUTM', .17);
export const turnLoss = (length: number, sidecutRadius: number) => Math.min(GROOVE_MOST, GROOVE_CUT * (length / (2 * sidecutRadius)) ** GROOVE_EXPONENT);

/** Skier who never brakes, as the setter sees them. */
export interface FreeRunModel {
  /** Share of the side force lost along the travel (turnLoss). */
  loss: number;
  /** Drag area (m²) and mass (kg). */
  cda: number;
  massKg: number;
}
const G = 9.81, AIR = 1.05, BASE = .02;
/** Half-length (m) over which the legs even out the snow under the skier. */
const LEG_SPAN_M = 5;
/** Speed (m/s) and weight on the snow (1: the slope's own share, less over a
 * crest, more in a dip) at each sample of a line for a skier who never brakes:
 * gravity along the snow, base friction, air drag and the cost of each turn. */
export function freeRun(samples: readonly LineSample[], height: (x: number, z: number) => number, m: FreeRunModel, v0 = 3) {
  const h = samples.map(p => height(p.x, p.z)), speed = [v0], weight = [1];
  let v2 = v0 * v0, back = 0, front = 0;
  for (let i = 1; i < samples.length; i++) {
    const a = samples[i - 1], b = samples[i], ds = Math.max(1e-6, b.s - a.s), rise = h[i] - h[i - 1], snow = Math.hypot(ds, rise);
    const side = v2 * Math.abs(a.curvature), press = Math.hypot(G * ds / snow, side);
    v2 = Math.max(4, v2 - 2 * G * rise - 2 * snow * (BASE * press + m.loss * side + .5 * AIR * m.cda / m.massKg * v2));
    speed.push(Math.sqrt(v2));
    while (samples[back].s < b.s - LEG_SPAN_M) back++;
    while (front + 1 < samples.length && samples[front].s < b.s + LEG_SPAN_M) front++;
    const before = (h[i] - h[back]) / Math.max(1, b.s - samples[back].s), after = (h[front] - h[i]) / Math.max(1, samples[front].s - b.s);
    weight.push(ds / snow + v2 * (after - before) / LEG_SPAN_M / G);
  }
  return { speed, weight };
}
