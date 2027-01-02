import { clamp } from "../types";
import type { PhysicsDiscipline } from "../discipline-physics";
import { RAD, SHANK, STANCE_HALF, THIGH } from "./anatomy";
import { ANKLE_ABOVE_BASE } from "./ski";

/* How the racer stands, solved from the forces (docs/GESTES.md).
 *
 * The reduced multibody of dynamics.ts carries the loads: contact, edge, pitch
 * and yaw of each ski, compression of the legs. From the same state this module
 * solves the posture that is drawn:
 *  - a shin is locked sideways in its boot, so the hips are over the plane of
 *    the boots, on the side the edges say: the skis pass under the body from
 *    one turn to the next;
 *  - the legs bend as those of measured racers do: folded as the skis pass, the
 *    outside one long through the turn, the inside one folded by the lean. They
 *    give way to the snow as much as the mechanical ones;
 *  - the trunk puts the centre of mass on the line of the snow reaction
 *    (d'Alembert), across the skis and along them.
 * It is computed in the physics step and drawn by the renderer; it does not
 * act back on the contact mechanics. */

type Vec3 = [number, number, number];
/** Lateral offset of each hip centre of the drawn racer from the pelvis origin
 * (render/racer/skeleton.json), its height above it and its place ahead of it. */
export const HIP_HALF = .0972, HIP_RISE = .0095, HIP_FORWARD = .0544;
/** Segment fractions after Winter (Biomechanics and Motor Control of Human
 * Movement, 4th ed., table 4.1): head-arms-trunk 0.678 of the body mass, its
 * centre of mass 0.33 m above the hips for this 1.82 m athlete; each leg
 * 0.161: thigh, shank and foot, each centre as a fraction of its segment. */
const HAT_MASS = .678, HAT_REACH = .33, THIGH_MASS = .100, SHANK_MASS = .0465, FOOT_MASS = .0145, SEGMENT_COM = .433;
/** The five spinal bones share the lateral bend; the head-arms-trunk centre
 * of mass sits about this far along it. */
const SPINE_SHARE = .6;
/** Lateral bend of the spine allowed (rad): about 35° in the adult
 * (AAOS, Joint Motion: Method of Measuring and Recording, 1965). */
export const SPINE_BEND = 32 * RAD;
/** How far a thigh goes aside from the pelvis across the other one (rad): 30
 * degrees (AAOS), the drawn legs keeping a margin (render/racer/legs.ts). */
const HIP_ASIDE = 17 * RAD;
/** Largest whole-body inclination drawn (rad). */
export const MAX_INCLINE = 68 * RAD;
/** Forward lean of a race boot shell: the shin rests on the tongue at this
 * angle from the ski normal before the cuff flexes (13 to 17° on current
 * race boots, manufacturers' data). The cuff flexion adds to it. */
export const BOOT_LEAN = 15 * RAD;
/** Lean of the back over the normal of the skis in a full tuck, and the most of
 * it from the vertical (rad). The air passes along the snow: the back lies
 * along it whatever the slope, as low as lets him look down the piste, his neck
 * bent back as far as it goes. */
const TUCK_BACK = 70 * RAD, TUCK_ROUND = 53 * RAD;
export const TRUNK_FLEX_MAX = 104 * RAD;
/** The most of it as he pushes on his poles or stands (rad). */
const PUSH_FLEX = 79 * RAD;

/** How the racers of a discipline stand (rad). The knees are those Alhammoud
 * et al. (2020) measured on national-team racers through a turn: at the edge
 * change, and the outside one at its longest. */
export interface Stance {
  /** Knee flexion gliding, as the skis pass under the body from one turn to
   * the next, and of the outside leg through the turn. */
  glide: number; cross: number; long: number;
  /** Lean of the back, from the hips to the neck, over the normal of the skis,
   * how much less and how much more of it balances the body, and the share of
   * that more he does without while his legs pass under him: in the short turns
   * the back keeps still, in the long ones it folds with the legs. */
  back: number; less: number; more: number; still: number;
  /** What keeps his hips open as his legs fold and pass under him: how much his
   * back comes up, and how much more it bends, the pelvis rolling under. */
  rise: number; curl: number;
  /** Bend of the back, from the pelvis to the chest, under his own weight, and
   * what each body weight more that the turn puts on him adds to it. */
  round: number; bows: number;
  /** Share of the lean of the body that the chest keeps, and where the pelvis
   * leans between the chest (0) and the legs (1). */
  chest: number; pelvis: number;
  /** Edge angles between which a tuck gives way to the turn. */
  flatFrom: number; flatTo: number;
}
const SHARES = ["still", "chest", "pelvis"], stance = (s: Stance) => Object.fromEntries(Object.entries(s).map(([k, v]) => [k, SHARES.includes(k) ? v : v * RAD])) as unknown as Stance;
export const STANCES: Record<PhysicsDiscipline, Stance> = {
  SL: stance({ glide: 64, cross: 95, long: 51, back: 27, less: 8, more: 11, still: .8, rise: 14, curl: 0, round: 6, bows: 4.5, chest: .35, pelvis: .33, flatFrom: 6, flatTo: 18 }),
  GS: stance({ glide: 64, cross: 89, long: 48, back: 37, less: 8, more: 11, still: .8, rise: 32, curl: 0, round: 18.5, bows: 18.5, chest: .30, pelvis: .55, flatFrom: 8, flatTo: 22 }),
  SG: stance({ glide: 88, cross: 92, long: 53, back: 54, less: 3, more: 18, still: 0, rise: 0, curl: 20, round: 38, bows: 14, chest: .55, pelvis: .55, flatFrom: 28, flatTo: 45 }),
  DH: stance({ glide: 92, cross: 92, long: 52, back: 64, less: 3, more: 18, still: 0, rise: 0, curl: 20, round: 38, bows: 14, chest: .55, pelvis: .55, flatFrom: 28, flatTo: 45 }),
};
/** Knee flexion in the tuck (rad). */
const TUCK_KNEE = 96 * RAD;
export const POSE_TUNING = {
  /** Time constants (s) of the snow forces and of the load share the racer
   * reads, and natural frequency (rad/s) of the lean he takes from them. */
  forceLag: .03, shareLag: .10, inclineRate: 40,
  /** Share of the edge angle in that lean, and its lead over the reaction at
   * full steer (rad): he falls into the turn before the edges build the force. */
  edgeBlend: .5, lead: .10,
  /** Natural frequency (rad/s) at which the legs follow the boots, and how far
   * aside a shin gives in its boot (rad). */
  legRate: 28, legLead: .75, play: 9 * RAD, square: 38 * RAD, beyond: .5,
  /** Share of the edge angle that the hips take beyond the lean of the body in
   * a race, and the most of it (rad). */
  angled: .6, mostAngled: 12 * RAD,
  /** Lean (rad) over which the weight goes to the outside leg alone. */
  astride: 40 * RAD,
  /** Leans between which the outside leg lengthens, and rates (rad/s) of the
   * legs between which the racer folds to let the skis pass under him. */
  foresight: .1, reachFrom: 5 * RAD, reachTo: 36 * RAD, passFrom: 30 * RAD, passTo: 110 * RAD,
  /** Natural frequencies (rad/s) of the knees, of the trunk across and along,
   * and of the whole body over the boots. */
  kneeRate: 18, chestRate: 14, backRate: 12, bodyRate: 20,
  /** Most the body is accelerated by its legs, and downward (m/s²), and how far
   * that leaves it from the place they ask for (m). */
  push: 25, fall: 14, mostAway: .16,
  /** How much further the shin of the inside leg leans (rad), the most its foot
   * goes ahead of the other (m) and the natural frequency of that (rad/s). */
  insideShin: 5 * RAD, mostLead: .18, leadRate: 14,
  /** Natural frequency (rad/s) of the body on its legs over the bumps, and the
   * most they give way to one or lengthen behind it (m). */
  rideRate: 10, mostGiven: .16,
  /** Time constant (s) of the tuck, and of the first turn of the skis after
   * the push from the gate. */
  tuckLag: .25, startLag: .3,
};
/** Weight of the racer with his skis (N), and the most of it that bends his back. */
const WEIGHT = 88 * 9.81, MOST_PULLED = 2.2;
/** Bend of a back that leans by `flex` before the race and in the replays of
 * before it was reckoned (rad). */
export const plainRound = (flex: number) => 8 * RAD + .30 * Math.max(0, flex);
/** What balances the body across his skis: the share of it that the legs do by
 * leaning in their boots, the chest doing the rest, and the most of each
 * (rad). The step (rad) with which their effect is told. */
const BALANCE = { legs: .6, mostLegs: 4 * RAD, mostChest: 22 * RAD } as const, PROBE = .02;
/** Share of what his back may lean to balance him that he does without in a
 * tuck: the legs take the bumps, his back and his head keep still in the air. */
const TUCK_STILL = .8;
/** How far the shins lean back from the tongue and press on it to balance him
 * along the skis (rad). */
const SHIN_BACK = 8 * RAD, SHIN_DRIVE = 8 * RAD;
/** Knee flexions that no leg goes past (rad). */
const KNEE_LEAST = 5 * RAD, KNEE_MOST = 135 * RAD;

const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const add = (a: Vec3, b: Vec3, k = 1): Vec3 => [a[0] + k * b[0], a[1] + k * b[1], a[2] + k * b[2]];
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

export const legLength = (knee: number) => Math.sqrt(THIGH ** 2 + SHANK ** 2 + 2 * THIGH * SHANK * Math.cos(knee));
export const kneeAngle = (length: number) => Math.acos(clamp((length * length - THIGH * THIGH - SHANK * SHANK) / (2 * THIGH * SHANK), -1, 1));
const LONGEST = legLength(KNEE_LEAST), SHORTEST = legLength(KNEE_MOST);
/** Angle between the shank and the line from the ankle to the hip. */
const opening = (knee: number) => Math.atan2(THIGH * Math.sin(knee), SHANK + THIGH * Math.cos(knee));

/** One ski in the heading frame: side (-1 for the -x ski), height of its base
 * above the ground under the athlete, roll, pitch and yaw relative to the
 * heading (rad), and how far it is ahead along its own track (m). */
export interface Boot { side: number; heave: number; roll: number; pitch: number; yaw: number; lead?: number }
/** A vector of a boot (aside, along the ski normal, ahead) in the heading frame. */
export function fromBoot(b: Boot, x: number, y: number, z: number): Vec3 {
  const across = x * Math.cos(b.roll) + y * Math.sin(b.roll), over = y * Math.cos(b.roll) - x * Math.sin(b.roll);
  const up = over * Math.cos(b.pitch) + z * Math.sin(b.pitch), ahead = z * Math.cos(b.pitch) - over * Math.sin(b.pitch);
  return [across * Math.cos(b.yaw) + ahead * Math.sin(b.yaw), up, ahead * Math.cos(b.yaw) - across * Math.sin(b.yaw)];
}
/** Ankle centre of a boot in the heading frame (x lateral, y up, z forward). */
export const ankleOf = (b: Boot): Vec3 => add([b.side * STANCE_HALF, b.heave, 0], fromBoot(b, 0, ANKLE_ABOVE_BASE, (b.lead ?? 0) - .048));
/** How far a boot has to go ahead along its track for the shin to lean by
 * `shin` over its normal, the hip staying where it is: the more a leg folds,
 * the further ahead of the hip its foot is. */
function leadFor(b: Boot, hip: Vec3, ankle: Vec3, shin: number) {
  const r = add(hip, ankle, -1), z = fromBoot(b, 0, 0, 1), ahead = r[0] * z[0] + r[1] * z[1] + r[2] * z[2], over = Math.sqrt(Math.max(0, r[0] ** 2 + r[1] ** 2 + r[2] ** 2 - ahead ** 2));
  return ahead - SHANK * Math.sin(shin) + Math.sqrt(Math.max(0, THIGH ** 2 - (over - SHANK * Math.cos(shin)) ** 2));
}

/** Drawn posture: whole-body inclination from the snow normal, pelvis roll and
 * bend of the spine over it (rad, toward +x), pelvis origin in the heading
 * frame (m: across, above the ground, ahead of the boots). */
export interface Pose { incline: number; roll: number; bend: number; shift: number; hip: number; fore: number;
  /** Flexion of the trunk from the vertical and sagittal angle of the snow
   * reaction (rad). */
  flex: number; lean: number;
  /** Drawn share of the tuck (0 to 1). */
  compact: number;
  /** Bend of the back from the pelvis to the chest (rad). */
  round?: number;
  /** How far the -x ski is ahead of the other one along its track (m). */
  lead: number }
/** The boots of a posture: each on its own track, the inside one ahead. The
 * replays saved before the skis could do that have them side by side. */
export const bootsIn = (pose: Pose, boots: readonly Boot[]) => boots.map((b): Boot => ({ ...b, lead: (b.lead ?? 0) + Math.max(0, -b.side * (pose.lead ?? 0)) })) as [Boot, Boot];
/** Hip centre of one side of a posture. */
export const hipOf = (pose: Pose, side: number): Vec3 => [
  pose.shift + side * HIP_HALF * Math.cos(pose.roll) + HIP_RISE * Math.sin(pose.roll),
  pose.hip - side * HIP_HALF * Math.sin(pose.roll) + HIP_RISE * Math.cos(pose.roll), pose.fore + HIP_FORWARD];
/** Knee flexion (rad) that joins a hip of a posture to its boot. */
export const drawnKnee = (pose: Pose, b: Boot) => kneeAngle(Math.hypot(...add(hipOf(pose, b.side), ankleOf(b), -1)));

export interface PoseState {
  incline: number; rate: number;
  /** Low-passed lateral and normal snow forces (N) and load share of the -x ski. */
  lateral: number; support: number; share: number;
  /** Lean of the snow under the boots from the vertical (rad, toward +x). */
  tilt?: number;
  /** Lean of the legs from the vertical, with its rate, and roll of the boots
   * at the last tick (rad). */
  leg?: number; legRate: number; boots?: number;
  /** Lean the legs take in the boots for balance, and lean of the chest. */
  play: number; playRate: number; chest?: number; chestRate: number;
  /** Knee flexion of the support leg, height of the ground in the world and
   * the smoother way the body keeps over it (m). */
  knee?: number; kneeRate: number; ground?: number; way?: number; wayRate?: number;
  /** Low-passed snow forces along the heading and up (N) and place of the
   * resultant on the ground, sagittal lean of the reaction, lean of the shins
   * over the boots and flexion of the trunk, with their rates. */
  forward?: number; up?: number; base?: number; lean?: number; leanRate: number;
  shin: number; shinRate: number; flex?: number; flexRate: number; round?: number; roundRate: number;
  /** How far the -x ski is ahead of the other one (m), with its rate. */
  lead: number; leadRate: number;
  /** Where the middle of his hips is, across and in height in the world, how
   * fast it moves, and where the legs asked it to be at the last tick (m). */
  place?: { at: number[]; rate?: number[]; asked: number[] };
  /** Drawn share of the tuck, and how much of him races (1) or still pushes
   * from the gate (0), with the stance he last had. */
  tuck?: number; racing?: number; stance?: Stance;
  /** How far he has stood up, his race over. */
  risen?: number;
}
/** `x`, held within ±`most` without a jolt as it gets there: a back that bends
 * aside meets its end softly, and the head over it is not thrown. */
const upTo = (x: number, most: number) => x / (1 + (x / most) ** 4) ** .25;

export const poseState = (): PoseState => ({ incline: 0, rate: 0, lateral: 0, support: 0, share: .5, legRate: 0, play: 0, playRate: 0, chestRate: 0, kneeRate: 0, leanRate: 0, shin: 0, shinRate: 0, flexRate: 0, roundRate: 0, lead: 0, leadRate: 0 });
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
  /** Height of the ground under the athlete in the world (m). */
  ground?: number;
  /** Snow force along the heading and up (N), and the cuff flexion of each
   * boot (rad). */
  forward?: number; up?: number; cuffs?: [number, number];
  /** Leaning on his poles, the athlete is held up further forward than under
   * his boots: place of the resultant on the ground (m). */
  base?: number;
  /** Where the mechanics have his centre of mass over the middle of his feet:
   * aside (+x) and up (m). */
  mass?: readonly [number, number];
  /** Discipline of the race; undefined while he pushes on his poles, as the
   * mechanics of that push bend him. */
  discipline?: PhysicsDiscipline;
  /** How far he stands up, his race over (0 to 1). */
  stand?: number;
}
/** Lean of his back once he stands up, his race over, over the normal of his
 * skis (rad). */
export const UPRIGHT_BACK = .14;

/** Critically damped follow of `x` toward `target`, itself moving at `pace`, at
 * natural frequency w, integrated implicitly (stable at any tick), with an
 * acceleration between `least` and `most`. */
function follow(x: number, v: number, target: number, w: number, dt: number, pace = 0, least = -Infinity, most = Infinity) {
  const rate = clamp((v + dt * (w * w * (target - x) + 2 * w * pace)) / (1 + 2 * w * dt + w * w * dt * dt), v + least * dt, v + most * dt);
  return [x + dt * rate, rate] as const;
}

/** The body over his boots: the middle of his hips, both legs. */
interface Stand { hips: Vec3; roll: number; legs: { hip: Vec3; knee: Vec3; ankle: Vec3 }[] }
/** Knee of a leg from its hip to its ankle, bent over its ski. */
function kneeOf(hip: Vec3, ankle: Vec3, b: Boot): Vec3 {
  const line = add(hip, ankle, -1), length = Math.hypot(...line) || 1, u = line.map(x => x / length) as Vec3, ahead = fromBoot(b, 0, 0, 1);
  const along = u[0] * ahead[0] + u[1] * ahead[1] + u[2] * ahead[2], out = add(ahead, u, -along), n = Math.hypot(...out) || 1, open = opening(kneeAngle(length));
  return add(add(ankle, u, SHANK * Math.cos(open)), out, SHANK * Math.sin(open) / n);
}
/** Centre of mass of a stand, less the trunk's own reach over the hips. */
function lowerMass(s: Stand): Vec3 {
  let c = s.hips.map(x => HAT_MASS * x) as Vec3;
  for (const { hip, knee, ankle } of s.legs) {
    c = add(c, add(hip, add(knee, hip, -1), SEGMENT_COM), THIGH_MASS);
    c = add(c, add(knee, add(ankle, knee, -1), SEGMENT_COM), SHANK_MASS);
    c = add(c, ankle, FOOT_MASS);
  }
  return c;
}

/** Advance the posture by one physics tick. */
export function updatePose(st: PoseState, p: PoseInput): Pose {
  const T = POSE_TUNING, { dt, boots } = p, ease = (s: number) => 1 - Math.exp(-dt / s), load = p.loads[0] + p.loads[1];
  // The forces are low-passed before taking their direction: a ski that
  // chatters off the snow for a tick must not swing the reaction.
  const quick = ease(T.forceLag);
  st.lateral += (p.lateral - st.lateral) * quick;
  st.support += (load - st.support) * quick;
  const grounded = st.support > 120, reaction = grounded ? Math.atan2(st.lateral, st.support) : 0;
  st.share += ((p.loads[0] + 20) / (load + 40) - st.share) * ease(T.shareLag);
  // The edges build the reaction: their angle leads it, and in a carved turn
  // the platform stands square to it.
  const edge = st.share * p.edges[0] + (1 - st.share) * p.edges[1];
  const target = clamp((1 - T.edgeBlend) * reaction + T.edgeBlend * (grounded ? edge : 0) + T.lead * clamp(p.steer, -1, 1), -MAX_INCLINE, MAX_INCLINE);
  [st.incline, st.rate] = follow(st.incline, st.rate, target, grounded ? T.inclineRate : .5 * T.inclineRate, dt);
  st.incline = clamp(st.incline, -MAX_INCLINE, MAX_INCLINE);
  // The reaction and the edges are angles from the snow normal, the body is
  // drawn from the vertical of the heading frame: across a slope the snow
  // under the boots leans by the boot roll less its edge. Held in the air.
  const tilt = st.share * (boots[0].roll - p.edges[0]) + (1 - st.share) * (boots[1].roll - p.edges[1]);
  if (grounded || st.tilt === undefined) st.tilt = (st.tilt ?? tilt) + (tilt - (st.tilt ?? tilt)) * quick;

  // Racing, or still pushing on his poles, bent as the mechanics say.
  const racing = p.discipline ? 1 : 0, by = st.racing = st.racing === undefined ? racing : st.racing + (racing - st.racing) * ease(T.startLag);
  if (p.discipline) st.stance = STANCES[p.discipline];
  const S = st.stance ?? STANCES.SG;
  const flat = 1 - by * smooth(S.flatFrom, S.flatTo, Math.max(Math.abs(p.edges[0]), Math.abs(p.edges[1])));
  const compact = p.compact * flat, tuck = st.tuck = st.tuck === undefined || !racing ? compact : st.tuck + (compact - st.tuck) * ease(T.tuckLag);
  const risen = st.risen = mix(st.risen ?? 0, p.stand ?? 0, ease(T.tuckLag));

  // The legs lean as the boots do: on the outside one alone in a turn, on both
  // as the skis lie flat.
  const own = .5 + .5 * Math.sin(.5 * Math.PI * clamp(((st.leg ?? boots[0].roll) - st.tilt) / T.astride, -1, 1)), on = [own, 1 - own];
  // Past a certain lean the knees and the hips give the skis a part of their
  // edge: the legs stand less over than the boots.
  const rolled = on[0] * boots[0].roll + on[1] * boots[1].roll - st.tilt, past = Math.max(0, Math.abs(rolled) - T.square);
  const locked = st.tilt + rolled - Math.sign(rolled) * (1 - T.beyond) * past;
  // In a race the body is where its own way takes it, not over the boots: the
  // hips go a little further in than the centre of mass, the knees give the
  // skis the rest of their edge (render/racer/legs.ts), the chest stays up.
  const slant = p.mass ? Math.atan2(p.mass[0], p.mass[1]) : locked, roll = mix(locked, slant + clamp(T.angled * (rolled + st.tilt - slant), -T.mostAngled, T.mostAngled), p.mass ? by : 0), turning = st.boots === undefined ? 0 : (roll - st.boots) / dt;
  st.boots = roll;
  [st.leg, st.legRate] = st.leg === undefined ? [roll, 0] : follow(st.leg, st.legRate, roll, T.legRate, dt, T.legLead * turning);
  const play = mix(T.play, .5 * T.play, by);
  if (Math.abs(st.leg - roll) > play) { st.leg = roll + Math.sign(st.leg - roll) * play; st.legRate = turning; }

  // Their length: folded as the skis pass under him, long on the outside ski.
  const lean = Math.abs(st.leg - st.tilt), coming = lean + Math.sign(st.leg - st.tilt) * st.legRate * T.foresight, weights = [st.share ** 4, (1 - st.share) ** 4], total = weights[0] + weights[1];
  const carried = (v: readonly number[]) => (weights[0] * v[0] + weights[1] * v[1]) / total, reach = smooth(T.reachFrom, T.reachTo, coming);
  const turned = mix(mix(S.glide, S.cross, smooth(T.passFrom, T.passTo, Math.abs(st.legRate))), S.long, reach), knee = mix(turned, TUCK_KNEE, tuck * (1 - .5 * reach));
  [st.knee, st.kneeRate] = st.knee === undefined ? [knee, 0] : follow(st.knee, st.kneeRate, knee, T.kneeRate, dt);
  let length = clamp(mix(carried(p.knees.map(legLength)), legLength(st.knee), p.mass ? 0 : by), SHORTEST * 1.01, LONGEST * .995);

  // The hips over the boots, for a lean of the legs, of the chest and of the
  // shins over the tongue.
  const ankles = boots.map(ankleOf), feet = boots.map((b, i) => add(ankles[i], fromBoot(b, 0, 0, 1), Math.max(0, -b.side * st.lead))), cuff = BOOT_LEAN + carried(p.cuffs ?? [0, 0]);
  const stand = (leg: number, chest: number, shin: number): Stand => {
    const open = opening(kneeAngle(length));
    const pelvis = chest + S.pelvis * (leg - chest), across: Vec3 = [HIP_HALF * Math.cos(pelvis), -HIP_HALF * Math.sin(pelvis), 0];
    let hips: Vec3 = [0, 0, 0];
    for (const [i, b] of boots.entries()) {
      const up = length * Math.cos(cuff + shin - open), aside = leg - b.roll;
      const hip = add(ankles[i], fromBoot(b, up * Math.sin(aside), up * Math.cos(aside), length * Math.sin(cuff + shin - open)));
      hips = add(hips, add(hip, across, -b.side), on[i]);
    }
    // His hips are narrower than his stance: at the height that leaves the legs
    // their length.
    let level = 0;
    for (const [i, b] of boots.entries()) { const leg = add(add(hips, across, b.side), ankles[i], -1); level += on[i] * (hips[1] - leg[1] + Math.sqrt(Math.max(0, length ** 2 - leg[0] ** 2 - leg[2] ** 2))); }
    return over([hips[0], level, hips[2]], pelvis);
  };
  /** The legs from the middle of his hips to his boots. He stands neither lower
   * than they fold nor higher than they reach. The hips that are drawn turn a
   * little toward the outside ski, which takes 2 cm of the room of that fold. */
  const over = (hips: Vec3, pelvis: number): Stand => {
    const across: Vec3 = [HIP_HALF * Math.cos(pelvis), -HIP_HALF * Math.sin(pelvis), 0];
    const span = (x: number) => {
      let low = -Infinity, high = Infinity;
      for (const [i, b] of boots.entries()) {
        const leg = add(add([x, hips[1], hips[2]], across, b.side), feet[i], -1), aside = leg[0] ** 2 + leg[2] ** 2, level = hips[1] - leg[1];
        low = Math.max(low, level + Math.sqrt(Math.max(0, (SHORTEST * 1.04) ** 2 - aside))); high = Math.min(high, level + Math.sqrt(Math.max(0, (LONGEST * .998) ** 2 - aside)));
      }
      return [low, high];
    };
    let x = hips[0], [low, high] = span(x);
    if (low > high) {
      // So far inside that the outside leg, at its longest, leaves the inside
      // one less room than a knee can fold to: his hips stay nearer the
      // outside boot, as near as both legs need.
      const outside = Math.abs(feet[0][0] - x) > Math.abs(feet[1][0] - x) ? feet[0][0] : feet[1][0];
      for (let k = 0, a = 0, b = 1; k < 12; k++) { const t = .5 * (a + b), y = mix(hips[0], outside, t), [l, h] = span(y); if (l > h) a = t; else { b = t; x = y; low = l; high = h; } }
    }
    const at: Vec3 = [x, Math.min(high, Math.max(low, hips[1])), hips[2]];
    return { hips: at, roll: pelvis, legs: boots.map((b, i) => { const hip = add(at, across, b.side); return { hip, knee: kneeOf(hip, feet[i], b), ankle: feet[i] }; }) };
  };
  // Over a bump the body keeps a smoother way than the skis: the legs give in,
  // along the line they push on, and lengthen behind it.
  const ground = p.ground ?? 0, pace = st.ground === undefined ? 0 : (ground - st.ground) / dt;
  st.ground = ground;
  [st.way, st.wayRate] = st.way === undefined ? [ground, undefined] : follow(st.way, st.wayRate ?? pace, ground, T.rideRate, dt, pace);
  length = clamp(length + (p.mass ? 0 : by) * clamp((st.way - ground) * Math.cos(st.leg), -T.mostGiven, T.mostGiven), SHORTEST * 1.01, LONGEST * .995);
  const flexed = st.flex ?? p.trunk, pressure = [st.share * boots[0].side * STANCE_HALF + (1 - st.share) * boots[1].side * STANCE_HALF, st.share * boots[0].heave + (1 - st.share) * boots[1].heave];

  // Across the skis: the centre of mass on the line of the reaction. The chest
  // keeps a share of the lean; what lacks is shared by the legs in their boots
  // and by the chest.
  const middle = [0, .5 * (boots[0].heave + boots[1].heave)], under = p.mass ? pressure.map((x, i) => mix(x, middle[i], by)) : pressure;
  const inclined = (leg: number, chest: number) => {
    const s = stand(leg, chest, st.shin), low = lowerMass(s), hat = s.roll + SPINE_SHARE * (chest - s.roll), reach = HAT_MASS * HAT_REACH * Math.cos(flexed);
    return Math.atan2(low[0] + reach * Math.sin(hat) - under[0], low[1] + reach * Math.cos(hat) - under[1]);
  };
  const line = mix(st.incline + st.tilt, slant, p.mass ? by : 0), natural = S.chest * line, at = inclined(st.leg, natural), off = (p.mass ? mix(smooth(120, 400, st.support), 1, by) : smooth(120, 400, st.support)) * (line - at);
  const perLeg = Math.max(.4, (inclined(st.leg + PROBE, natural) - at) / PROBE), perChest = Math.max(.1, (inclined(st.leg, natural + PROBE) - at) / PROBE);
  const given = clamp(BALANCE.legs * off / perLeg, -BALANCE.mostLegs, BALANCE.mostLegs), upright = natural + clamp((off - given * perLeg) / perChest, -BALANCE.mostChest, BALANCE.mostChest);
  [st.play, st.playRate] = follow(st.play, st.playRate, given, T.chestRate, dt);
  const leg = st.leg + st.play, bent = Math.min(SPINE_BEND / S.pelvis, HIP_ASIDE / (1 - S.pelvis));
  [st.chest, st.chestRate] = st.chest === undefined ? [upright, 0] : follow(st.chest, st.chestRate, upright, T.chestRate, dt);
  const chest = leg + upTo(st.chest! - leg, bent);

  // Along the skis: the back leans as in the stance, more or less for the
  // centre of mass to be over the boots; then the shins ease off the tongue or
  // press on it. In the air he stays square to his skis.
  st.forward = mix(st.forward ?? p.forward ?? 0, p.forward ?? 0, quick); st.up = mix(st.up ?? p.up ?? 0, p.up ?? 0, quick);
  const base = st.base = mix(st.base ?? p.base ?? 0, p.base ?? 0, quick), pitch = .5 * (boots[0].pitch + boots[1].pitch);
  const leaning = clamp(grounded && st.up > 120 ? Math.atan2(st.forward, st.up) : -pitch, -20 * RAD, 40 * RAD);
  [st.lean, st.leanRate] = st.lean === undefined ? [leaning, 0] : follow(st.lean, st.leanRate, leaning, T.inclineRate, dt);
  // The body is heavy and the legs are quick: it takes the place they ask for
  // no faster than a body moves, and they lengthen or fold for as long.
  const asked = stand(leg, chest, st.shin), place = [asked.hips[0], asked.hips[1] + ground], was: NonNullable<PoseState["place"]> = st.place ?? { at: place, asked: place }, going = place.map((x, i) => (dt ? (x - was.asked[i]) / dt : 0));
  // First drawn under way, he already moves with his skis: drawn from rest, he
  // stayed up in the air on straight legs while they went down the slope.
  const rate = was.rate ?? going;
  const moved = place.map((x, i) => follow(was.at[i], rate[i], x, T.bodyRate, dt, going[i], i ? -T.fall : -T.push, T.push));
  const near = moved.map(([x], i) => clamp(x, place[i] - T.mostAway, place[i] + T.mostAway)), body = over([near[0], near[1] - ground, asked.hips[2]], asked.roll);
  // Where the legs hold him back or up, he moves as they let him.
  st.place = { at: [body.hips[0], body.hips[1] + ground], rate: st.place && [body.hips[0], body.hips[1] + ground].map((x, i) => (Math.abs(x - moved[i][0]) > 1e-6 && dt ? (x - was.at[i]) / dt : moved[i][1])), asked: place };
  const t = Math.tan(st.lean), mass = lowerMass(body), side = Math.cos(body.roll + SPINE_SHARE * (chest - body.roll));
  const lack = (base + t * (mass[1] - pressure[1]) - mass[2]) / (HAT_MASS * HAT_REACH);
  const balanced = Math.atan(t * side) + Math.asin(clamp(lack / Math.hypot(1, t * side), -1, 1));
  const normal = Math.asin(clamp(on[0] * fromBoot(boots[0], 0, 1, 0)[2] + on[1] * fromBoot(boots[1], 0, 1, 0)[2], -1, 1)), passing = smooth(T.passFrom, T.passTo, Math.abs(st.legRate)) * (1 - reach), back = normal + mix(mix(S.back - S.rise * passing, TUCK_BACK, tuck), UPRIGHT_BACK, risen);
  const least = Math.min(TRUNK_FLEX_MAX, mix(p.trunk, Math.max(p.trunk, back - S.less), by)), most = Math.min(TRUNK_FLEX_MAX, mix(PUSH_FLEX, back + S.more * (1 - Math.max(S.still * passing, TUCK_STILL * tuck)), by));
  const flexing = clamp(balanced, least, Math.max(least, most));
  // Metres the centre of mass is still behind its line, over what a radian of
  // the shins moves it.
  const behind = HAT_MASS * HAT_REACH * (lack - (Math.sin(flexing) - t * side * Math.cos(flexing))) / Math.max(.3, mass[1] - pressure[1]);
  [st.shin, st.shinRate] = follow(st.shin, st.shinRate, clamp(.8 * st.shin + behind, -SHIN_BACK, by * SHIN_DRIVE), T.backRate, dt);
  [st.flex, st.flexRate] = st.flex === undefined ? [flexing, 0] : follow(st.flex, st.flexRate, flexing, T.backRate, dt);
  const flex = clamp(st.flex, 0, TRUNK_FLEX_MAX);
  // His back gives under what the turn weighs on his chest, and straightens as
  // that goes: a spring. In the air it stays as it is under his own weight.
  const pulled = grounded ? Math.min(MOST_PULLED, Math.hypot(st.lateral, st.support) / WEIGHT) : 1;
  const bowed = mix(plainRound(flex), mix(S.round + S.bows * (pulled - 1) + S.curl * passing, TUCK_ROUND, tuck), by * (1 - risen));
  [st.round, st.roundRate] = st.round === undefined ? [bowed, 0] : follow(st.round, st.roundRate, bowed, T.backRate, dt);
  // The inside leg, the more folded one, keeps its shin on the tongue of its
  // boot: its foot goes ahead of the other one.
  const leads = boots.map((b, i) => leadFor(b, body.legs[i].hip, ankles[i], cuff + st.shin + T.insideShin * (1 - on[i])));
  [st.lead, st.leadRate] = follow(st.lead, st.leadRate, by * clamp(leads[0] - leads[1], -T.mostLead, T.mostLead), T.leadRate, dt);
  return { incline: st.incline, roll: body.roll, bend: chest - body.roll, shift: body.hips[0] - HIP_RISE * Math.sin(body.roll), hip: body.hips[1] - HIP_RISE * Math.cos(body.roll), fore: body.hips[2] - HIP_FORWARD, flex, round: st.round, lean: st.lean, compact: tuck, lead: st.lead };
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
/** A posture standing on its boots, and its centre of mass in the heading frame
 * (m: across, above the ground, ahead). */
export function massOf(pose: Pose, on: readonly Boot[]): Vec3 {
  const boots = bootsIn(pose, on), hips = add(hipOf(pose, -1), hipOf(pose, 1)).map(x => x / 2) as Vec3, legs = boots.map(b => { const hip = hipOf(pose, b.side), ankle = ankleOf(b); return { hip, knee: kneeOf(hip, ankle, b), ankle }; });
  const low = lowerMass({ hips, roll: pose.roll, legs }), hat = pose.roll + SPINE_SHARE * pose.bend, reach = HAT_MASS * HAT_REACH * Math.cos(pose.flex);
  return [low[0] + reach * Math.sin(hat), low[1] + reach * Math.cos(hat), low[2] + HAT_MASS * HAT_REACH * Math.sin(pose.flex)];
}
/** Transverse-plane geometry of a drawn posture over its boots, with the actual
 * loads of the two skis. */
export function bodyGeometry(pose: Pose, on: readonly Boot[], loads: readonly number[]): BodyGeometry {
  const boots = bootsIn(pose, on), com = massOf(pose, on).slice(0, 2) as [number, number], w = loads.map(l => Math.max(0, l) + 1e-6), sum = w[0] + w[1];
  const cop: [number, number] = [(w[0] * boots[0].side + w[1] * boots[1].side) * STANCE_HALF / sum, (w[0] * boots[0].heave + w[1] * boots[1].heave) / sum], pelvis: [number, number] = [pose.shift, pose.hip];
  return { com, cop, pelvis, inclination: Math.atan2(com[0] - cop[0], com[1] - cop[1]), pelvisInclination: Math.atan2(pelvis[0] - cop[0], pelvis[1] - cop[1]), trunkRoll: pose.roll + pose.bend };
}
