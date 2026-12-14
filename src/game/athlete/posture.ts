import { clamp } from "../types";
import { RAD, SHANK, STANCE_HALF, THIGH, type AthleteSample } from "./anatomy";
import { ANKLE_ABOVE_BASE } from "./ski";

/* Posture drawn from the forces (milestone 4, docs/JALON4_BIOMECANIQUE.md).
 *
 * The reduced multibody of dynamics.ts carries the loads: per-ski contact,
 * leg compression, edge, pitch and yaw. Its pelvis keeps the narrow stance of
 * that model, which leaves the body about half as inclined as the snow
 * reaction requires. This module solves, from the same forces, the posture
 * the athlete must take to stay in balance: the centre of mass on the line
 * of the snow reaction through the centre of pressure, the support leg at the
 * flexion the leg mechanics give it, the inner leg folded to its ski. It is
 * computed in the physics step and drawn by the renderer; it does not act
 * back on the contact mechanics. */

/** Lateral offset of each HM08 hip centre from the pelvis origin, and its
 * height above it (the closed leg chain of dynamics.ts and the renderer). */
export const HIP_HALF = .1143, HIP_RISE = .0095, HIP_FORWARD = .0544;
/** Pelvis origin behind the boots, upright and in a full tuck. */
export const PELVIS_BACK = .165, PELVIS_TUCK_BACK = .12;
/** Segment fractions after Winter (Biomechanics and Motor Control of Human
 * Movement, 4th ed., table 4.1): head-arms-trunk 0.678 of the body mass, its
 * centre of mass 0.33 m above the hips for this 1.82 m athlete; each leg
 * 0.161, its centre of mass at 0.447 of the hip-ankle line from the hip. */
export const HAT_MASS = .678, HAT_REACH = .33, LEG_MASS = .161, LEG_COM = .447;
/** The five spinal bones share the lateral bend; the head-arms-trunk centre
 * of mass sits about this far along it. */
const SPINE_SHARE = .6;
/** Pelvis roll and upper-trunk roll as shares of the whole-body inclination:
 * the trunk stays more upright than the legs (hip angulation). */
export const PELVIS_ROLL = .75, TRUNK_ROLL = .5;
/** Lateral bend of the spine allowed (rad): about 35° in the adult
 * (AAOS, Joint Motion: Method of Measuring and Recording, 1965). */
export const SPINE_BEND = 32 * RAD;
/** Largest whole-body inclination drawn (rad). */
export const MAX_INCLINE = 68 * RAD;
/** Lead of the inclination over the reaction at full steer (rad): the
 * athlete falls into the turn before the edges build the force. */
const LEAD = .10;
/** Time constants (s) of the snow forces and of the load share read by the
 * athlete, and natural frequency (rad/s) of the inclination. Tuned on the
 * Cortina Super-G (docs/JALON4_BIOMECANIQUE.md): the drawn inclination
 * trails the reaction by about 50 ms, its angular acceleration stays below
 * 50 rad/s² 99 % of the time. */
const FORCE_LAG = .03, SHARE_LAG = .10, INCLINE_RATE = 25;
/** Natural frequency (rad/s) of the pelvis toward the balanced posture
 * (lateral acceleration below 20 m/s² 99 % of the time), and the share of
 * the edge angle in the inclination target. */
const PELVIS_RATE = 25, EDGE_BLEND = .5;
const DEG_LIMITS = { kneeMin: 5 * RAD, kneeMax: 135 * RAD };

export const legLength = (knee: number) => Math.sqrt(THIGH ** 2 + SHANK ** 2 + 2 * THIGH * SHANK * Math.cos(knee));
export const kneeAngle = (length: number) => Math.acos(clamp((length * length - THIGH * THIGH - SHANK * SHANK) / (2 * THIGH * SHANK), -1, 1));
const LONGEST = legLength(DEG_LIMITS.kneeMin), SHORTEST = legLength(DEG_LIMITS.kneeMax);

/** One ski in the heading frame: side (-1 for the -x ski), height of its base
 * above the ground under the athlete, roll, pitch and yaw relative to the
 * heading (rad). */
export interface Boot { side: number; heave: number; roll: number; pitch: number; yaw: number }

/** Hip centre minus ankle, in the heading frame (x lateral, y up, z forward),
 * for a pelvis origin at (shift, rootY) with roll `roll`. The same offsets as
 * legOffsets in dynamics.ts and the bones of the rendered rig. */
export function hipToAnkle(shift: number, rootY: number, roll: number, compact: number, b: Boot) {
  const ax = ANKLE_ABOVE_BASE * Math.sin(b.roll), ay = ANKLE_ABOVE_BASE * Math.cos(b.roll);
  const az = -.048 * Math.cos(b.pitch) - ay * Math.sin(b.pitch);
  const dx = shift + b.side * HIP_HALF * Math.cos(roll) + HIP_RISE * Math.sin(roll)
    - (b.side * STANCE_HALF + ax * Math.cos(b.yaw) + az * Math.sin(b.yaw));
  const dz = -PELVIS_BACK - PELVIS_TUCK_BACK * compact + HIP_FORWARD - (-ax * Math.sin(b.yaw) + az * Math.cos(b.yaw));
  const dy = rootY - b.side * HIP_HALF * Math.sin(roll) + HIP_RISE * Math.cos(roll)
    - (b.heave + ay * Math.cos(b.pitch) - .048 * Math.sin(b.pitch));
  return { dx, dy, dz };
}

/** A boot in the transverse plane: lateral position of the ski, height of
 * its base, roll and the load (or load share) it carries. */
export interface Foot { x: number; y: number; roll: number; load: number }
export interface Trunk { roll: number; counter: number; flexion: number }

function centreOfMass(shift: number, rootY: number, t: Trunk, feet: Foot[]) {
  const lean = t.roll + SPINE_SHARE * t.counter, flex = Math.cos(t.flexion);
  let cx = HAT_MASS * (shift + HAT_REACH * Math.sin(lean) * flex);
  let cy = HAT_MASS * (rootY + HAT_REACH * Math.cos(lean) * flex);
  for (const [i, f] of feet.entries()) {
    const side = i === 0 ? -1 : 1;
    const ankleX = f.x + ANKLE_ABOVE_BASE * Math.sin(f.roll), ankleY = f.y + ANKLE_ABOVE_BASE * Math.cos(f.roll);
    const hipX = shift + side * HIP_HALF * Math.cos(t.roll) + HIP_RISE * Math.sin(t.roll);
    const hipY = rootY - side * HIP_HALF * Math.sin(t.roll) + HIP_RISE * Math.cos(t.roll);
    cx += LEG_MASS * (hipX + LEG_COM * (ankleX - hipX));
    cy += LEG_MASS * (hipY + LEG_COM * (ankleY - hipY));
  }
  const mass = HAT_MASS + 2 * LEG_MASS;
  return [cx / mass, cy / mass] as const;
}
function centreOfPressure(feet: Foot[]) {
  let px = 0, py = 0, total = 0;
  for (const f of feet) { const w = Math.max(0, f.load) + 1e-6; px += w * f.x; py += w * f.y; total += w; }
  return [px / total, py / total] as const;
}
/** Share of a lateral pelvis shift that moves the centre of mass. */
const SHIFT_GAIN = HAT_MASS + 2 * LEG_MASS * (1 - LEG_COM);

/** Lateral pelvis position that puts the centre of mass on the line through
 * the centre of pressure inclined by `inclination` (rad, toward +x) from the
 * vertical. Balance in a turn requires that line to carry the resultant of
 * the snow reaction (d'Alembert): tan(inclination) = lateral / normal force. */
export function pelvisShift(inclination: number, rootY: number, t: Trunk, feet: Foot[]) {
  const [cx0, cy] = centreOfMass(0, rootY, t, feet);
  const [px, py] = centreOfPressure(feet);
  return (px + Math.tan(inclination) * (cy - py) - cx0) / SHIFT_GAIN;
}

/** Drawn posture: whole-body inclination, pelvis roll and spine bend (rad,
 * toward +x), pelvis origin (m, lateral and above the ground). */
export interface Pose { incline: number; roll: number; bend: number; shift: number; hip: number }
export interface PoseState {
  incline: number; rate: number;
  /** Low-passed lateral and normal snow forces (N) and outer load share. */
  lateral: number; support: number; share: number;
  /** Pelvis origin (m) and its velocity (m/s), lateral and vertical. */
  shift?: number; shiftRate: number; root?: number; rootRate: number;
  pose?: Pose;
}
export const poseState = (): PoseState => ({ incline: 0, rate: 0, lateral: 0, support: 0, share: .5, shiftRate: 0, rootRate: 0 });
export interface PoseInput {
  dt: number;
  /** Lateral snow force (N, +x) and normal loads of the two skis (N). */
  lateral: number; loads: [number, number];
  steer: number;
  /** Edge angle of each ski from its neutral roll (rad, +x). */
  edges: [number, number];
  /** Mechanical knee flexion of each leg (rad) and trunk flexion. */
  knees: [number, number]; trunk: number; compact: number;
  boots: [Boot, Boot];
}

export const POSE_TUNING = { forceLag: FORCE_LAG, shareLag: SHARE_LAG, inclineRate: INCLINE_RATE, pelvisRate: PELVIS_RATE, edgeBlend: EDGE_BLEND, lead: LEAD };

/** Critically damped follow of `x` toward `target` at natural frequency w,
 * integrated implicitly (unconditionally stable at any tick). */
function follow(x: number, v: number, target: number, w: number, dt: number) {
  const rate = (v + dt * w * w * (target - x)) / (1 + 2 * w * dt + w * w * dt * dt);
  return [x + dt * rate, rate] as const;
}

/** Advance the posture by one physics tick. */
export function updatePose(st: PoseState, p: PoseInput): Pose {
  const T = POSE_TUNING;
  const support = p.loads[0] + p.loads[1];
  // The forces are low-passed before taking their direction: a ski that
  // chatters off the snow for a tick must not swing the reaction.
  const a = 1 - Math.exp(-p.dt / T.forceLag);
  st.lateral += (p.lateral - st.lateral) * a;
  st.support += (support - st.support) * a;
  const grounded = st.support > 120;
  const reaction = grounded ? Math.atan2(st.lateral, st.support) : 0;
  const share = (p.loads[0] + 20) / (support + 40);
  st.share += (share - st.share) * (1 - Math.exp(-p.dt / T.shareLag));
  // The edges build the reaction: their angle leads it, and in a carved turn
  // the platform stands square to it.
  const edge = st.share * p.edges[0] + (1 - st.share) * p.edges[1];
  const target = clamp((1 - T.edgeBlend) * reaction + T.edgeBlend * (grounded ? edge : 0)
    + T.lead * clamp(p.steer, -1, 1), -MAX_INCLINE, MAX_INCLINE);
  [st.incline, st.rate] = follow(st.incline, st.rate, target, grounded ? T.inclineRate : .5 * T.inclineRate, p.dt);
  st.incline = clamp(st.incline, -MAX_INCLINE, MAX_INCLINE);
  const goal = solvePose(st.incline, st.share, p);
  // The pelvis moves as a body of finite mass toward the balanced posture,
  // then each leg is kept within its length so the boot stays on its ski.
  const rootGoal = goal.hip - .01;
  [st.shift, st.shiftRate] = st.shift === undefined ? [goal.shift, 0] : follow(st.shift, st.shiftRate, goal.shift, T.pelvisRate, p.dt);
  [st.root, st.rootRate] = st.root === undefined ? [rootGoal, 0] : follow(st.root, st.rootRate, rootGoal, T.pelvisRate, p.dt);
  const reach = reachRoot(st.shift, st.root, goal.roll, p);
  if (reach !== st.root) { st.rootRate = (reach - st.root) / p.dt * .5 + st.rootRate * .5; st.root = reach; }
  st.pose = { ...goal, shift: st.shift, hip: st.root + .01 };
  return st.pose;
}

function legLengths(shift: number, rootY: number, roll: number, p: PoseInput) {
  return p.boots.map(b => { const d = hipToAnkle(shift, rootY, roll, p.compact, b); return Math.hypot(d.dx, d.dy, d.dz); });
}
function bisect(lo: number, hi: number, f: (y: number) => number) {
  for (let k = 0; k < 28; k++) { const mid = .5 * (lo + hi); if (f(mid) > 0) hi = mid; else lo = mid; }
  return .5 * (lo + hi);
}
const rootBounds = (p: PoseInput) => [Math.min(p.boots[0].heave, p.boots[1].heave) - .2, Math.max(p.boots[0].heave, p.boots[1].heave) + 1.3] as const;

/** Pelvis height nearest `rootY` at which neither leg is longer than at full
 * extension (the boot would leave its ski) nor shorter than at full flexion
 * (the thigh would pass through the calf). */
export function reachRoot(shift: number, rootY: number, roll: number, p: PoseInput) {
  const l = legLengths(shift, rootY, roll, p);
  const [lo, hi] = rootBounds(p);
  if (Math.max(...l) > LONGEST * .998) return bisect(lo, rootY, y => Math.max(...legLengths(shift, y, roll, p)) - LONGEST * .998);
  if (Math.min(...l) < SHORTEST * 1.005) return bisect(rootY, hi, y => Math.min(...legLengths(shift, y, roll, p)) - SHORTEST * 1.005);
  return rootY;
}

/** Pelvis origin for an inclination and a load share: the centre of mass on
 * the inclined line, the support leg at the mechanical knee flexion, and both
 * legs within their length so each boot stays on its ski. */
export function solvePose(incline: number, share: number, p: PoseInput): Pose {
  const roll = PELVIS_ROLL * incline;
  const bend = clamp((TRUNK_ROLL - PELVIS_ROLL) * incline, -SPINE_BEND, SPINE_BEND);
  const trunk: Trunk = { roll, counter: bend, flexion: p.trunk };
  const loads = [share, 1 - share];
  const feet: Foot[] = p.boots.map((b, i) => ({ x: b.side * STANCE_HALF, y: b.heave, roll: b.roll, load: loads[i] }));
  // The support leg sets the height: weights sharpened from the load share
  // (equal when running straight, almost all outer leg in a turn).
  const weights = loads.map(l => l ** 4), total = weights[0] + weights[1];
  const knee = (weights[0] * p.knees[0] + weights[1] * p.knees[1]) / total;
  const wanted = legLength(clamp(knee, DEG_LIMITS.kneeMin, DEG_LIMITS.kneeMax));
  const lengths = (rootY: number) => legLengths(pelvisShift(incline, rootY, trunk, feet), rootY, roll, p);
  const [lo, hi] = rootBounds(p);
  let rootY = bisect(lo, hi, y => { const l = lengths(y); return (weights[0] * l[0] + weights[1] * l[1]) / total - wanted; });
  // Keep both legs within their length along the balanced line.
  const l = lengths(rootY);
  if (Math.max(...l) > LONGEST * .998) rootY = bisect(lo, hi, y => Math.max(...lengths(y)) - LONGEST * .998);
  else if (Math.min(...l) < SHORTEST * 1.005) rootY = bisect(lo, hi, y => Math.min(...lengths(y)) - SHORTEST * 1.005);
  return { incline, roll, bend, shift: pelvisShift(incline, rootY, trunk, feet), hip: rootY + .01 };
}

export interface BodyGeometry {
  /** Lateral (+x of the heading frame) and vertical position, metres above
   * the snow under the root, of the centre of mass, the centre of pressure
   * and the pelvis origin. */
  com: [number, number]; cop: [number, number]; pelvis: [number, number];
  /** Inclination (rad, positive toward +x) of the centre of mass and of the
   * pelvis seen from the centre of pressure, and the roll of the upper trunk
   * from the vertical. */
  inclination: number; pelvisInclination: number; trunkRoll: number;
}

/** Transverse-plane geometry of the posture the renderer draws, from a
 * sample, with the actual loads of the two skis. */
export function bodyGeometry(a: AthleteSample, loads: number[]): BodyGeometry {
  const pose = a.pose;
  const shift = pose?.shift ?? a.fallShift ?? .50 * Math.sin(a.bank);
  const roll = pose?.roll ?? a.bank * (a.fallShift === undefined ? .71 : 1);
  const counter = pose?.bend ?? a.counter;
  const t: Trunk = { roll, counter, flexion: a.trunk };
  const feet: Foot[] = a.legs.map((leg, i) => ({ x: (i === 0 ? -1 : 1) * STANCE_HALF, y: leg.heave, roll: leg.roll ?? 0, load: loads[i] ?? 0 }));
  const pelvis: [number, number] = [shift, (pose?.hip ?? a.hip) - .01];
  const com = centreOfMass(shift, pelvis[1], t, feet), cop = centreOfPressure(feet);
  return { com: [com[0], com[1]], cop: [cop[0], cop[1]], pelvis,
    inclination: Math.atan2(com[0] - cop[0], com[1] - cop[1]),
    pelvisInclination: Math.atan2(pelvis[0] - cop[0], pelvis[1] - cop[1]),
    trunkRoll: roll + counter };
}
