import { guardGateSteer } from "./gate-steer-guard";
import { EQUIPMENT, gradient, terrainHeight } from "./course";
import { DISCIPLINE_PHYSICS } from "./discipline-physics";
import { gateLocal } from "./gate-frame";
import { measuredRacingLine, measuredRacingTargets, raceSpline } from "./race-spline";
import { indexAtZ, nearestSample, RACING_LINE_STEP_M, sampleAt, type RacingLine } from "./racing-line";
import { clamp, massSpeed, type Controls, type Course, type Gate, type SkierState } from "./types";
import { fullSteerAcceleration, steerForAcceleration } from "./steer-response";
import { AHEAD_STEP_S } from "./athlete/body-path";
import { turnLoss } from "./turn-loss";
import { ARC_WIDTH, ATTACK_EARLY, ATTACK_LATE, ATTACK_S } from "./athlete/dynamics";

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
/** Inverse of the athlete's steady turn: the edge angle whose snow platform
 * holds the requested lateral acceleration (balance: tan Φ = a/g), or whose
 * carved radius R_sc·cos(edge) is short enough at this speed, whichever is larger. */
export function steerForLateral(lateral:number,speed:number,discipline:keyof typeof DISCIPLINE_PHYSICS){
  const a=Math.abs(lateral);
  if(a<1e-3) return 0;
  const platform=Math.max(0,Math.atan(a/(PLATFORM_SHARE*9.81))-BASE_FRICTION_ANGLE);
  const radius=speed*speed/a, sidecut=ARC_WIDTH[discipline]*EQUIPMENT[discipline].radius;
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
 * - `headingTime`: time constant of the heading correction (s), over `least`
 *   metres at the least.
 * - `late`: share of the full-steer acceleration from which he is late on his
 *   line (see LATE_OVER).
 * - `leans`: side acceleration (m/s²) his body gets ready for, at the most.
 * - `gapLasts`: time (s) a gap between his turn and the line's is expected to last.
 *
 * A slalom turn is over in nine tenths of a second, before the load of its start
 * has gone: the skis then give half as much again as in a long steady turn, the
 * body stays nearly upright over them instead of following them across, and what
 * he corrects is over before his body could answer it (docs/SLALOM_REEL.md). */
const RACER: Record<keyof typeof DISCIPLINE_PHYSICS, { margin: number; preview: number; lineGain: number; headingTime: number; least: number; late: number; leans: number; gapLasts: number }> = {
  SL: { margin: 1.5, preview: .35, lineGain: 1.5, headingTime: .2, least: 2, late: 1.5, leans: 13.5, gapLasts: .05 },
  GS: { margin: .95, preview: .32, lineGain: 1.5, headingTime: .5, least: 3, late: .9, leans: Infinity, gapLasts: .4 },
  SG: { margin: .95, preview: .28, lineGain: 2, headingTime: .75, least: 3, late: .9, leans: Infinity, gapLasts: .4 },
  DH: { margin: .8, preview: .28, lineGain: 2, headingTime: .75, least: 3, late: .9, leans: Infinity, gapLasts: .4 },
};
/** Share of this margin counted on for a player whose edges the game doses
 * (edge-dosage.ts): his keys come a little early or late, and what the skis can
 * still give then has to bring him back on his line. */
export const FOR_A_PLAYER: Record<keyof typeof DISCIPLINE_PHYSICS, number> = { SL: .8, GS: .95, SG: .85, DH: 1 };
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
const PULL_FROM = 1, PULL_OVER = 3;
/** Speed margins (m/s): tuck below the planned speed, brake above it (only
 * while not at full steer: braking skids the skis and spends grip). */
const TUCK_MARGIN = 1, BRAKE_MARGIN = .3;
/** Steer from which he is in a turn: there he checks his speed with his skis
 * (Controls.check), elsewhere by braking. */
const TURNING_STEER = .25;
/** The sample of the racing line nearest to the skier, searched around
 * the skier's z (the line can run across the downhill axis). */
function nearest(line: RacingLine, s: Pick<SkierState, "x" | "z">) {
  return nearestSample(line, s.x, s.z, indexAtZ(line, s.z - 15), indexAtZ(line, s.z + 15));
}
/** Height of the skis above the snow from which the racer is in the air (m). */
export const AIRBORNE_M = .05;
/** Half length over which a crest is measured (m), and the bend radius (m)
 * from which it fully counts: a straight run over it may fly; and how far on
 * each side (m) the snow around counts too. */
const CREST_HALF_M = 6, CREST_BEND_M = 300, CREST_OVER_M = 20;
interface Ground {
  /** Pull of the slope across the line, m/s², positive towards its +x side. */
  pull: Float64Array;
  /** Share of the weight pressing the skis on the snow. */
  press: Float64Array;
  /** Share of the weight a crest takes off the skis, per (m/s)². */
  crest: Float64Array;
  /** What the slope gives him along the line, m/s². */
  fall: Float64Array;
  /** Speed at which the racer holds the bend (`bendSpeed`), m/s, by calmness. */
  hold: Map<number, Float64Array>;
  /** His speeds along the line (`speedPlan`), by calmness. */
  plans: Map<number, SpeedPlan>;
}
interface SpeedPlan {
  /** Highest speed (m/s) at each sample from which he still holds every bend after it. */
  most: Float64Array;
  /** The turns of the line, and the one each sample is in (-1: none). */
  turns: Turn[]; turnAt: Int32Array;
}
/** A turn of the line: its side and the sample where it starts. */
interface Turn { side: number; from: number }
const grounds = new WeakMap<RacingLine, Ground>();
/** The slope under each sample of the racing line. */
function ground(line: RacingLine, course: Course): Ground {
  const cached = grounds.get(line);
  if (cached) return cached;
  const n = line.samples.length, pull = new Float64Array(n), press = new Float64Array(n), crest = new Float64Array(n), fall = new Float64Array(n), round = new Float64Array(n);
  line.samples.forEach((p, i) => {
    const [gx, gz] = gradient(p.x, p.z, course), sin = Math.sin(p.heading), cos = Math.cos(p.heading);
    const height = (d: number) => terrainHeight(p.x + sin * d, p.z + cos * d, course);
    press[i] = 1 / Math.hypot(1, gx, gz);
    pull[i] = -9.81 * (gx * cos - gz * sin) * press[i];
    fall[i] = -9.81 * (gx * sin + gz * cos) / Math.hypot(1, gx * sin + gz * cos);
    round[i] = (2 * height(0) - height(CREST_HALF_M) - height(-CREST_HALF_M)) / CREST_HALF_M ** 2 * press[i] ** 2 / 9.81;
  });
  // A short crest leaves him light for a moment only, and he hardly drifts: what
  // counts is the whole of what he goes over.
  const over = CREST_OVER_M;
  for (let i = 0; i < n; i++) {
    let sum = 0, seen = 0;
    for (let j = i; j >= 0 && line.samples[i].s - line.samples[j].s <= over; j--, seen++) sum += round[j];
    for (let j = i + 1; j < n && line.samples[j].s - line.samples[i].s <= over; j++, seen++) sum += round[j];
    crest[i] = Math.max(0, sum / seen);
  }
  const made = { pull, press, crest, fall, hold: new Map(), plans: new Map() };
  grounds.set(line, made);
  return made;
}
/** Share of the most reserve any speed leaves in a tight bend that the racer is content with. */
const NEAR_MOST = .95;
/** Speeds tried for a bend (m/s): from the slowest at which his skis still carve
 * (slower, his legs turn them and they skid: no racer plans that), by steps. */
const SLOWEST_BEND = { SL: 7, GS: 11, SG: 16, DH: 16 } as const, BEND_SPEEDS = [45, .5] as const;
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
  const bend = line.samples[i].curvature, c = Math.max(1e-4, Math.abs(bend));
  const uphill = -Math.sign(bend) * slope.pull[i], share = RACER[course.id].margin * calm * slope.press[i];
  const light = slope.crest[i] * Math.min(1, c * CREST_BEND_M), from = SLOWEST_BEND[course.id], [to, step] = BEND_SPEEDS;
  const reserve = (u: number) => { const need = u * u * c + uphill; return need <= 0 ? Infinity : share * (1 - light * u * u) * fullSteerAcceleration(course.id, u) / need; };
  let most = -Infinity;
  for (let u = to; u >= from; u -= step) most = Math.max(most, reserve(u));
  const enough = Math.min(1, NEAR_MOST * most);
  let u: number = to;
  while (u > from && reserve(u) < enough) u -= step;
  return hold[i] = u;
}
/** Bend (1/m) under which he runs straight. */
const STRAIGHT_BEND = 1 / 400;
/** Share of its tightest bend from which a turn is one, and side acceleration
 * (m/s²) of the turns that count as such. */
const TURN_FROM = .2, LEAST_TURN = 7;
/** Share he counts on of the speed his skis can shed in a turn when he turns them
 * across his way, and speed (m/s) over the planned one that makes him do it fully. */
const CHECK_COUNTS = .45, CHECK_OVER = 1;
/** Share of the speed a turn holds under which he does not slow down for it. */
const LEAST_PACE = .92;
/** What the air takes (1/m) and the snow under gliding skis (m/s²). */
const AIR_LOSS = .0021, GLIDE_LOSS = .18;
/** What a carving racer gains (m/s²) at this speed at a sample of the line. */
const carvingGain = (course: Course, slope: Ground, i: number, bend: number, v: number) =>
  slope.fall[i] - GLIDE_LOSS - turnLoss(EQUIPMENT[course.id].length, EQUIPMENT[course.id].radius) * bend * v * v - AIR_LOSS * v * v;
/** His speeds for the whole line. He sheds speed in the turns, by setting his
 * skis a little across his way (ATTACK_EARLY); between them he only gathers it. */
function speedPlan(course: Course, line: RacingLine, calm: number): SpeedPlan {
  const slope = ground(line, course), known = slope.plans.get(calm);
  if (known) return known;
  const p = line.samples, n = p.length, most = new Float64Array(n), turns: Turn[] = [], turnAt = new Int32Array(n).fill(-1);
  const sideOf = (i: number) => Math.abs(p[i].curvature) < STRAIGHT_BEND ? 0 : Math.sign(p[i].curvature);
  for (let i = 0, j = 0; i < n; i = j) {
    const side = sideOf(i);
    let top = 0;
    for (j = i; j < n && sideOf(j) === side; j++) top = Math.max(top, Math.abs(p[j].curvature));
    let from = i, to = j - 1;
    while (Math.abs(p[from].curvature) < TURN_FROM * top) from++;
    while (Math.abs(p[to].curvature) < TURN_FROM * top) to--;
    if (!side || top * bendSpeed(course, line, from, calm) ** 2 < LEAST_TURN) continue;
    turnAt.fill(turns.length, from, to + 1);
    turns.push({ side, from });
  }
  // Slower than this no turn asks him to be: where the slope gives more than he
  // can shed, he takes the turns as fast as they come, on a wider line.
  const least = new Float64Array(n), holds = turns.map(t => { let v = Infinity; for (let i = t.from; turnAt[i] === turnAt[t.from] && i < n; i++) v = Math.min(v, bendSpeed(course, line, i, calm)); return v; });
  for (let i = n - 1, next = Infinity; i >= 0; i--) { if (turnAt[i] >= 0) next = holds[turnAt[i]]; least[i] = Number.isFinite(next) ? LEAST_PACE * next : 0; }
  let square = bendSpeed(course, line, n - 1, calm) ** 2;
  most[n - 1] = Math.sqrt(square);
  for (let i = n - 2; i >= 0; i--) {
    const v = Math.sqrt(square), bend = Math.abs(p[i].curvature);
    const turn = turns[turnAt[i]], early = turn ? 1 - clamp((p[i].s - p[turn.from].s) / Math.max(6, ATTACK_S[course.id] * v), 0, 1) : 0;
    const shed = !turn ? 0 : CHECK_COUNTS * bend * square * Math.sin(ATTACK_LATE + (ATTACK_EARLY[course.id] - ATTACK_LATE) * early * early * (3 - 2 * early));
    square = Math.min(bendSpeed(course, line, i, calm) ** 2, Math.max(9, least[i] ** 2, square + 2 * (shed - carvingGain(course, slope, i, bend, v)) * (p[i + 1].s - p[i].s)));
    most[i] = Math.sqrt(square);
  }
  const plan = { most, turns, turnAt };
  slope.plans.set(calm, plan);
  return plan;
}
/** Mean speed of the skis against that of the body, whose path is shorter
 * (measured on regular sets: within a slalom turn it goes from .96 to 1.2). */
const SKIS_LONGER: Record<Course["id"], number> = { SL: 1.065, GS: 1.025, SG: 1.01, DH: 1.005 };
/** The speed he plans with: his body's, which does not surge at each turn as
 * the one of his skis does, brought back to theirs. */
function paceOf(s: SkierState, course: Course) {
  return s.mechanics?.sway ? SKIS_LONGER[course.id] * massSpeed(s) : Math.hypot(s.vx, s.vz);
}
/** Speed the racer can carry now and still hold every bend ahead, on the snow of
 * the day: where it holds less, he plans each bend for what it holds. */
export function plannedSpeed(course: Course, s: Pick<SkierState, "x" | "z" | "snowHold">, calm = 1) {
  const line = measuredRacingLine(course.gates, course.length);
  return speedPlan(course, line, calm * (s.snowHold ?? 1)).most[nearest(line, s)];
}
/** Late on his line (`late`), he asks for more than his skis can turn: the
 * further share over which he checks his speed for it. He loses time rather than
 * the gate. */
const LATE_OVER = .3;
/** How many steps ahead (AHEAD_STEP_S) the racer feels the line coming. */
const AHEAD_STEPS = 30;
/** Side accelerations (m/s²) a racer gets ready for: those that come, and for a
 * while the `gap` between his turn and that one. */
export function expects(id: Course["id"], ahead: readonly number[], gap: number, full: number) {
  const most = Math.min(full, RACER[id].leans), lasts = RACER[id].gapLasts;
  return ahead.map((a, k) => clamp(a + gap * Math.exp(-k * AHEAD_STEP_S / lasts), -most, most));
}
/** Side accelerations (m/s²) of the line over the coming moments. */
const coming = (line: RacingLine, from: number, v: number) =>
  Array.from({ length: AHEAD_STEPS }, (_, k) => v * v * sampleAt(line, from + v * k * AHEAD_STEP_S).curvature);

/** Test skier, explicitly enabled in the inspector. It has the same four
 * inputs as a player: it reads the racing line ahead (curvature over its
 * steering response time), corrects its heading towards the line, and
 * plans its speed from the bends ahead and its measured steering limit.
 * `calm`: share of its speed margin it uses (1: racing pace). */
export function raceLineControls(s: SkierState, course: Course, nextGate: number, calm = 1): Controls {
  if (course.gates[0]?.heading === undefined) return legacyRaceLineControls(s, course, nextGate);
  const line = measuredRacingLine(course.gates, course.length), { preview, lineGain, headingTime, least, late } = RACER[course.id];
  const v = Math.hypot(s.vx, s.vz), pace = paceOf(s, course), snow = s.snowHold ?? 1, most = snow * fullSteerAcceleration(course.id, v);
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
  const curvature = feedForward + HEADING_GAIN * error / Math.max(least, v * headingTime);
  // What the slope gives across the line, the edges do not have to: they give
  // the rest, or more where the line climbs against it.
  const lateralWanted = Math.max(9, v * v) * curvature - pull * clamp((v - PULL_FROM) / PULL_OVER, 0, 1);
  // The steer that holds this acceleration at this speed, read from the
  // athlete's measured steady-turn response (not a straight line: the
  // edge grips more than in proportion near full steer).
  const wanted = steerForAcceleration(course.id, v, lateralWanted / snow);
  const allowed = plannedSpeed(course, s, calm);
  // Same gate guard as the earlier driver: it only unwinds a steer that
  // would carry the skier out of the opening of the next gate.
  let steer = clamp(wanted, -.97, .97);
  // Too fast for what comes, he sets his skis a little across his way in the
  // turn, as racers do on a tight set: he goes on turning, and loses speed.
  const over = pace - allowed, turning = Math.abs(steer) > TURNING_STEER;
  // Late on his line, he asks for more than his skis can turn: he checks his
  // speed too, and loses time rather than the gate.
  const asks = Math.abs(lateralWanted) / Math.max(1, most);
  const check = clamp(Math.max(over / CHECK_OVER, (asks - late) / LATE_OVER), 0, 1);
  // In the air the skis steer nothing: the racer holds them flat, so that
  // they do not catch an edge where they land.
  if (s.height > AIRBORNE_M) steer = 0;
  const ahead = expects(course.id, coming(line, here.s, v), v * v * (curvature - feedForward), most);
  return { steer, ahead, check, push: v < 4.5, tuck: pace < allowed - TUCK_MARGIN && Math.abs(steer) < .6,
    brake: !turning && over > BRAKE_MARGIN, jump: false };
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
