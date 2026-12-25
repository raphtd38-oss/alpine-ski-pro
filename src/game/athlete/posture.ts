import { clamp } from "../types";
import type { PhysicsDiscipline } from "../discipline-physics";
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

/** Lateral offset of each hip centre of the drawn racer from the pelvis origin
 * (render/racer/skeleton.json), its height above it and its place ahead of it
 * (the closed leg chain of dynamics.ts). */
export const HIP_HALF = .0972, HIP_RISE = .0095, HIP_FORWARD = .0544;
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
 * athlete, and natural frequency (rad/s) of the inclination. At 25 rad/s, here
 * and for the pelvis, the legs were left behind the boots at each edge change:
 * a slalom shin stood 17° aside in its boot 1 % of the time, 8° at 40
 * (docs/VITESSE_REELLE.md). */
const FORCE_LAG = .03, SHARE_LAG = .10, INCLINE_RATE = 40;
/** Natural frequency (rad/s) of the pelvis toward the balanced posture (its
 * acceleration on the way stays below 23 to 29 m/s² 99 % of the time, 41 in
 * slalom), and the share of the edge angle in the inclination target. */
const PELVIS_RATE = 40, EDGE_BLEND = .5;
const DEG_LIMITS = { kneeMin: 5 * RAD, kneeMax: 135 * RAD };
/** Forward lean of a race boot shell: the shin rests on the tongue at this
 * angle from the ski normal before the cuff flexes (13 to 17° on current
 * race boots, manufacturers' data). The cuff flexion adds to it. */
export const BOOT_LEAN = 15 * RAD;
/** Drawn trunk flexion from the vertical, within the 80° of the audit. */
export const TRUNK_FLEX_MAX = 79 * RAD;
/** Play of the shin back from the tongue toward the spoiler (rad). */
const SHIN_PLAY = 8 * RAD;
/** Slalom stance, drawn only (docs/SL_POSTURE.md). The leg mechanics keep
 * the support knee almost straight until the bank fades, which drew a rise of
 * the pelvis at each edge change and, behind it, a trunk folded as in a
 * downhill tuck. In slalom the support leg is drawn from the inclination the
 * edges and the load give the body instead: folded when the edges change
 * (the skis pass under the body), lengthening as the body inclines so that
 * the pelvis keeps its height, never locked. The trunk stays within the
 * slalom range, the shin driving the tongue further where balance would fold
 * it more. The tuck is drawn only on nearly flat skis. */
const SL_STANCE = {
  /** Least knee flexion of the support leg upright, at the edge change, and
   * fully lengthened (rad). The mechanical knee is kept where it is more
   * flexed (absorption, the tuck). */
  kneeCross: 98 * RAD, kneeReach: 22 * RAD,
  /** Edge angle over which the tuck gives way to the slalom guard (rad). */
  flatFrom: 6 * RAD, flatTo: 18 * RAD,
  /** Drawn trunk flexion outside the tuck, and further forward swing of the
   * shin allowed to keep it there (rad). */
  trunkMax: 45 * RAD, shinDrive: 10 * RAD,
  /** Time constant (s) of the drawn tuck share. */
  tuckLag: .25,
};
const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
/** Segment masses of one leg (Winter, table 4.1): thigh, shank, foot, and
 * their centres from the proximal joint (fraction of the segment). */
const THIGH_MASS = .100, SHANK_MASS = .0465, FOOT_MASS = .0145, SEGMENT_COM = .433;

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
  const [x, y, z] = ankleOf(b), [hx, hy, hz] = hipOf(shift, rootY, roll, compact, b.side);
  return { dx: hx - x, dy: hy - y, dz: hz - z };
}
/** Ankle centre of a boot in the heading frame (x, y, z). */
export function ankleOf(b: Boot): Vec3 {
  const ax = ANKLE_ABOVE_BASE * Math.sin(b.roll), ay = ANKLE_ABOVE_BASE * Math.cos(b.roll);
  const az = -.048 * Math.cos(b.pitch) - ay * Math.sin(b.pitch);
  return [b.side * STANCE_HALF + ax * Math.cos(b.yaw) + az * Math.sin(b.yaw),
    b.heave + ay * Math.cos(b.pitch) - .048 * Math.sin(b.pitch), -ax * Math.sin(b.yaw) + az * Math.cos(b.yaw)];
}
/** Hip centre of one side for a pelvis origin at (shift, rootY), before the
 * sagittal swing. */
function hipOf(shift: number, rootY: number, roll: number, compact: number, side: number): Vec3 {
  return [shift + side * HIP_HALF * Math.cos(roll) + HIP_RISE * Math.sin(roll),
    rootY - side * HIP_HALF * Math.sin(roll) + HIP_RISE * Math.cos(roll),
    -PELVIS_BACK - PELVIS_TUCK_BACK * compact + HIP_FORWARD];
}
type Vec3 = [number, number, number];
/** Rotate p about the axis through a and b by `angle` (rad, right-handed). */
function rotateAbout(p: Vec3, a: Vec3, b: Vec3, angle: number): Vec3 {
  const k = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], n = Math.hypot(k[0], k[1], k[2]) || 1;
  const [ux, uy, uz] = [k[0] / n, k[1] / n, k[2] / n], v = [p[0] - a[0], p[1] - a[1], p[2] - a[2]];
  const c = Math.cos(angle), s = Math.sin(angle), dot = ux * v[0] + uy * v[1] + uz * v[2];
  const cross = [uy * v[2] - uz * v[1], uz * v[0] - ux * v[2], ux * v[1] - uy * v[0]];
  return [0, 1, 2].map(i => a[i] + v[i] * c + cross[i] * s + [ux, uy, uz][i] * dot * (1 - c)) as Vec3;
}

/** The pelvis swings as a rigid body about the line through both ankles: the
 * hip–ankle distances, hence the knee flexions of the leg mechanics, are
 * unchanged. Returns that line (from the -x ankle to the +x one) and the
 * pelvis origin after the swing, in the heading frame. */
export function pelvisSwing(pose: Pose, compact: number, boots: [Boot, Boot]) {
  const a = ankleOf(boots[0]), b = ankleOf(boots[1]);
  const origin: Vec3 = [pose.shift, pose.hip - .01, -PELVIS_BACK - PELVIS_TUCK_BACK * compact];
  return { from: a, to: b, origin: rotateAbout(origin, a, b, pose.swing ?? 0) };
}

/** Forward lean (rad) of the shin from the normal of its ski, for a hip–ankle
 * offset in the heading frame: the hip–ankle line plus the angle the knee
 * bend opens between that line and the shank. */
export function shinLean(d: { dx: number; dy: number; dz: number }, b: Boot) {
  // Into the boot frame: undo yaw, pitch and roll (the mount attitude).
  const L = Math.hypot(d.dx, d.dy, d.dz), c = Math.cos(b.pitch), s = Math.sin(b.pitch);
  const x1 = d.dx * Math.cos(b.yaw) - d.dz * Math.sin(b.yaw), z1 = d.dx * Math.sin(b.yaw) + d.dz * Math.cos(b.yaw);
  const y2 = d.dy * c - z1 * s, forward = z1 * c + d.dy * s;
  const up = x1 * Math.sin(b.roll) + y2 * Math.cos(b.roll);
  const opening = Math.acos(clamp((SHANK * SHANK + L * L - THIGH * THIGH) / (2 * SHANK * L), -1, 1));
  return Math.atan2(forward, up) + opening;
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
export interface Pose { incline: number; roll: number; bend: number; shift: number; hip: number;
  /** Sagittal swing of the pelvis about the ankles (rad, forward), drawn
   * trunk flexion from the vertical and sagittal angle of the snow reaction. */
  swing?: number; flex?: number; lean?: number;
  /** Slalom only: drawn tuck share (0 to 1, it replaces the mechanical one
   * in the drawing) and share of the slalom hand guard. */
  compact?: number; guard?: number }
export interface PoseState {
  incline: number; rate: number;
  /** Low-passed lateral and normal snow forces (N) and outer load share. */
  lateral: number; support: number; share: number;
  /** Lean of the snow under the boots from the vertical (rad, toward +x). */
  tilt?: number;
  /** Pelvis origin (m) and its velocity (m/s), lateral and vertical. */
  shift?: number; shiftRate: number; root?: number; rootRate: number;
  /** Heights of the two boots at the last tick (m). */
  heave?: [number, number];
  pose?: Pose;
  /** Low-passed snow forces along the heading and up (N), sagittal lean of
   * the reaction, pelvis swing and drawn trunk flexion, with their rates. */
  forward?: number; up?: number; base?: number; lean?: number; leanRate?: number;
  swing?: number; swingRate?: number; flex?: number; flexRate?: number;
  /** Slalom only: drawn tuck share. */
  tuck?: number;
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
  /** Snow force along the heading and up (N), and the cuff flexion of each
   * boot (rad). Without them the drawn body keeps no sagittal swing. */
  forward?: number; up?: number; cuffs?: [number, number];
  /** Leaning on his poles, the athlete is held up further forward than under
   * his boots: place of the resultant on the ground (m). */
  base?: number;
  /** Discipline; the slalom stance applies to "SL" only. */
  discipline?: PhysicsDiscipline;
}

export const POSE_TUNING = { forceLag: FORCE_LAG, shareLag: SHARE_LAG, inclineRate: INCLINE_RATE, pelvisRate: PELVIS_RATE, edgeBlend: EDGE_BLEND, lead: LEAD };

/** Critically damped follow of `x` toward `target` at natural frequency w,
 * integrated implicitly (unconditionally stable at any tick). */
function follow(x: number, v: number, target: number, w: number, dt: number) {
  const rate = (v + dt * w * w * (target - x)) / (1 + 2 * w * dt + w * w * dt * dt);
  return [x + dt * rate, rate] as const;
}

/** Slalom input of the drawn posture: the tuck share kept on nearly flat
 * skis only, and the support leg lengthened with the inclination so that
 * the pelvis height holds (L cos i constant) up to the soft extension. */
function slalomStance(st: PoseState, p: PoseInput): PoseInput {
  const S = SL_STANCE;
  const flat = 1 - smooth(S.flatFrom, S.flatTo, Math.max(Math.abs(p.edges[0]), Math.abs(p.edges[1])));
  const tuck = p.compact * flat;
  st.tuck = st.tuck === undefined ? tuck : st.tuck + (tuck - st.tuck) * (1 - Math.exp(-p.dt / S.tuckLag));
  const knee = kneeAngle(Math.min(legLength(S.kneeReach), legLength(S.kneeCross) / Math.cos(Math.min(Math.abs(st.incline), 75 * RAD))));
  const cap = S.trunkMax + st.tuck * (TRUNK_FLEX_MAX - S.trunkMax);
  return { ...p, compact: st.tuck, trunk: Math.min(p.trunk, cap), knees: p.knees.map(k => Math.max(k, knee)) as [number, number] };
}

/** Advance the posture by one physics tick. */
export function updatePose(st: PoseState, input: PoseInput): Pose {
  const T = POSE_TUNING;
  const support = input.loads[0] + input.loads[1];
  // The forces are low-passed before taking their direction: a ski that
  // chatters off the snow for a tick must not swing the reaction.
  const a = 1 - Math.exp(-input.dt / T.forceLag);
  st.lateral += (input.lateral - st.lateral) * a;
  st.support += (support - st.support) * a;
  let p = input;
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
  if (input.discipline === "SL") p = slalomStance(st, input);
  // The reaction and the edges are angles from the snow normal, the body is
  // drawn from the vertical of the heading frame: across a slope the snow
  // under the boots leans by the boot roll less its edge. Held in the air.
  const tilt = st.share * (p.boots[0].roll - p.edges[0]) + (1 - st.share) * (p.boots[1].roll - p.edges[1]);
  if (grounded || st.tilt === undefined) st.tilt = (st.tilt ?? tilt) + (tilt - (st.tilt ?? tilt)) * a;
  const goal = { ...solvePose(st.incline + st.tilt, st.share, p, st.flex), incline: st.incline };
  // The pelvis moves as a body of finite mass toward the balanced posture,
  // then each leg is kept within its length so the boot stays on its ski.
  const rootGoal = goal.hip - .01;
  [st.shift, st.shiftRate] = st.shift === undefined ? [goal.shift, 0] : follow(st.shift, st.shiftRate, goal.shift, T.pelvisRate, p.dt);
  // It rides on the skis. All heights are counted from the snow right under
  // the racer: a crease there, which his skis bridge, moves the count only.
  const heave = p.boots.map(b => b.heave) as [number, number], last = st.heave ?? heave;
  const ride = st.share * (heave[0] - last[0]) + (1 - st.share) * (heave[1] - last[1]);
  st.heave = heave;
  [st.root, st.rootRate] = st.root === undefined ? [rootGoal, 0] : follow(st.root + ride, st.rootRate, rootGoal, T.pelvisRate, p.dt);
  const reach = reachRoot(st.shift, st.root, goal.roll, p);
  if (reach !== st.root) { st.rootRate = (reach - st.root) / p.dt * .5 + st.rootRate * .5; st.root = reach; }
  st.pose = { ...goal, shift: st.shift, hip: st.root + .01 };
  if (p.forward !== undefined && p.up !== undefined) sagittal(st, p, st.pose, grounded);
  if (p !== input) { st.pose.compact = p.compact; st.pose.guard = 1 - p.compact; }
  return st.pose;
}

/** Sagittal posture: the shin of the support leg rests on its boot tongue,
 * which sets the fore-aft place of the pelvis for the knee flexion of the
 * leg mechanics; the trunk then flexes so that the centre of mass lies on
 * the sagittal line of the snow reaction through the centre of pressure
 * (d'Alembert, as in the transverse plane). Drawn only. */
function sagittal(st: PoseState, p: PoseInput, pose: Pose, grounded: boolean) {
  const T = POSE_TUNING, a = 1 - Math.exp(-p.dt / T.forceLag);
  st.forward = (st.forward ?? p.forward!) + (p.forward! - (st.forward ?? p.forward!)) * a;
  st.up = (st.up ?? p.up!) + (p.up! - (st.up ?? p.up!)) * a;
  const base = st.base = (st.base ?? p.base ?? 0) + ((p.base ?? 0) - (st.base ?? p.base ?? 0)) * a;
  // Airborne, the athlete stays square to his skis.
  const pitch = .5 * (p.boots[0].pitch + p.boots[1].pitch);
  const leanGoal = clamp(grounded && st.up > 120 ? Math.atan2(st.forward, st.up) : -pitch, -20 * RAD, 40 * RAD);
  [st.lean, st.leanRate] = st.lean === undefined ? [leanGoal, 0] : follow(st.lean, st.leanRate ?? 0, leanGoal, T.inclineRate, p.dt);
  const loads = [st.share, 1 - st.share], weights = loads.map(l => l ** 4), total = weights[0] + weights[1];
  const cuffs = p.cuffs ?? [0, 0];
  const lean = p.boots.map(b => shinLean(hipToAnkle(pose.shift, pose.hip - .01, pose.roll, p.compact, b), b));
  const wanted = BOOT_LEAN + (weights[0] * cuffs[0] + weights[1] * cuffs[1]) / total;
  const swingGoal = clamp(wanted - (weights[0] * lean[0] + weights[1] * lean[1]) / total, -40 * RAD, 40 * RAD);
  // Trunk flexion that balances the body for a pelvis swing.
  const a0 = ankleOf(p.boots[0]), a1 = ankleOf(p.boots[1]), t = Math.tan(st.lean);
  const copY = loads[0] * p.boots[0].heave + loads[1] * p.boots[1].heave;
  const balance = (swing: number) => {
    let mz = 0, my = 0, hz = 0, hy = 0;
    for (const [i, b] of p.boots.entries()) {
      const ankle = i === 0 ? a0 : a1;
      const hip = rotateAbout(hipOf(pose.shift, pose.hip - .01, pose.roll, p.compact, b.side), a0, a1, swing);
      hz += hip[2] / 2; hy += hip[1] / 2;
      const L = Math.hypot(hip[0] - ankle[0], hip[1] - ankle[1], hip[2] - ankle[2]);
      const open = Math.acos(clamp((SHANK * SHANK + L * L - THIGH * THIGH) / (2 * SHANK * L), -1, 1));
      const uz = hip[2] - ankle[2], uy = hip[1] - ankle[1], n = Math.hypot(uz, uy) || 1;
      const kz = ankle[2] + SHANK * (uz * Math.cos(open) + uy * Math.sin(open)) / n;
      const ky = ankle[1] + SHANK * (uy * Math.cos(open) - uz * Math.sin(open)) / n;
      mz += THIGH_MASS * (hip[2] + SEGMENT_COM * (kz - hip[2])) + SHANK_MASS * (kz + SEGMENT_COM * (ankle[2] - kz)) + FOOT_MASS * ankle[2];
      my += THIGH_MASS * (hip[1] + SEGMENT_COM * (ky - hip[1])) + SHANK_MASS * (ky + SEGMENT_COM * (ankle[1] - ky)) + FOOT_MASS * ankle[1];
    }
    // Centre of pressure under the boot centres (z = 0), by load, and ahead
    // of them with the weight on the poles.
    const k = ((HAT_MASS + 2 * LEG_MASS) * (base - t * copY) - HAT_MASS * (hz - t * hy) - (mz - t * my)) / (HAT_MASS * HAT_REACH);
    return Math.atan(t) + Math.asin(clamp(k / Math.hypot(1, t), -1, 1));
  };
  // The trunk never stands straighter than the flexion that sets the drag
  // (dynamics.ts). Where balance would ask for less, the pelvis swings back
  // instead, the shin easing off the tongue by up to SHIN_PLAY.
  const floor = Math.min(p.trunk, TRUNK_FLEX_MAX);
  let swing = swingGoal, flexGoal = balance(swing);
  if (flexGoal < floor) {
    const back = Math.max(-40 * RAD, swingGoal - SHIN_PLAY);
    swing = balance(back) < floor ? back : bisect(back, swingGoal, x => floor - balance(x));
    flexGoal = Math.max(floor, balance(swing));
  }
  // Slalom: the trunk stays within its range, the pelvis kept forward by
  // the shin driving the tongue up to shinDrive further.
  const cap = SL_STANCE.trunkMax + (st.tuck ?? 0) * (TRUNK_FLEX_MAX - SL_STANCE.trunkMax);
  if (p.discipline === "SL" && flexGoal > cap) {
    const ahead = swing + SL_STANCE.shinDrive;
    swing = balance(ahead) > cap ? ahead : bisect(swing, ahead, x => cap - balance(x));
    flexGoal = Math.max(floor, Math.min(cap, balance(swing)));
  }
  flexGoal = clamp(flexGoal, 0, TRUNK_FLEX_MAX);
  [st.swing, st.swingRate] = st.swing === undefined ? [swing, 0] : follow(st.swing, st.swingRate ?? 0, swing, T.pelvisRate, p.dt);
  [st.flex, st.flexRate] = st.flex === undefined ? [flexGoal, 0] : follow(st.flex, st.flexRate ?? 0, flexGoal, T.pelvisRate, p.dt);
  pose.swing = st.swing; pose.flex = clamp(st.flex, 0, TRUNK_FLEX_MAX); pose.lean = st.lean;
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
export function solvePose(incline: number, share: number, p: PoseInput, flexion = p.trunk): Pose {
  const roll = PELVIS_ROLL * incline;
  const bend = clamp((TRUNK_ROLL - PELVIS_ROLL) * incline, -SPINE_BEND, SPINE_BEND);
  const trunk: Trunk = { roll, counter: bend, flexion };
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
  const t: Trunk = { roll, counter, flexion: pose?.flex ?? a.trunk };
  const feet: Foot[] = a.legs.map((leg, i) => ({ x: (i === 0 ? -1 : 1) * STANCE_HALF, y: leg.heave, roll: leg.roll ?? 0, load: loads[i] ?? 0 }));
  const pelvis: [number, number] = [shift, (pose?.hip ?? a.hip) - .01];
  const com = centreOfMass(shift, pelvis[1], t, feet), cop = centreOfPressure(feet);
  return { com: [com[0], com[1]], cop: [cop[0], cop[1]], pelvis,
    inclination: Math.atan2(com[0] - cop[0], com[1] - cop[1]),
    pelvisInclination: Math.atan2(pelvis[0] - cop[0], pelvis[1] - cop[1]),
    trunkRoll: roll + counter };
}
