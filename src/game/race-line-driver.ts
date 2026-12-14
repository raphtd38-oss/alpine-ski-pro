import { guardGateSteer } from "./gate-steer-guard";
import { EQUIPMENT, gradient, terrainHeight } from "./course";
import { DISCIPLINE_PHYSICS } from "./discipline-physics";
import { gateLocal } from "./gate-frame";
import { measuredRacingLine, measuredRacingTargets, raceSpline } from "./race-spline";
import { indexAtZ, nearestSample, sampleAt, type RacingLine } from "./racing-line";
import { clamp, type Controls, type Course, type SkierState, type Gate } from "./types";
import { fullSteerAcceleration, steerForAcceleration } from "./steer-response";
import { PIVOT_STEER, pivotLateral, pivotSpeedLimit } from "./athlete/dynamics";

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
/** Disciplines whose racer aims gate to gate (speed events: gates 30 m
 * and more apart), the time ahead it plans from (s), and the time to the
 * next racing point under which it aims at the one after (s). */
const AIMS_GATES = new Set<string>(["DH"]), AIM_PREVIEW_S = .15, AIM_SWITCH_S = .3;
/** Share of the pivot's tightest arc the racer plans to use. */
const PIVOT_MARGIN = .85;
/** The discipline's pivot: highest speed it is used at (m/s), tightest
 * curvature it holds (1/m), most lateral acceleration (m/s²), and the
 * tightest curvature the carve itself holds. */
function pivotEnvelope(d: keyof typeof DISCIPLINE_PHYSICS) {
  const radius = EQUIPMENT[d].radius, edge = DISCIPLINE_PHYSICS[d].maxEdgeRad;
  return { top: .9 * pivotSpeedLimit(radius, edge), curvature: pivotLateral(1, .97, radius, edge),
    lateral: pivotLateral(100, .97, radius, edge), carveCurvature: 1 / (CARVE_RATIO * radius * Math.cos(.97 * edge)) };
}
/** Steer in the pivot range that holds this lateral acceleration (inverse of pivotLateral). */
function pivotSteer(d: keyof typeof DISCIPLINE_PHYSICS, speed: number, lateral: number) {
  const radius = EQUIPMENT[d].radius, edge = DISCIPLINE_PHYSICS[d].maxEdgeRad;
  let lo: number = PIVOT_STEER[1], hi = .97;
  if (pivotLateral(speed, lo, radius, edge) >= Math.abs(lateral)) return Math.sign(lateral) * lo;
  for (let i = 0; i < 20; i++) { const mid = (lo + hi) / 2; if (pivotLateral(speed, mid, radius, edge) < Math.abs(lateral)) lo = mid; else hi = mid; }
  return Math.sign(lateral) * hi;
}
/** Curvature of the first arc of the biarc from (x0, z0) heading h0 to
 * (x1, z1) heading h1 (headings as atan2(dx, dz); equal-length biarc). */
function biarcCurvature(x0: number, z0: number, h0: number, x1: number, z1: number, h1: number) {
  const ax = Math.sin(h0), az = Math.cos(h0), bx = Math.sin(h1), bz = Math.cos(h1);
  const vx = x1 - x0, vz = z1 - z0, vv = vx * vx + vz * vz;
  const vt = vx * (ax + bx) + vz * (az + bz), den = 2 * (1 - (ax * bx + az * bz));
  let d: number;
  if (den < 1e-6) { const vb = vx * bx + vz * bz; d = Math.abs(vb) < 1e-6 ? Math.sqrt(vv) / 2 : vv / (4 * vb); }
  else d = (-vt + Math.sqrt(vt * vt + den * vv)) / den;
  const cx = (x1 - d * bx + d * ax - x0) / 2, cz = (z1 - d * bz + d * az - z0) / 2, chord = Math.hypot(cx, cz);
  return chord < 1e-6 ? 0 : 2 * Math.sin(Math.atan2(cx, cz) - h0) / chord;
}
/** The sample of the racing line nearest to the skier, searched around
 * the skier's z (the line can run across the downhill axis). */
function nearest(line: RacingLine, s: Pick<SkierState, "x" | "z">) {
  return nearestSample(line, s.x, s.z, indexAtZ(line, s.z - 15), indexAtZ(line, s.z + 15));
}
/** Speed the racer can carry now and still hold every bend ahead. */
export function plannedSpeed(course: Course, s: Pick<SkierState, "x" | "z" | "vx" | "vz">) {
  const line = measuredRacingLine(course.gates, course.length), k = nearest(line, s);
  const v = Math.hypot(s.vx, s.vz), from = line.samples[k].s, pivot = pivotEnvelope(course.id);
  let allowed = Infinity;
  for (let d = 2; d <= Math.max(30, v * 3); d += 2) {
    const c = Math.max(1e-4, Math.abs(sampleAt(line, from + d).curvature));
    let u = 25;
    // A bend tighter than the carve's arc is pivoted, below the pivot's top speed.
    if (c > pivot.carveCurvature && c < PIVOT_MARGIN * pivot.curvature) u = Math.min(pivot.top, Math.sqrt(TURN_MARGIN * pivot.lateral / c));
    else for (let it = 0; it < 5; it++) u = Math.sqrt(TURN_MARGIN * fullSteerAcceleration(course.id, u) / c);
    allowed = Math.min(allowed, Math.sqrt(u * u + 2 * BRAKE_DECEL * d));
  }
  return allowed;
}

/** Preview a possible loss of snow contact from the actual terrain. A
 * tangent ballistic path is sampled ahead of the skier, including slopes
 * that steepen rather than only local curvature. This is a conservative
 * warning for the inspector pilot, not a change to the contact solver. */
export function flightPreview(
  height: (x: number, z: number) => number,
  s: Pick<SkierState, "x" | "z" | "vx" | "vz">,
): { takeoff: number; duration: number } | undefined {
  const v = Math.hypot(s.vx, s.vz);
  if (v < 10) return undefined;
  const h = (t: number) => height(s.x + s.vx * t, s.z + s.vz * t);
  // Start candidates before the crest; a tangent estimated over 0.12 s
  // smooths the triangle boundaries of the measured height field.
  for (let t = 0; t <= .9 + 1e-8; t += .15) {
    const y = h(t), vy = (y - h(t - .12)) / .12;
    let duration = 0;
    for (let dt = .12; dt <= 1.8 + 1e-8; dt += .12) {
      const clearance = y + vy * dt - 4.905 * dt * dt - h(t + dt);
      if (clearance <= .08) break;
      duration = dt;
    }
    if (duration >= .36) return { takeoff: t, duration };
  }
  return undefined;
}

/** Predict the gate-plane intersection of a ballistic horizontal track.
 * A skier can steer before takeoff but cannot redirect momentum in flight.
 * Use the real opening, with no modification to collision or race scoring. */
function flightGateHeading(s: SkierState, gate: Gate, target: Point, psi: number,
  flight: {takeoff:number; duration:number}): number | undefined {
  if (gate.heading === undefined || gate.vertical) return undefined;
  const p = gateLocal(gate,s);
  const ahead = gateLocal(gate,{x:s.x+s.vx,z:s.z+s.vz});
  const normalSpeed = ahead.z-p.z;
  if (p.z >= 0 || normalSpeed <= 1) return undefined;
  const t = -p.z/normalSpeed;
  if (t < Math.max(.18, flight.takeoff-.15) || t > flight.takeoff+flight.duration+.35) return undefined;
  const predicted = p.x+(ahead.x-p.x)*t;
  if (Math.abs(predicted) <= gate.width*.30) return undefined;
  // Aim for the existing racing point rather than the centre of an
  // arbitrary gate. The angular difference is wrapped across +/- pi.
  const goal = Math.atan2(target.x-s.x,target.z-s.z);
  return Math.atan2(Math.sin(goal-psi),Math.cos(goal-psi));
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
  let curvature = feedForward + HEADING_GAIN * error / Math.max(3, v * HEADING_TIME);
  if (AIMS_GATES.has(course.id)) {
    // Speed events: aim at the next gate's racing point with the line's
    // heading there (a biarc re-planned at every step from the position a
    // moment ahead), rather than first returning to the line.
    const px = s.x + s.vx * AIM_PREVIEW_S, pz = s.z + s.vz * AIM_PREVIEW_S;
    const knot = (i: number) => line.samples[line.knots[Math.min(i, line.knots.length - 1)]];
    let target = knot(nextGate + 1);
    if ((target.x - px) * Math.sin(psi) + (target.z - pz) * Math.cos(psi) < Math.max(2, v * AIM_SWITCH_S)) target = knot(nextGate + 2);
    curvature = biarcCurvature(px, pz, psi, target.x, target.z, target.heading);
  }
  // The steer that holds this curvature at this speed, read from the
  // athlete's measured steady-turn response (not a straight line: the
  // edge grips more than in proportion near full steer).
  let lateralWanted = Math.max(9, v * v) * curvature;
  // Technical disciplines use a short-horizon gate-plane guard in addition
  // to the line follower. Single-pole slalom has no outside limit: only
  // constrain the prediction when it threatens the actual turning pole.
  const gate = course.gates[nextGate];
  if ((course.id === "SL" || course.id === "GS") && gate && !gate.vertical && s.height <= .005) {
    const p = gateLocal(gate,s), q = gateLocal(gate,{x:s.x+s.vx,z:s.z+s.vz});
    const normal = q.z-p.z;
    if (p.z < 0 && normal > 1) {
      const t = -p.z/normal, projected = p.x+(q.x-p.x)*t;
      const side = gate.turnSide ?? (gate.id%2===0?1:-1);
      const threatened = gate.singlePole ? side*projected > gate.width*.35 : Math.abs(projected)>gate.width*.35;
      if (threatened && t < 2.2 && t > .18) {
        // Convert snow-normal acceleration to the gate's lateral axis.
        const projection = Math.cos(psi-(gate.heading??0));
        if (projection > .35) {
          const bound = gate.width*.30;
          const destination = gate.singlePole ? side*Math.min(side*projected,bound) : clamp(projected,-bound,bound);
          const correction = 2*(destination-projected)/(Math.max(.45,t)**2*projection);
          const weight = clamp((2.2-t)/.8,0,1);
          // Keep the existing turn when it already corrects the risk.
          if (correction*lateralWanted <= 0 || Math.abs(correction)>Math.abs(lateralWanted))
            lateralWanted += (correction-lateralWanted)*weight;
        }
      }
    }
  }
  const flight = (course.id === "GS" || course.id === "DH") && gate && s.height <= .02
    ? flightPreview((x,z)=>terrainHeight(x,z,course),s) : undefined;
  let flightError: number | undefined;
  if (flight && gate) {
    const target = measuredRacingTargets(course.gates,course.length)[nextGate+1] ?? gate;
    flightError = flightGateHeading(s,gate,target,psi,flight);
    if (flightError !== undefined) {
      // Correct launch heading while the skis still have snow contact.
      const turnTime = Math.max(.30,flight.takeoff);
      const demand = v*flightError/turnTime;
      lateralWanted = clamp(demand,-fullSteerAcceleration(course.id,v),fullSteerAcceleration(course.id,v));
    }
  }
  const wanted = steerForAcceleration(course.id, v, lateralWanted);
  // A bend tighter than the carved arc holds is skidded: the racer brakes
  // while steering, which pivots the skis (src/game/athlete/dynamics.ts).
  let allowed = plannedSpeed(course, s);
  if (flightError !== undefined && flight && flight.takeoff > .3 && Math.abs(flightError) > .10) {
    // Give the approach time to align, but do not cap a correctly aimed jump.
    allowed = Math.min(allowed, Math.max(10, v - 1.2));
  }
  const skid = Math.abs(lateralWanted) > PIVOT_DEMAND * fullSteerAcceleration(course.id, v) && v > PIVOT_MIN_SPEED
    && v < pivotEnvelope(course.id).top && (course.id === "SL" || course.id === "GS" || v > PIVOT_SPEED_SHARE * allowed);
  // Same gate guard as the earlier driver: it only unwinds a steer that
  // would carry the skier out of the opening of the next gate.
  const raw = clamp(skid ? pivotSteer(course.id, v, lateralWanted) : wanted, -.97, .97);
  let steer = guardGateSteer(raw, course.gates[nextGate], s);
  // The guard's correction is a modest steer (at most 0.75), below the
  // pivot range: braking with it would be a snowplough. Where the pivot
  // is available the racer corrects with a full pivot instead, and it only
  // brakes for a pivot when its steer is in the pivot range.
  let pivoting = skid && Math.abs(steer) >= PIVOT_STEER[0];
  if (steer !== raw && Math.abs(steer) > .5 && v > PIVOT_MIN_SPEED && v < pivotEnvelope(course.id).top) {
    steer = Math.sign(steer) * PIVOT_STEER[1]; pivoting = true;
  }
  return { steer, push: v < 4.5, tuck: v < allowed - TUCK_MARGIN && Math.abs(steer) < .6,
    brake: pivoting || (v > allowed + BRAKE_MARGIN && Math.abs(steer) < BRAKE_MAX_STEER), jump: false };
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
