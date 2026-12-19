// Workshop bench: what a setup does on snow, measured on the game physics
// (not estimated). Steady full-steer turns on flat snow at held speeds, the
// same protocol as tests/steer-response.test.ts. Loaded on demand by the
// lobby's workshop page.
import { initialState, FIXED_DT, stepPhysics } from "./physics";
import type { Course, Discipline, Equipment } from "./types";

/** Bench speeds per discipline (km/h): the turns each event is raced at. */
export const BENCH_SPEEDS_KMH: Record<Discipline, readonly number[]> = {
  SL: [30, 40, 50], GS: [45, 60, 75], SG: [65, 85, 105], DH: [75, 100, 120],
};
const G = 9.81;

export interface BenchRow { kmh: number; g: number; radius: number }

/** Mean lateral acceleration over the last second of a 5 s turn at full
 * steer, the speed held constant so the turn settles. */
function steadyTurn(d: Discipline, e: Equipment, v0: number): BenchRow {
  // A course with no site and no grade is flat (course.ts, terrainHeight).
  const course = { id: "GS", name: "", subtitle: "", length: 1e5, width: 1e4, grade: 0, gates: [] } as unknown as Course;
  const s = initialState(); s.z = 10; s.vz = v0;
  let lat = 0, n = 0;
  for (let i = 0; i < 600; i++) {
    stepPhysics(s, { steer: i < 120 ? 0 : .97, tuck: false, brake: false, jump: false }, e, course, FIXED_DT, 1, .3, 0, d);
    const k = v0 / Math.hypot(s.vx, s.vz); s.vx *= k; s.vz *= k;
    if (i >= 480) { lat += s.lateralAcceleration; n++; }
  }
  const a = Math.abs(lat / n);
  return { kmh: Math.round(v0 * 3.6), g: +(a / G).toFixed(2), radius: +(v0 * v0 / Math.max(a, 1e-3)).toFixed(1) };
}

export function benchSetup(d: Discipline, e: Equipment): BenchRow[] {
  return BENCH_SPEEDS_KMH[d].map(kmh => steadyTurn(d, e, kmh / 3.6));
}
