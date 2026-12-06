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
  // Measured terrain has real crossfall and sharp changes in slope. Track
  // heading as well as position, compensate gravity, and brake BEFORE bends.
  // This remains a four-input test driver, with no privileged state changes.
  if(course.gates[0]?.heading!==undefined) {
    const speed=Math.max(2,s.vz), total=Math.max(3,Math.hypot(s.vx,s.vz));
    const lead=.48;
    const line=courseLine(course,s.z+speed*lead,nextGate);
    const [gx,gz]=gradient(s.x,s.z,course);
    const gravity=9.81/(1+gx*gx+gz*gz);
    const desiredVx=speed*line.slope+1.15*(line.x-s.x-s.vx*lead);
    const desiredHeading=clamp(Math.atan2(desiredVx,speed),-1.22,1.22);
    const headingError=desiredHeading-s.heading;
    const curvature=line.curvature/Math.pow(1+line.slope*line.slope,1.5);
    const demand=total*total*curvature+total*headingError*2.4+
      gravity*(gx*Math.cos(s.heading)-gz*Math.sin(s.heading));
    const steer=clamp(Math.atan(demand*36/Math.max(9,total*total))/1.10,-.97,.97);
    let cap=26;
    for(let d=0;d<=Math.max(45,speed*3);d+=3) {
      const bend=courseLine(course,s.z+d,nextGate);
      const k=Math.abs(bend.curvature)/Math.pow(1+bend.slope*bend.slope,1.5);
      const localCap=clamp(Math.sqrt(4.0/Math.max(.001,k)),7,26);
      cap=Math.min(cap,Math.sqrt(localCap*localCap+2*2.1*d));
    }
    const capZ=cap/Math.sqrt(1+line.slope*line.slope);
    const brake=s.vz>capZ+1.0 && (Math.abs(steer)<.8 || s.vz>capZ+4);
    return {steer,tuck:!brake&&s.vz<capZ-.5&&Math.abs(steer)<.55,brake,jump:false};
  }
  const speed = Math.max(3, s.vz);
  const lead = .4;
  const line = courseLine(course, s.z + speed*lead, nextGate);
  const desiredAcceleration = speed*speed*line.curvature +
    3.5*(line.x - s.x - s.vx*lead) + 2.0*(speed*line.slope - s.vx);
  const steer = clamp(Math.atan(desiredAcceleration*36 / Math.max(36,speed*speed)) / 1.10, -.97, .97);
  // Slow down in advance if the following gate asks for more grip than the snow supplies.
  const nextBend = courseLine(course, s.z + speed*1.8, nextGate);
  const cap = clamp(Math.sqrt(6.0 / Math.max(.001, Math.abs(nextBend.curvature), Math.abs(line.curvature))), 10, 30);
  return { steer, tuck: speed < cap && Math.abs(steer) < .65, brake: speed > cap + .6 && Math.abs(steer) < .8, jump: false };
}
