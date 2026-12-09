/** Planai V5 — independent course geometry, SI metres.
 * Authored reference, not surveyed or homologated. Keep SG untouched.
 * FIS ICR Nov 2026 arts 801.2.2–4; reference race 0012, 28 Jan 2026.
 */
import type { Course, Equipment } from "../types";
export type Run = 1 | 2;
export type Point = { x: number; z: number };
export type Figure = "open" | "hairpin" | "vertical" | "delayed";
export type SlGate = {
  id: number; color: "red" | "blue"; figure: Figure; group: number;
  turning: Point; outside: Point; width: number; changesDirection: boolean;
};
export const SL_EQUIPMENT: Readonly<Equipment<"SL">> = Object.freeze({
  id: "SL", name: "Precision 165", length: 1.65, radius: 12.5,
  stiffness: .78, grip: 1.08, response: 6.8, stability: .78,
});
export const PLANAI_LENGTH = 550; // horizontal station, not piste arc length
export const PLANAI_WIDTH = 34;
export const drop = (run: Run) => run === 1 ? 214 : 218;
const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));
export function planaiCenter(z: number): number {
  return 3 * Math.sin(z / 88) * Math.sin(Math.PI * clamp(z / PLANAI_LENGTH, 0, 1));
}
export function planaiHeight(x: number, z: number, run: Run): number {
  const t = clamp(z / PLANAI_LENGTH, 0, 1);
  // Schematic wall, pitch change and smooth fall-away into stadium.
  const profile = t + .035 * Math.sin(2 * Math.PI * t) - .024 * Math.sin(4 * Math.PI * t);
  const local = x - planaiCenter(z);
  const bank = Math.pow(Math.max(0, Math.abs(local) - PLANAI_WIDTH / 2), 1.25) * .28;
  const cross = .035 * local * Math.sin(3 * Math.PI * t) * Math.sin(Math.PI * t);
  const runout = z > PLANAI_LENGTH ? -2.5 * (1 - Math.exp(-(z - PLANAI_LENGTH) / 12)) : 0;
  return -drop(run) * profile + bank + cross + runout;
}
const patterns = {
  1: { hairpin: [10, 43], vertical: [25], delayed: [17, 51] },
  2: { hairpin: [15, 47], vertical: [32], delayed: [6, 39] },
} as const;
/** Seeded, authored rhythm blocks; no runtime randomness or auto steering.
 * 62 direction changes + two non-turning delayed markers. Geometry must still
 * be reviewed by a course setter and verified with actual player physics.
 */
export function buildPlanai(run: Run): SlGate[] {
  const gates: SlGate[] = [];
  const pattern = patterns[run];
  const includes = (a: readonly number[], n: number) => a.includes(n);
  let z = 12, side = run === 1 ? 1 : -1;
  let previous: Point | undefined;
  const append = (x: number, station: number, figure: Figure, group: number,
    angle: number, changesDirection = true, openingSide = side) => {
    const width = 4.5;
    const turning = { x, z: station };
    gates.push({ id: gates.length, color: gates.length % 2 ? "blue" : "red",
      figure, group, turning, width, changesDirection,
      outside: { x: x + openingSide * width * Math.cos(angle), z: station + width * Math.sin(angle) } });
    previous = turning;
  };
  for (let i = 0; i < 62; i++) {
    const verticalStart = pattern.vertical[0];
    const hairpinStart = pattern.hairpin.find(n => i >= n && i < n + 2);
    const inVertical = i >= verticalStart && i < verticalStart + 3;
    const inHairpin = hairpinStart !== undefined;
    const group = inVertical ? verticalStart : hairpinStart ?? i;
    const insideCombo = (inVertical || inHairpin) && i > group;
    const delayed = includes(pattern.delayed, i);
    const sector = i < 13 ? 0 : i < 30 ? 1 : i < 47 ? 2 : 3;
    const rhythm = [8.4, 7.7, 9.1, 8.0][sector] + .65 * Math.sin(i * 2.39 + run) + .35 * Math.cos(i * .83);
    // Turning poles are close to the fall line, not at the apex of an oversized SG zigzag.
    const amplitude = [.65, .95, 1.15, .78][sector] + .24 * Math.sin(i * 1.71 + run * 2);
    if (i > 0) z += insideCombo ? .88 : delayed ? 13.6 : rhythm;
    // Combination turning poles form a close column. Each gate opens toward
    // the same ski corridor, rather than demanding a 180-degree reversal in
    // less than a metre. The 0.88m station step plus 0.20m lateral offset
    // keeps adjacent turning poles about 0.90m apart.
    const x = insideCombo && previous ? previous.x + side * .20 :
      planaiCenter(z) + side * amplitude;
    if (delayed && previous) {
      // Additional gate within the delayed combination, not a counted turn.
      append((previous.x + x) / 2, z - 6.8, "delayed", i, 0, false);
    }
    const figure = inVertical ? "vertical" : inHairpin ? "hairpin" : delayed ? "delayed" : "open";
    // Closed figures have approximately fall-line-oriented gate lines.
    const closed=inVertical||inHairpin;
    const opening=closed ? (x>=planaiCenter(z)?-1:1) : side;
    append(x, z, figure, group, closed ? Math.PI * .37 : 0, true, opening);
    side *= -1;
  }
  return gates;
}
export function validatePlanai(gates: readonly SlGate[]): string[] {
  const errors: string[] = [];
  const ids = new Set<number>();
  for (let i = 0; i < gates.length; i++) {
    const g = gates[i], prev = gates[i - 1];
    if (ids.has(g.id) || g.id !== i) errors.push("id:" + i);
    ids.add(g.id);
    const width = Math.hypot(g.outside.x - g.turning.x, g.outside.z - g.turning.z);
    if (width < 4 - 1e-8 || width > 6 + 1e-8) errors.push("width:" + i);
    if (g.color !== (i % 2 ? "blue" : "red")) errors.push("color:" + i);
    if (prev && g.turning.z <= prev.turning.z) errors.push("order:" + i);
    if(prev && g.group===prev.group && (g.figure==="hairpin"||g.figure==="vertical")){
      const d=Math.hypot(g.turning.x-prev.turning.x,g.turning.z-prev.turning.z);
      if(d<.75-1e-8||d>1+1e-8)errors.push("combination-spacing:"+i);
    }
    for (const p of [g.turning, g.outside]) {
      if (!Number.isFinite(p.x) || !Number.isFinite(p.z) ||
          p.z <= 0 || p.z >= PLANAI_LENGTH ||
          Math.abs(p.x - planaiCenter(p.z)) >= PLANAI_WIDTH / 2) errors.push("bounds:" + i);
    }
  }
  // This is a structural check only, NOT full FIS homologation.
  if (gates.filter(g => g.changesDirection).length !== 62) errors.push("turn-count");
  return errors;
}

/** Bridge into the shared physics/terrain API without registering SL in SG saves. */
export function makeSlalomCourse(run: Run): Course<"SL"> {
  return { id:"SL",slalomRun:run,name:"Schladming — Planai",subtitle:"Slalom nocturne · manche "+run,
    length:PLANAI_LENGTH,grade:drop(run)/PLANAI_LENGTH,width:PLANAI_WIDTH,
    gates:buildPlanai(run).map(g=>({id:g.id,x:(g.turning.x+g.outside.x)/2,
      z:(g.turning.z+g.outside.z)/2,width:g.width,gateKind:"slalom",
      heading:Math.atan2(g.turning.z-g.outside.z,g.outside.x-g.turning.x)})) };
}
