import { guardGateSteer } from "./gate-steer-guard";
import { EQUIPMENT, gradient } from "./course";
import { gateLocal } from "./gate-frame";
import { raceSpline } from "./race-spline";
import { clamp, type Controls, type Course, type SkierState, type Gate } from "./types";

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

/** Constrain the inspector driver's requested WORLD-X acceleration using
 * the oriented gate plane, including the final ticks before crossing.
 * Assumes constant local velocity for a short prediction, not teleportation.
 * Limit the correction to a plausible acceleration; player physics and
 * the gate-crossing test remain completely unchanged. */
export function gateApproachAcceleration(
  desired: number, gate: Gate, s: Pick<SkierState,"x"|"z"|"vx"|"vz"|"height">,
): number {
  if(gate.heading===undefined || s.height>.005) return desired;
  const p=gateLocal(gate,s);
  const ahead=gateLocal(gate,{x:s.x+s.vx,z:s.z+s.vz});
  const normalSpeed=ahead.z-p.z, lateralSpeed=ahead.x-p.x;
  if(p.z>=0 || normalSpeed<=1) return desired;
  const t=-p.z/normalSpeed;
  if(t>2.6) return desired;
  const projection=Math.max(.35,Math.cos(gate.heading));
  // Do not stop steering at t=.22s: the skis still have to cross THIS plane.
  // Reserve pole clearance rather than aim for the edge of the opening.
  const halfTarget=gate.width*(gate.width<=8?.20:.26);
  const projected=p.x+lateralSpeed*t;
  const influence=.5*Math.max(.35,t)**2*projection;
  const minimum=(-halfTarget-projected)/influence;
  const maximum=(halfTarget-projected)/influence;
  const constrained=clamp(desired,minimum,maximum);
  const blend=clamp((2.6-t)/1.1,0,1);
  return desired+clamp(constrained-desired,-12,12)*blend;
}

/** Test skier, explicitly enabled in the inspector. It has the same four inputs as a player. */
export function raceLineControls(s: SkierState, course: Course, nextGate: number): Controls {
  const speed = Math.max(3, s.vz);
  const lead = .4;
  const line = courseLine(course, s.z + speed*lead, nextGate);
  let desiredAcceleration = speed*speed*line.curvature +
    3.5*(line.x - s.x - s.vx*lead) + 2.0*(speed*line.slope - s.vx);
  const gate=course.gates[nextGate];
  if(gate) desiredAcceleration=gateApproachAcceleration(desiredAcceleration,gate,s);
  const [gx,gz] = gradient(s.x,s.z,course);
  const travel = Math.atan2(s.vx, Math.max(1,s.vz));
  const lateralGravity = 9.81*(gz*Math.sin(travel)-gx*Math.cos(travel))/(1+gx*gx+gz*gz);
  const sideAcceleration = desiredAcceleration/Math.hypot(1,line.slope) - lateralGravity;
  const groundSpeed = Math.hypot(s.vx,s.vz);
  const edge = Math.atan(sideAcceleration*EQUIPMENT.SG.radius/Math.max(36,groundSpeed**2));
  const steer = guardGateSteer(clamp(edge/1.10,-.98,.98),gate,s);

  // Use curvature per metre of travel and the distance available to brake.
  // This governor uses only the same tuck/brake inputs available to a player.
  let cap = 32;
  for (let d=0; d<=Math.max(36,speed*2.5); d+=4) {
    const bend = courseLine(course,s.z+d,nextGate);
    const curvature = Math.abs(bend.curvature)/(1+bend.slope**2)**1.5;
    const limit = clamp(Math.sqrt(6/Math.max(.0005,curvature)),10,32);
    cap = Math.min(cap,Math.sqrt(limit**2+2*3.5*d));
  }
  return {steer, push:groundSpeed<4.5, tuck:groundSpeed<cap && Math.abs(steer)<.65,
    brake:groundSpeed>cap+.35, jump:false};
}
