import { guardGateSteer } from "./gate-steer-guard";
import { EQUIPMENT, gradient, measuredTerrain, terrainHeight } from "./course";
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
/** Restrict a nearest-point search to the segment of the line that belongs
 * to the current gate. The allowance is in metres of arc length, not z:
 * a vertical combination may cross the same downhill station twice. */
export function nearestGateSegment(line: RacingLine, s: Pick<SkierState,"x"|"z">,
  previous: number, next: number, allowance = 3) {
  const start = line.samples[previous].s - allowance;
  const end = line.samples[next].s + allowance;
  let lo=previous,hi=next;
  while(lo>0 && line.samples[lo-1].s>=start)lo--;
  while(hi+1<line.samples.length && line.samples[hi+1].s<=end)hi++;
  return nearestSample(line,s.x,s.z,lo,hi);
}
const gateKnots = new WeakMap<RacingLine, number[]>();
function nearest(line: RacingLine, s: Pick<SkierState, "x" | "z">, course?: Course, nextGate?: number) {
  // For ordinary turns retain the proven position-based follower. Around
  // a vertical combination, the z window can include an already passed
  // leg of the line or a different gate across the same slalom corridor.
  if(course?.id==="SL" && nextGate!==undefined && nextGate<course.gates.length &&
     (course.gates[nextGate]?.vertical || course.gates[nextGate-1]?.vertical)) {
    let knots=gateKnots.get(line);
    if(!knots) {
      const targets=measuredRacingTargets(course.gates,course.length);
      knots=[0];
      let cursor=1;
      for(let i=1;i<targets.length;i++) {
        const target=targets[i];
        let found=-1;
        for(let j=cursor;j<line.knots.length;j++) {
          const p=line.samples[line.knots[j]];
          if(Math.hypot(p.x-target.x,p.z-target.z)<1e-4){found=j;break;}
        }
        if(found<0){knots=undefined;break;}
        knots.push(line.knots[found]);cursor=found+1;
      }
      if(knots)gateKnots.set(line,knots);
    }
    if(knots && knots[nextGate+1]!==undefined)
      return nearestGateSegment(line,s,knots[nextGate],knots[nextGate+1],2);
  }
  return nearestSample(line, s.x, s.z, indexAtZ(line, s.z - 15), indexAtZ(line, s.z + 15));
}

/** A convex crest unloads the skis: normal acceleration decreases by
 * approximately v² times the vertical curvature. Only limit crests where
 * the racing line also needs to change direction. Keep straight downhill
 * jumps free; speed is not globally capped. The 22 m/s DH floor preserves
 * the existing medium-speed controller, rather than slowing every jump. */
export function crestSpeedLimit(discipline: "GS"|"DH", verticalCurvature: number, headingChange: number) {
  if(verticalCurvature>=-.018 || Math.abs(headingChange)<.12)return Infinity;
  const maxNormalDemand=discipline==="GS"?6:7.5;
  return Math.max(discipline==="GS"?10:22,Math.sqrt(maxNormalDemand/-verticalCurvature));
}
const crestProfiles = new WeakMap<RacingLine, {s:number;speed:number}[]>();
function crestProfile(course: Course,line: RacingLine) {
  const existing=crestProfiles.get(line);
  if(existing)return existing;
  const risks:{s:number;speed:number}[]=[];
  if((course.id==="GS"||course.id==="DH") && measuredTerrain(course)) {
    // Smooth over 12 m: the measured terrain is piecewise triangular,
    // so using the gradient of a single triangle would misidentify jumps.
    const ds=6;
    for(let s=ds;s<line.length-ds;s+=2) {
      const a=sampleAt(line,s-ds),b=sampleAt(line,s),c=sampleAt(line,s+ds);
      const h=(p:Point)=>terrainHeight(p.x,p.z,course);
      const slopeA=(h(b)-h(a))/Math.max(.1,b.s-a.s);
      const slopeB=(h(c)-h(b))/Math.max(.1,c.s-b.s);
      const k=(slopeB-slopeA)/ds;
      const before=sampleAt(line,s-10),after=sampleAt(line,s+14);
      const delta=Math.atan2(Math.sin(after.heading-before.heading),Math.cos(after.heading-before.heading));
      const speed=crestSpeedLimit(course.id,k,delta);
      if(Number.isFinite(speed))risks.push({s,speed});
    }
  }
  crestProfiles.set(line,risks);
  return risks;
}
/** Speed the racer can carry now and still hold every bend ahead. */
export function plannedSpeed(course: Course, s: Pick<SkierState, "x" | "z" | "vx" | "vz">, nextGate?:number) {
  const line = measuredRacingLine(course.gates, course.length), k = nearest(line, s, course, nextGate);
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
  // Begin braking before a crest, not after losing the snow contact.
  // Never apply this to the SG or to a synthetic test course.
  for(const risk of crestProfile(course,line)) {
    const d=risk.s-from;
    if(d < -4 || d > Math.max(50,v*4))continue;
    allowed=Math.min(allowed,Math.sqrt(risk.speed**2+2*BRAKE_DECEL*Math.max(0,d-5)));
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
  const here = line.samples[nearest(line, s, course, nextGate)];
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
  const lateralWanted = Math.max(9, v * v) * curvature;
  const wanted = steerForAcceleration(course.id, v, lateralWanted);
  // A bend tighter than the carved arc holds is skidded: the racer brakes
  // while steering, which pivots the skis (src/game/athlete/dynamics.ts).
  const allowed = plannedSpeed(course, s, nextGate);
  const skid = Math.abs(lateralWanted) > PIVOT_DEMAND * fullSteerAcceleration(course.id, v) && v > PIVOT_MIN_SPEED
    && v < pivotEnvelope(course.id).top && v > PIVOT_SPEED_SHARE * allowed;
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
