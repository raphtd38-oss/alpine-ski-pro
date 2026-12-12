import { raceSpline } from "./race-spline";
import type { Course } from "./types";
import { courseCenterX, courseNetX } from "./course";

/** Piecewise cubic Hermite interpolation follows the center of each gate while
 * maintaining a smooth tangent on either side of gate crossings.
 */
export function trainingLineX(course: Course, z: number): number {
  const target = Math.max(3, Math.min(course.length, Number.isFinite(z) ? z : 3));
  const { gates } = course;
  if(gates[0]?.heading!==undefined) return raceSpline(gates,course.length,target).x;
  const start = { x: 0, z: 3 };
  const finish = { x: courseCenterX(course.length, course), z: course.length };
  let i = 0;
  while (i < gates.length && target > gates[i].z) i++;
  const a = gates[i - 1] ?? start, b = gates[i] ?? finish;
  const prev = gates[i - 2] ?? start;
  const next = gates[i + 1] ?? finish;
  const length = Math.max(0.001, b.z - a.z);
  const u = Math.max(0, Math.min(1, (target - a.z) / length));
  const m0 = (b.x - prev.x) / Math.max(0.001, b.z - prev.z);
  const m1 = (next.x - a.x) / Math.max(0.001, next.z - a.z);
  const x = (2 * u ** 3 - 3 * u ** 2 + 1) * a.x +
    (u ** 3 - 2 * u ** 2 + u) * length * m0 +
    (-2 * u ** 3 + 3 * u ** 2) * b.x +
    (u ** 3 - u ** 2) * length * m1;
  const centre = courseCenterX(target, course);
  return Math.max(centre - courseNetX(target, -1, course) + 1.5,
    Math.min(centre + courseNetX(target, 1, course) - 1.5, x));
}
