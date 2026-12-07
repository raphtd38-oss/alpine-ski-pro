import { gradient } from "./course";
import { raceSpline } from "./race-spline";
import { clamp, type Controls, type Course, type SkierState } from "./types";

type Point = { x: number; z: number };

/** A smooth path through the gate centres, with slopes set by their neighbours. */
function courseLine(course: Course, z: number, gate: number) {
  if(course.gates[0]?.heading!==undefined) return raceSpline(course.gates,course.length,z);
  const points = course.gates;
  const start: Point = { x: 0, z: 3 };
  const finish: Point = { x: points[points.length - 1]?.x ?? 0, z: course.length };
  const at = (i: number) => i < 0 ? start : points[i] ?? finish;
  let i = Math.max(0, gate);
  while (i < points.length && at(i).z < z) i++;
  const a = at(i - 1), b = at(i);
  const before = at(i - 2), after = at(i + 1);
  const length = Math.max(1, b.z - a.z);
  const t = clamp((z - a.z) / length, 0, 1);
  const m0 = (b.x - before.x) / Math.max(1, b.z - before.z) * length;
  const m1 = (after.x - a.x) / Math.max(1, after.z - a.z) * length;
  const u = 2*a.x - 2*b.x + m0 + m1, v = -3*a.x + 3*b.x - 2*m0 - m1;
  return { x: ((u*t + v)*t + m0)*t + a.x, slope: ((3*u*t + 2*v)*t + m0) / length,
    curvature: (6*u*t + 2*v) / (length*length) };
}

/** Test skier, explicitly enabled in the inspector. It has the same four inputs as a player. */
export function raceLineControls(s: SkierState, course: Course, nextGate: number): Controls {
  const speed = Math.max(3, s.vz);
  const lead = .4;
  const line = courseLine(course, s.z + speed*lead, nextGate);
  const desiredAcceleration = speed*speed*line.curvature +
    3.5*(line.x - s.x - s.vx*lead) + 2.0*(speed*line.slope - s.vx);
  const measured=course.gates[0]?.heading!==undefined;
  const [gx,gz]=measured?gradient(s.x,s.z,course):[0,0];
  const gravityX=-9.81*gx/(1+gx*gx+gz*gz);
  const gravityZ=-9.81*gz/(1+gx*gx+gz*gz);
  // Track x(z), including acceleration along the fall line and crossfall.
  const correction=measured?clamp(line.slope*gravityZ-gravityX,-4,4):0;
  const steer = clamp(Math.atan((desiredAcceleration+correction)*36 / Math.max(36,speed*speed)) / 1.10, -.97, .97);
  // Slow down in advance if the following gate asks for more grip than the snow supplies.
  const nextBend = courseLine(course, s.z + speed*1.8, nextGate);
  let cap = clamp(Math.sqrt(6.0 / Math.max(.001, Math.abs(nextBend.curvature), Math.abs(line.curvature))), 10, 30);
  // Preview the entire braking horizon rather than a single sample that can
  // skip a tight bend. Preserve the proven lateral controller.
  if (course.gates[0]?.heading !== undefined) {
    for (let d=3; d<=Math.max(30,speed*2.5); d+=3) {
      const bend=courseLine(course,s.z+d,nextGate);
      const limit=clamp(Math.sqrt(6/Math.max(.001,Math.abs(bend.curvature))),7,30);
      cap=Math.min(cap,Math.sqrt(limit*limit+2*2.0*d));
    }
  }
  return { steer, tuck: speed < cap && Math.abs(steer) < .65, brake: speed > cap + .6 && (Math.abs(steer) < .8 || (measured && speed > cap + 3)), jump: false };
}
