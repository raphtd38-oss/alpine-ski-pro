import { guardGateSteer } from "./gate-steer-guard";
import { EQUIPMENT, gradient, terrainHeight } from "./course";
import { DISCIPLINE_PHYSICS } from "./discipline-physics";
import { gateLocal } from "./gate-frame";
import { measuredRacingLine, measuredRacingTargets, raceSpline } from "./race-spline";
import { indexAtZ, nearestSample, RACING_LINE_STEP_M, sampleAt, type RacingLine } from "./racing-line";
import { clamp, type Controls, type Course, type SkierState, type Gate } from "./types";
import { fullSteerAcceleration, steerForAcceleration } from "./steer-response";
import { FALL_RATE, PIVOT_STEER, pivotLateral, pivotSpeedLimit } from "./athlete/dynamics";

type Point = { x: number; z: number };
const tune = (k: string, d: number) => +(((globalThis as any).process?.env?.[k]) ?? d);
const FEEL_LEAD = tune("LEAD", 0);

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

/** How each discipline's racer plans and follows its line (values and scans:
 * docs/JALON1_PORTES.md, docs/CHANGEMENT_DE_CARRE.md, docs/VITESSE_REELLE.md).
 * - `margin`: share of the full-steer acceleration it plans to use. That
 *   acceleration is the athlete's measured steady-turn response for the
 *   discipline's skis (src/game/steer-response.ts).
 * - `preview`: steering response time it anticipates (edge set-up, s).
 * - `lineGain`: heading correction per metre off the line, scaled by speed
 *   (1/m·m/s).
 * - `headingTime`: time constant of the heading correction, s per m/s. */
const RACER: Record<keyof typeof DISCIPLINE_PHYSICS, { margin: number; preview: number; lineGain: number; headingTime: number }> = {
  SL: { margin: tune("M_SL",.66), preview: tune("P_SL",.28), lineGain: tune("L_SL",3), headingTime: tune("H_SL",.45) },
  GS: { margin: tune("M_GS",.8), preview: tune("P_GS",.35), lineGain: tune("L_GS",2), headingTime: tune("H_GS",.5) },
  SG: { margin: tune("M_SG",.8), preview: tune("P_SG",.35), lineGain: tune("L_SG",3), headingTime: tune("H_SG",.75) },
  DH: { margin: tune("M_DH",.6), preview: tune("P_DH",.35), lineGain: tune("L_DH",2), headingTime: tune("H_DH",.75) },
};
/** What the braking skis give (m/s², measured on the four courses, drag
 * included) before the slope takes its share: 9.81·sin of the pitch. On a
 * 27° wall 1 m/s² is left. */
const BRAKE_FORCE = 5, BRAKE_LEAST = .4;
/** Heading error gain; its time constant is `headingTime` above. The
 * edges take a few tenths of a second to change sides: a shorter constant
 * made the racer swing from full steer to full steer across the line
 * (docs/TRACAGE_COUPE_DU_MONDE.md, « Robustesse du pilote »). */
const HEADING_GAIN = 1.1;
/** The racer corrects the gap to the line it will have after this time
 * at its present heading, not the gap it has now (s). */
const LATERAL_PREVIEW_S = .35;
/** Speeds (m/s) between which the pull of a side slope starts to count: in the
 * first pushes the skis still run straight. */
const PULL_FROM = 3, PULL_OVER = 5;
/** Speed margins (m/s): tuck below the planned speed, brake above it (only
 * while not at full steer: braking skids the skis and spends grip). */
const TUCK_MARGIN = 1, BRAKE_MARGIN = .3, BRAKE_MAX_STEER = .85;
/** Pivoted turn (brake while steering): when the line asks this many times
 * the full-steer carve, above this speed (m/s) and above this share of the
 * planned speed (a slow racer keeps its speed and carves wide instead). */
const PIVOT_DEMAND = 1.3, PIVOT_MIN_SPEED = 6, PIVOT_SPEED_SHARE = .75;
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
/** The sample of the racing line nearest to the skier, searched around
 * the skier's z (the line can run across the downhill axis). */
function nearest(line: RacingLine, s: Pick<SkierState, "x" | "z">) {
  return nearestSample(line, s.x, s.z, indexAtZ(line, s.z - 15), indexAtZ(line, s.z + 15));
}
/** Height of the skis above the snow from which the racer is in the air (m). */
export const AIRBORNE_M = .05;
/** Half length over which a crest is measured (m), and the bend radius (m)
 * from which it fully counts: a straight run over it may fly. */
const CREST_HALF_M = 6, CREST_BEND_M = 300;
interface Ground {
  /** Pull of the slope across the line, m/s², positive towards its +x side. */
  pull: Float64Array;
  /** Share of the weight pressing the skis on the snow. */
  press: Float64Array;
  /** Deceleration left to a braking racer along the line, m/s². */
  brake: Float64Array;
  /** Share of the weight a crest takes off the skis, per (m/s)². */
  crest: Float64Array;
  /** Speed at which the racer holds the bend (`bendSpeed`), m/s, by calmness. */
  hold: Map<number, Float64Array>;
}
const grounds = new WeakMap<RacingLine, Ground>();
/** The slope under each sample of the racing line. */
function ground(line: RacingLine, course: Course): Ground {
  const cached = grounds.get(line);
  if (cached) return cached;
  const n = line.samples.length, pull = new Float64Array(n), press = new Float64Array(n), crest = new Float64Array(n), brake = new Float64Array(n);
  line.samples.forEach((p, i) => {
    const [gx, gz] = gradient(p.x, p.z, course), sin = Math.sin(p.heading), cos = Math.cos(p.heading);
    const height = (d: number) => terrainHeight(p.x + sin * d, p.z + cos * d, course);
    press[i] = 1 / Math.hypot(1, gx, gz);
    pull[i] = -9.81 * (gx * cos - gz * sin) * press[i];
    brake[i] = Math.max(BRAKE_LEAST, BRAKE_FORCE + 9.81 * (gx * sin + gz * cos) / Math.hypot(1, gx * sin + gz * cos));
    crest[i] = Math.max(0, (2 * height(0) - height(CREST_HALF_M) - height(-CREST_HALF_M)) / CREST_HALF_M ** 2) * press[i] ** 2 / 9.81;
  });
  const made = { pull, press, brake, crest, hold: new Map() };
  grounds.set(line, made);
  return made;
}
/** Speeds tried for a bend: from, to and step (m/s). */
const BEND_SPEEDS = [4, 45, .5] as const;
/** Highest speed (m/s) at which the racer holds the bend at sample `i` with
 * its margin: the skis give v²·c plus, uphill, the pull of the slope, and
 * they grip in proportion to what presses them on the snow. A carved arc has
 * a smallest radius at any speed, so a tight bend may leave that margin at no
 * speed: the racer then takes the speed that leaves the most. Slowing further
 * would only weaken the edges (docs/VITESSE_REELLE.md). */
function bendSpeed(course: Course, line: RacingLine, i: number, calm: number) {
  const slope = ground(line, course);
  let hold = slope.hold.get(calm);
  if (!hold) slope.hold.set(calm, hold = new Float64Array(line.samples.length));
  if (hold[i]) return hold[i];
  const bend = line.samples[i].curvature, c = Math.max(1e-4, Math.abs(bend)), pivot = pivotEnvelope(course.id);
  const uphill = -Math.sign(bend) * slope.pull[i], share = RACER[course.id].margin * calm * slope.press[i];
  // A bend tighter than the carve's arc is pivoted, below the pivot's top speed.
  if (c > pivot.carveCurvature && c < PIVOT_MARGIN * pivot.curvature)
    return hold[i] = Math.min(pivot.top, Math.sqrt(Math.max(1, share * pivot.lateral - uphill) / c));
  const light = slope.crest[i] * Math.min(1, c * CREST_BEND_M), [from, to, step] = BEND_SPEEDS;
  let most = -Infinity, best: number = from;
  for (let u = to; u >= from; u -= step) {
    const need = u * u * c + uphill;
    if (need <= 0) return hold[i] = u;
    const reserve = share * (1 - light * u * u) * fullSteerAcceleration(course.id, u) / need;
    if (reserve >= 1) return hold[i] = u;
    if (reserve > most) { most = reserve; best = u; }
  }
  return hold[i] = best;
}
/** Speed the racer can carry now and still hold every bend ahead. */
export function plannedSpeed(course: Course, s: Pick<SkierState, "x" | "z" | "vx" | "vz">, calm = 1) {
  const line = measuredRacingLine(course.gates, course.length), k = nearest(line, s);
  const v = Math.hypot(s.vx, s.vz), from = line.samples[k].s, slope = ground(line, course);
  let allowed = Infinity, i = k, shed = 0;
  for (let d = 2; d <= Math.max(30, v * 3); d += 2) {
    while (i + 1 < line.samples.length && line.samples[i + 1].s <= from + d) i++;
    shed += 2 * 2 * slope.brake[i];
    allowed = Math.min(allowed, Math.sqrt(bendSpeed(course, line, i, calm) ** 2 + shed));
  }
  return allowed;
}

/** How far ahead the racer feels the line coming (s), and in what steps. */
const FEEL_AHEAD_S = 1.2, FEEL_STEP_S = .06;
/** Time (s) a gap between the racer's turn and the line's is expected to last. */
const GAP_LASTS_S = tune("GAP", .4);
/** Mean side acceleration (m/s²) of the skis along the line over the coming
 * moments, weighted as a body that tips over at FALL_RATE has to weigh them. */
function lineAhead(line: RacingLine, from: number, v: number) {
  let sum = 0, all = 0;
  for (let t = 0; t <= FEEL_AHEAD_S; t += FEEL_STEP_S) {
    const w = Math.exp(-FALL_RATE * t);
    sum += w * sampleAt(line, from + v * (t + FEEL_LEAD)).curvature; all += w;
  }
  return v * v * sum / all;
}
/** What the racer expects (Controls.ahead): the line's arc, and for a while the
 * gap between the arc he is setting and the one the line asks him to set. */
export const expected = (line: number, set: number, asked: number) => line + (set - asked) * FALL_RATE / (FALL_RATE + 1 / GAP_LASTS_S);

/** Test skier, explicitly enabled in the inspector. It has the same four
 * inputs as a player: it reads the racing line ahead (curvature over its
 * steering response time), corrects its heading towards the line, and
 * plans its speed from the bends ahead and its measured steering limit.
 * `calm`: share of its speed margin it uses (1: racing pace). */
export function raceLineControls(s: SkierState, course: Course, nextGate: number, calm = 1): Controls {
  if (course.gates[0]?.heading === undefined) return legacyRaceLineControls(s, course, nextGate);
  const line = measuredRacingLine(course.gates, course.length), { preview, lineGain, headingTime } = RACER[course.id];
  const v = Math.hypot(s.vx, s.vz);
  const psi = v > 1.5 ? Math.atan2(s.vx, s.vz) : s.heading;
  const first = nearest(line, s), here = line.samples[first], lead = Math.max(1.5, v * preview), step = lead / 4 / RACING_LINE_STEP_M;
  const slope = ground(line, course);
  let feedForward = 0, pull = 0;
  for (let k = 1; k <= 4; k++) {
    feedForward += sampleAt(line, here.s + lead * k / 4).curvature / 4;
    pull += slope.pull[Math.min(slope.pull.length - 1, first + Math.round(k * step))] / 4;
  }
  // Signed distance to the line, positive on its +x side when heading
  // downhill, a short time ahead at the present heading.
  const lateral = (s.x - here.x) * Math.cos(here.heading) - (s.z - here.z) * Math.sin(here.heading)
    + LATERAL_PREVIEW_S * v * Math.sin(psi - here.heading);
  // The heading the line has here, not ahead: aimed at the heading ahead, a
  // long turn was asked for half as much again as its line, and ran up to
  // 1.8 m inside of it, onto the pole (docs/VITESSE_REELLE.md).
  const goal = here.heading - Math.atan(lineGain * lateral / Math.max(4, v));
  const error = Math.atan2(Math.sin(goal - psi), Math.cos(goal - psi));
  const curvature = feedForward + HEADING_GAIN * error / Math.max(3, v * headingTime);
  // What the slope gives across the line, the edges do not have to: they give
  // the rest, or more where the line climbs against it.
  const lateralWanted = Math.max(9, v * v) * curvature - pull * clamp((v - PULL_FROM) / PULL_OVER, 0, 1);
  // The steer that holds this acceleration at this speed, read from the
  // athlete's measured steady-turn response (not a straight line: the
  // edge grips more than in proportion near full steer).
  const wanted = steerForAcceleration(course.id, v, lateralWanted);
  // A bend tighter than the carved arc holds is skidded: the racer brakes
  // while steering, which pivots the skis (src/game/athlete/dynamics.ts).
  const allowed = plannedSpeed(course, s, calm);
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
  // In the air the skis steer nothing: the racer holds them flat, so that
  // they do not catch an edge where they land.
  if (s.height > AIRBORNE_M) steer = 0;
  const ahead = lineAhead(line, here.s, v) + v * v * (curvature - feedForward) * FALL_RATE / (FALL_RATE + 1 / GAP_LASTS_S);
  return { steer, ahead, push: v < 4.5, tuck: v < allowed - TUCK_MARGIN && Math.abs(steer) < .6,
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
