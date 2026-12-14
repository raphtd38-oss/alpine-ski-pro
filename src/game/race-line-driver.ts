import { guardGateSteer } from "./gate-steer-guard";
import { EQUIPMENT, gradient } from "./course";
import { DISCIPLINE_PHYSICS } from "./discipline-physics";
import { gateLocal } from "./gate-frame";
import { measuredRacingLine, measuredRacingTargets, raceSpline } from "./race-spline";
import { indexAtZ, nearestSample, sampleAt, type RacingLine } from "./racing-line";
import { clamp, type Controls, type Course, type SkierState, type Gate } from "./types";
import { fullSteerAcceleration, steerForAcceleration } from "./steer-response";
import { pivotSpeedLimit } from "./athlete/dynamics";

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
  // A vertical gate is crossed sideways: its opening lies along the
  // piste, so the world-x correction below does not apply.
  if(gate.heading===undefined || gate.vertical || s.height>.005) return desired;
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

/** Share of the full-steer acceleration the racer plans to use. The
 * full-steer acceleration is the athlete's measured steady-turn response
 * for the discipline's skis (src/game/steer-response.ts). */
const TURN_MARGIN = .5;
/** Braking deceleration the racer counts on when it slows before a turn. */
const BRAKE_DECEL = 3;
/** Steering response time the racer anticipates (edge set-up, s). */
const PREVIEW_S = .35;
/** Heading correction per metre off the line, scaled by speed (1/m·m/s). */
const LINE_GAIN = 2;
/** Heading error gain and its time constant (s per m/s of speed). The
 * edges take a few tenths of a second to change sides: a shorter constant
 * made the racer swing from full steer to full steer across the line
 * (docs/TRACAGE_COUPE_DU_MONDE.md, « Robustesse du pilote »). */
const HEADING_GAIN = 1.1, HEADING_TIME = .75;
/** The racer corrects the gap to the line it will have after this time
 * at its present heading, not the gap it has now (s). */
const LATERAL_PREVIEW_S = .35;
/** Speed margins (m/s): tuck below the planned speed, brake above it (only
 * while not at full steer: braking skids the skis and spends grip). */
const TUCK_MARGIN = 1, BRAKE_MARGIN = .3, BRAKE_MAX_STEER = .85;
/** Pivoted turn (brake while steering): when the line asks this many times
 * the full-steer carve, above this speed (m/s) and above this share of the
 * planned speed (a slow racer keeps its speed and carves wide instead). */
const PIVOT_DEMAND = 1.3, PIVOT_MIN_SPEED = 6, PIVOT_SPEED_SHARE = .75;
/** The sample of the racing line nearest to the skier, searched around
 * the skier's z (the line can run across the downhill axis). */
function nearest(line: RacingLine, s: Pick<SkierState, "x" | "z">) {
  return nearestSample(line, s.x, s.z, indexAtZ(line, s.z - 15), indexAtZ(line, s.z + 15));
}
/** Speed the racer can carry now and still hold every bend ahead. */
export function plannedSpeed(course: Course, s: Pick<SkierState, "x" | "z" | "vx" | "vz">) {
  const line = measuredRacingLine(course.gates, course.length), k = nearest(line, s);
  const v = Math.hypot(s.vx, s.vz), from = line.samples[k].s;
  let allowed = Infinity;
  for (let d = 2; d <= Math.max(30, v * 3); d += 2) {
    const c = Math.max(1e-4, Math.abs(sampleAt(line, from + d).curvature));
    let u = 25;
    for (let it = 0; it < 5; it++) u = Math.sqrt(TURN_MARGIN * fullSteerAcceleration(course.id, u) / c);
    allowed = Math.min(allowed, Math.sqrt(u * u + 2 * BRAKE_DECEL * d));
  }
  return allowed;
}

/** Test skier, explicitly enabled in the inspector. It has the same four
 * inputs as a player: it reads the racing line ahead (curvature over its
 * steering response time), corrects its heading towards the line, and
 * plans its speed from the bends ahead and its measured steering limit. */
export function raceLineControls(s: SkierState, course: Course, nextGate: number): Controls {
  if (course.gates[0]?.heading === undefined) return legacyRaceLineControls(s, course, nextGate);
  const line = measuredRacingLine(course.gates, course.length);
  const v = Math.hypot(s.vx, s.vz);
  const psi = v > 1.5 ? Math.atan2(s.vx, s.vz) : s.heading;
  const here = line.samples[nearest(line, s)];
  const lead = Math.max(1.5, v * PREVIEW_S);
  let feedForward = 0;
  for (let k = 1; k <= 4; k++) feedForward += sampleAt(line, here.s + lead * k / 4).curvature / 4;
  const ahead = sampleAt(line, here.s + lead);
  // Signed distance to the line, positive on its +x side when heading
  // downhill, a short time ahead at the present heading.
  const lateral = (s.x - here.x) * Math.cos(here.heading) - (s.z - here.z) * Math.sin(here.heading)
    + LATERAL_PREVIEW_S * v * Math.sin(psi - here.heading);
  const goal = ahead.heading - Math.atan(LINE_GAIN * lateral / Math.max(4, v));
  const error = Math.atan2(Math.sin(goal - psi), Math.cos(goal - psi));
  const curvature = feedForward + HEADING_GAIN * error / Math.max(3, v * HEADING_TIME);
  // The steer that holds this curvature at this speed, read from the
  // athlete's measured steady-turn response (not a straight line: the
  // edge grips more than in proportion near full steer).
  const lateralWanted = Math.max(9, v * v) * curvature;
  const wanted = steerForAcceleration(course.id, v, lateralWanted);
  // A bend tighter than the carved arc holds is skidded: the racer brakes
  // while steering, which pivots the skis (src/game/athlete/dynamics.ts).
  const pivot = Math.abs(lateralWanted) > PIVOT_DEMAND * fullSteerAcceleration(course.id, v) && v > PIVOT_MIN_SPEED
    && v < .9 * pivotSpeedLimit(EQUIPMENT[course.id].radius, DISCIPLINE_PHYSICS[course.id].maxEdgeRad);
  // Same gate guard as the earlier driver: it only unwinds a steer that
  // would carry the skier out of the opening of the next gate.
  const steer = guardGateSteer(clamp(wanted, -.97, .97), course.gates[nextGate], s);
  const allowed = plannedSpeed(course, s);
  const skid = pivot && v > PIVOT_SPEED_SHARE * allowed;
  return { steer, push: v < 4.5, tuck: v < allowed - TUCK_MARGIN && Math.abs(steer) < .6,
    brake: skid || (v > allowed + BRAKE_MARGIN && Math.abs(steer) < BRAKE_MAX_STEER), jump: false };
}

/** The earlier driver, kept for unoriented legacy gate lists. */
function legacyRaceLineControls(s: SkierState, course: Course, nextGate: number): Controls {
  const speed = Math.max(3, s.vz);
  const lead = .4;
  const line = courseLine(course, s.z + speed*lead, nextGate);
  // Position and heading gains. The steering command below is the inverse of
  // the carving athlete (a stronger plant than before milestone 3), so the
  // gains were lowered from 3.5 and 2.0 to keep the loop damped.
  let desiredAcceleration = speed*speed*line.curvature +
    2.5*(line.x - s.x - s.vx*lead) + 1.4*(speed*line.slope - s.vx);
  let gate=course.gates[nextGate];
  if(gate?.gateKind==="slalom"&&gate.heading!==undefined&&!gate.vertical){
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
