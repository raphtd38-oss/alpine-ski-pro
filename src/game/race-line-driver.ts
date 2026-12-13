import { guardGateSteer } from "./gate-steer-guard";
import { EQUIPMENT, gradient } from "./course";
import { DISCIPLINE_PHYSICS } from "./discipline-physics";
import { gateLocal } from "./gate-frame";
import { measuredRacingTargets, raceSpline } from "./race-spline";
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

/** Friction angle of the base on prepared snow (BASE_FRICTION in the athlete). */
const BASE_FRICTION_ANGLE=Math.atan(.08);
/** Share of the platform limit tan(edge + friction) a steady turn delivers
 * once tip/tail torsion and the load spread along the ski are included
 * (measured on flat snow, docs/JALON3_PHYSIQUE.md). */
const PLATFORM_SHARE=.89;
/** Carved radius over the ideal R_sidecut·cos(edge) with the bend the ski reaches. */
const CARVE_RATIO=1.2;
/** Inverse of the athlete's steady turn: the edge angle whose snow platform
 * holds the requested lateral acceleration (balance: tan Φ = a/g), or whose
 * carved radius R_sc·cos(edge) is short enough at this speed, whichever is larger. */
export function steerForLateral(lateral:number,speed:number,discipline:keyof typeof DISCIPLINE_PHYSICS){
  const a=Math.abs(lateral);
  if(a<1e-3) return 0;
  const platform=Math.max(0,Math.atan(a/(PLATFORM_SHARE*9.81))-BASE_FRICTION_ANGLE);
  const radius=speed*speed/a, sidecut=CARVE_RATIO*EQUIPMENT[discipline].radius;
  const carve=radius<sidecut?Math.acos(radius/sidecut):0;
  const edge=Math.max(platform,carve);
  return clamp(Math.sign(lateral)*edge/DISCIPLINE_PHYSICS[discipline].maxEdgeRad,-.97,.97);
}

/** Test skier, explicitly enabled in the inspector. It has the same four inputs as a player. */
export function raceLineControls(s: SkierState, course: Course, nextGate: number): Controls {
  const speed = Math.max(3, s.vz);
  const lead = .4;
  const line = courseLine(course, s.z + speed*lead, nextGate);
  // Position and heading gains. The steering command below is the inverse of
  // the carving athlete (a stronger plant than before milestone 3), so the
  // gains were lowered from 3.5 and 2.0 to keep the loop damped.
  let desiredAcceleration = speed*speed*line.curvature +
    2.5*(line.x - s.x - s.vx*lead) + 1.4*(speed*line.slope - s.vx);
  let gate=course.gates[nextGate];
  if(gate?.gateKind==="slalom"&&gate.heading!==undefined){
    // Aim at the racing point next to the turning pole (a 1 m window),
    // not at the middle of the gate.
    const p=measuredRacingTargets(course.gates,course.length)[nextGate+1];
    if(p) gate={...gate,x:p.x,z:p.z,width:Math.min(gate.width,2.5)};
  }
  if(gate) desiredAcceleration=gateApproachAcceleration(desiredAcceleration,gate,s);
  const narrow=gate?.heading!==undefined&&gate.width<=8;
  if(narrow){
    // Invert the horizontal acceleration onto the ski-normal axis and
    // account for gravity across the piste. Only this test driver uses it.
    const [gx,gz]=gradient(s.x,s.z,course);
    const gravity=9.81/(1+gx*gx+gz*gz);
    const lateralGravity=-gx*gravity;
    const normalX=Math.max(.35,Math.cos(s.heading));
    desiredAcceleration=(desiredAcceleration-lateralGravity)/normalX;
    // Predict the existing edge response before the gate, instead of
    // driving the skis fully across the piste with a last-second correction.
    const targetHeading=Math.atan(line.slope);
    const headingError=Math.atan2(Math.sin(targetHeading-s.heading),Math.cos(targetHeading-s.heading));
    desiredAcceleration+=headingError*Math.hypot(s.vx,s.vz)*.9;
  }
  const effectiveSpeed=narrow?Math.max(3,Math.hypot(s.vx,s.vz)):speed;
  let steer = steerForLateral(desiredAcceleration,effectiveSpeed,course.id);
  steer=guardGateSteer(steer,gate,s);
  // Slow down in advance if the following gate asks for more grip than the snow supplies.
  const nextBend = courseLine(course, s.z + speed*1.8, nextGate);
  let cap = clamp(Math.sqrt(6.0 / Math.max(.001, Math.abs(nextBend.curvature), Math.abs(line.curvature))), 10, 30);
  // Preview the entire braking horizon rather than a single sample that can
  // skip a tight bend. Preserve the proven lateral controller.
  if (course.gates[0]?.heading !== undefined) {
    for (let d=3; d<=Math.max(30,speed*2.5); d+=3) {
      const bend=courseLine(course,s.z+d,nextGate);
      const limit=clamp(Math.sqrt(6/Math.max(.001,Math.abs(bend.curvature))),10,30);
      cap=Math.min(cap,Math.sqrt(limit*limit+2*3.5*d));
    }
  }
  return { steer, push:Math.hypot(s.vx,s.vz)<4.5, tuck: speed < cap && Math.abs(steer) < .65, brake: speed > cap + .6 && Math.abs(steer) < .8, jump: false };
}
