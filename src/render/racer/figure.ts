import data from "./skeleton.json";
import { RAD } from "../../game/athlete/anatomy";
import { plainRound } from "../../game/athlete/posture";
import { ANKLE_ABOVE_BASE } from "../../game/athlete/ski";
import { piecesOf } from "./binding";
import { X, about, add, after, along, axes, between, cross, distance, dot, inverse, mirror, mul, onto, pitch, roll,
  shortest, solveSmall, square, sub, turned, unit, unturned, vector, byVector, yaw, type Place, type Turn, type V3 } from "./space";

/* The racer as joints and segments (docs/SKIEUR.md). Everything is in the
 * heading frame: x to his left, y up from the snow under him, z ahead. Index 0
 * is the right side (the -x ski of the physics), 1 the left one. */

type TrunkBone = keyof typeof data.trunk;
type SideBone = keyof typeof data.left;
const point = (v: number[]) => v as unknown as V3;
const pair = (v: V3): readonly [V3, V3] => [mirror(v), v];
/** Bones of the model, by name. */
export const BONES: readonly string[] = data.bones;
/** Resting joints, m. */
export const TRUNK = data.trunk as unknown as Record<TrunkBone, V3>;
export const JOINTS = Object.fromEntries(Object.entries(data.left).map(([k, v]) => [k, pair(point(v))])) as Record<SideBone, readonly [V3, V3]>;
/** Axis of a hinge that bends it when turned right-handed: a turn axis is a
 * pseudo-vector, so its mirror image keeps x and changes the other two. */
const hinge = (v: V3): readonly [V3, V3] => [[v[0], -v[1], -v[2]], v];
export const KNEE = hinge(point(data.knee)), ELBOW = hinge(point(data.elbow));
/** Mirror image of the axes of a part whose own x axis is mirrored too. */
const mirrorTurn = ([a, b, c]: Turn): Turn => [[a[0], -a[1], -a[2]], mirror(b), mirror(c)];
const POLE_TURN = (() => { const t = data.pole.turn as unknown as Turn; return [mirrorTurn(t), t] as const; })();
const POLE_AT = pair(point(data.pole.at));

const seg = (a: SideBone, b: SideBone) => distance(JOINTS[a][1], JOINTS[b][1]);
const way = (a: SideBone, b: SideBone) => [0, 1].map(i => unit(sub(JOINTS[b][i], JOINTS[a][i]))) as [V3, V3];
export const THIGH_LENGTH = seg("thigh", "shin"), SHIN_LENGTH = seg("shin", "foot"), ARM_LENGTH = seg("arm", "fore"), FOREARM_LENGTH = seg("fore", "hand");
export const REST = { thigh: way("thigh", "shin"), shin: way("shin", "foot"), arm: way("arm", "fore"), fore: way("fore", "hand") };
/** Half distance between the hip joints (m); posture.ts uses the same. */
export const HIP_WIDTH = JOINTS.thigh[1][0];
export const HIPS: V3 = [0, JOINTS.thigh[1][1], JOINTS.thigh[1][2]];
/** Ankle in the frame of the ski (middle of the base under the boot). */
export const ANKLE: V3 = [0, ANKLE_ABOVE_BASE, -.048];
/** The cuff of the boot leans this much on its shell at rest. */
const CUFF: V3 = [0, Math.cos(15 * RAD), Math.sin(15 * RAD)];

export interface Leg { hip: V3; knee: V3; ankle: V3; thigh: Turn; shin: Turn; flex: number }
export interface Arm { clavicle: Place; shoulder: V3; elbow: V3; wrist: V3; grip: V3; arm: Turn; fore: Turn; hand: Turn; pole: Turn; flex: number;
  /** Angle (rad) by which the pole asked for is out of reach of the wrist;
   * turn of the forearm from thumb up toward palm down, tilt of the wrist
   * toward the thumb and bend toward the palm (rad). Angle between the forearm
   * and the shaft, on the skis. */
  strain: number; turn: number; tilt: number; bend: number; angle?: number }
export interface Trunk { hips: V3; pelvis: Place; spine: [Place, Place, Place]; chest: Place; neck: Place; head: Place }
/** A ski: under its boot, or on its own once its binding has opened, from 0 to 1. */
export interface Ski extends Place { open: number }
/** `mounts` are the boots, in the frame of the ski they are made to stand on. */
export interface Figure extends Trunk { mounts: [Place, Place]; skis: [Ski, Ski]; legs: [Leg, Leg]; arms: [Arm, Arm] }
/** The skis of a racer who stands on them. */
export const worn = ([right, left]: readonly [Place, Place]): [Ski, Ski] => [{ ...right, open: 0 }, { ...left, open: 0 }];

/* ---------------------------------------------------------------- trunk */

const CHAIN: V3[] = [sub(TRUNK.spine1, HIPS), sub(TRUNK.spine2, TRUNK.spine1), sub(TRUNK.spine3, TRUNK.spine2), sub(TRUNK.chest, TRUNK.spine3), sub(TRUNK.neck, TRUNK.chest)];
/** Part of the bend of the back that each joint has made, from the pelvis up:
 * at the sacrum, in the middle of the loins, under the ribs and between the
 * shoulder blades. The loins make two thirds of it. */
const SHARES = [0, .36, .62, .77, 1];
/** What a radian of it adds to the lean of the line from the hips to the neck. */
const CARRIES = CHAIN.reduce((s, v, k) => s + v[1] * SHARES[k], 0) / CHAIN.reduce((s, v) => s + v[1], 0);
/** Forward tilt of the line from the hips to the neck, for given tilts. */
function chord(tilts: number[]) {
  let y = 0, z = 0;
  CHAIN.forEach((v, k) => { const c = Math.cos(tilts[k]), s = Math.sin(tilts[k]); y += v[1] * c - v[2] * s; z += v[1] * s + v[2] * c; });
  return Math.atan2(z, y);
}
/** Largest bend of the back from the pelvis to the chest (rad): 80 degrees of
 * thoracolumbar flexion (AAOS), 25 of extension. */
export const BACK_BEND = [-25 * RAD, 78 * RAD] as const;
/** Tilts of the five trunk segments so that the hips-neck line leans by
 * `flex` with a back bent by `round`: the pelvis tilts over the thighs as far
 * as `most` lets it, and the back rounds more for the rest. */
export function trunkTilts(flex: number, most: number, round = plainRound(flex)) {
  const base = Math.min(flex - CARRIES * round, most);
  const at = (bend: number) => SHARES.map(s => base + bend * s);
  let bend = (flex - base) / CARRIES;
  for (let k = 0; k < 4; k++) bend += (flex - chord(at(bend))) / CARRIES;
  return at(Math.max(BACK_BEND[0], Math.min(BACK_BEND[1], bend)));
}
/** Most the shoulders turn over the pelvis (rad): 30 degrees (38 CFR 4.71a,
 * note 2), by the angle that the audit measures. */
const BACK_TURN = 29.5 * RAD;
const backTurn = (pelvis: Turn, chest: Turn) => { const [x] = after(inverse(pelvis), chest); return Math.atan2(-x[2], x[0]); };
export interface TrunkGoal {
  hips: V3;
  /** Lean of the pelvis toward +x and further lean of the chest (rad). */
  roll: number; bend: number;
  /** Turn of the shoulders over the pelvis (rad, toward +x). */
  axial: number;
  /** Forward lean of the hips-neck line, the most the pelvis may tilt and the
   * bend of the back that makes the rest. */
  flex: number; tilt: number; round?: number;
  /** Turn of the pelvis itself (rad, toward +x). */
  turn?: number;
  /** Pitch (rad, down is positive), turn and lean wanted for the head. */
  gaze: number; look: number; level: number;
}
/** Neck and head over the chest: 70 degrees back, 45 aside, 70 around. */
export const NECK = { back: 67 * RAD, forward: 40 * RAD, aside: 42 * RAD, around: 65 * RAD } as const;
/** Ends of its ranges, by the angles that the audit measures. */
const NECK_END = { back: 69 * RAD, forward: 44 * RAD, aside: 44 * RAD, around: 69 * RAD } as const;
/** A turn of the head on the chest, held within these ends: the crown leans,
 * then the face turns. */
function onNeck([x, y]: Turn): Turn {
  // Beyond a right angle the crown leans as far as it goes, the same way.
  const far = y[1] < 0 ? 1 / Math.hypot(y[0], y[2]) : 1, side = clip(y[0] * far, -Math.sin(NECK_END.aside), Math.sin(NECK_END.aside)), fore = clip(y[2] * far, -Math.sin(NECK_END.back), Math.sin(NECK_END.forward));
  const k = Math.min(1, .97 / Math.hypot(side, fore)), crown: V3 = [side * k, Math.sqrt(1 - (side * k) ** 2 - (fore * k) ** 2), fore * k];
  const face = clip(Math.atan2(-x[2], x[0]), -NECK_END.around, NECK_END.around), c = Math.cos(face), s = Math.sin(face);
  const ear = unit([c, (s * crown[2] - c * crown[0]) / crown[1], -s]);
  return [ear, crown, cross(ear, crown)];
}
export function buildTrunk(g: TrunkGoal): Trunk {
  const tilts = trunkTilts(g.flex, g.tilt, g.round), own = g.turn ?? 0;
  const turnsFor = (axial: number) => SHARES.map((s, k) => after(roll(-(g.roll + s * g.bend)), after(yaw(own), after(pitch(tilts[k]), yaw(s * (axial - own))))));
  // A back that bends aside also turns: both together stay within its range.
  let turns = turnsFor(g.axial), axial = g.axial;
  for (let k = 0; k < 4; k++) {
    const by = backTurn(turns[0], turns[4]), over = Math.abs(by) - BACK_TURN;
    if (over <= 0) break;
    axial -= Math.sign(by) * over; turns = turnsFor(axial);
  }
  const pelvis: Place = { at: sub(g.hips, turned(turns[0], sub(HIPS, TRUNK.pelvis))), turn: turns[0] };
  let at = g.hips;
  const spots = CHAIN.map((v, k) => (at = add(at, turned(turns[k], v))));
  const spine = [0, 1, 2].map(k => ({ at: spots[k], turn: turns[k + 1] })) as [Place, Place, Place];
  const chest: Place = { at: spots[3], turn: turns[4] };
  // The head looks where it should as far as the neck lets it.
  const lean = g.roll + g.bend, side = lean + clip(g.level - lean, -NECK.aside, NECK.aside);
  const down = tilts[4] + clip(g.gaze - tilts[4], -NECK.back, NECK.forward), around = g.axial + clip(g.look - g.axial, -NECK.around, NECK.around);
  const headTurn = after(chest.turn, onNeck(after(inverse(chest.turn), after(roll(-side), after(yaw(around), pitch(down))))));
  const neck: Place = { at: spots[4], turn: between(chest.turn, headTurn, NECK_SHARE) };
  const head: Place = { at: add(neck.at, turned(neck.turn, sub(TRUNK.head, TRUNK.neck))), turn: headTurn };
  return { hips: g.hips, pelvis, spine, chest, neck, head };
}
/** Hip joints of a trunk whose pelvis leans by `lean` and is turned by `turn`
 * toward +x. */
export const hipJoints = (hips: V3, lean: number, turn = 0): [V3, V3] => {
  const across: V3 = [Math.cos(lean) * Math.cos(turn) * HIP_WIDTH, -Math.sin(lean) * Math.cos(turn) * HIP_WIDTH, -Math.sin(turn) * HIP_WIDTH];
  return [sub(hips, across), add(hips, across)];
};

/* ----------------------------------------------------------------- legs */

/** Deepest knee bend drawn: within the 135 degrees of the audit (AAOS). */
export const KNEE_MAX = 134.5 * RAD;
export const FOLDED = Math.sqrt(THIGH_LENGTH ** 2 + SHIN_LENGTH ** 2 + 2 * THIGH_LENGTH * SHIN_LENGTH * Math.cos(KNEE_MAX));
export const ankleOf = (mount: Place): V3 => add(mount.at, turned(mount.turn, ANKLE));
/** Direction in which a knee naturally bends over its ski. */
export const kneeAhead = (mount: Place, i: number): V3 => turned(mount.turn, [i === 0 ? -.11 : .11, .05, 1]);

/** Middle of a two-segment limb from `from` to `to`, bent toward `ahead`. */
function bent(from: V3, to: V3, a: number, b: number, ahead: V3, least: number) {
  const line = sub(to, from), n = Math.hypot(...line) || 1e-9, d = Math.max(least, Math.min(a + b - .0001, n)), u = mul(line, 1 / n);
  const reach = (a * a - b * b + d * d) / (2 * d), h = Math.sqrt(Math.max(0, a * a - reach * reach)), out = unit(square(ahead, u));
  return { u, d, reach, h, out, joint: along(along(from, u, reach), out, h), end: along(from, u, d), flex: Math.acos(Math.max(-1, Math.min(1, (d * d - a * a - b * b) / (2 * a * b)))) };
}
/** Knee of a leg, swivelled by `turn` (rad) about the line from hip to ankle
 * from its natural bend. */
export function kneeAt(hip: V3, ankle: V3, ahead: V3, turn = 0) {
  const l = bent(hip, ankle, THIGH_LENGTH, SHIN_LENGTH, ahead, FOLDED), out = turn ? add(mul(l.out, Math.cos(turn)), mul(cross(l.u, l.out), Math.sin(turn))) : l.out;
  return { knee: along(along(hip, l.u, l.reach), out, l.h), ankle: l.end, out, flex: l.flex };
}
/** The turn that brings the shin into the sagittal plane of its boot (normal
 * `plane` through the ankle), where the cuff holds it, on its front side, or
 * as close to it as the leg reaches. */
export function kneeTurn(hip: V3, ankle: V3, ahead: V3, plane: V3) {
  const l = bent(hip, ankle, THIGH_LENGTH, SHIN_LENGTH, ahead, FOLDED), out = l.out;
  const over = cross(l.u, out), p = dot(out, plane) * l.h, q = dot(over, plane) * l.h, r = Math.hypot(p, q);
  if (r <= 1e-9) return 0;
  const centre = dot(sub(along(hip, l.u, l.reach), l.end), plane), psi = Math.atan2(q, p), open = Math.acos(Math.max(-1, Math.min(1, -centre / r)));
  const at = (a: number) => add(mul(out, Math.cos(a)), mul(over, Math.sin(a)));
  const up = sub(hip, l.end), front = Math.sign(dot(cross(up, ahead), plane)), lead = (a: number) => front * dot(cross(up, at(a)), plane);
  const [a, b] = [psi + open, psi - open].map(v => Math.atan2(Math.sin(v), Math.cos(v)));
  return lead(a) >= lead(b) ? a : b;
}
export function buildLeg(i: number, hip: V3, k: { knee: V3; ankle: V3; out: V3; flex: number }): Leg {
  const axis = cross(k.out, unit(sub(k.ankle, hip)));
  return { hip, knee: k.knee, ankle: k.ankle, flex: k.flex, thigh: onto(REST.thigh[i], KNEE[i], sub(k.knee, hip), axis), shin: onto(REST.shin[i], KNEE[i], sub(k.ankle, k.knee), axis) };
}
/** Forward tilt of a thigh from the axis of an upright pelvis that leans and
 * turns so (rad). */
export const thighFlex = (leg: { hip: V3; knee: V3 }, lean: number, turn = 0) => { const [, y, z] = unturned(after(roll(-lean), yaw(turn)), sub(leg.knee, leg.hip)); return Math.atan2(z, -y); };

/* ----------------------------------------------------------------- arms */

/** What the hand is asked: where the grip is, which way the elbow points from
 * the shoulder-hand line, the direction of the shaft from grip to tip, and
 * how far the forearm is turned from thumb up toward palm down (rad). */
export interface Reach { grip: V3; elbow: V3; shaft: V3; palmDown?: number }
/** In a relaxed fist the pole stands at this angle to the hand. The wrist
 * tilts it by 30 degrees toward the little finger and 20 the other way and
 * bends by 80 toward the palm and 70 toward the back (AAOS); the fingers let
 * the grip turn further, up to a shaft that runs along the hand and under the
 * forearm as in a tuck. The forearm turns by 80 degrees both ways from thumb
 * up, plus what the shoulder adds. */
const HOLD = [0, 1].map(i => { const f = REST.fore[i], up = POLE_TURN[i][1]; return { f, palm: unit(cross(i === 0 ? up : f, i === 0 ? f : up)), angle: Math.acos(dot(f, up)) }; });
export const WRIST = { little: 32 * RAD, thumb: 18 * RAD, fistLittle: 57 * RAD, fistThumb: 8 * RAD, palm: 62 * RAD, back: 45 * RAD, pronation: 88 * RAD, supination: 75 * RAD } as const;
const GRIP = [0, 1].map(i => sub(POLE_AT[i], JOINTS.hand[i]));
/** From the wrist to the middle of the grip (m). */
export const HAND_LENGTH = Math.hypot(...GRIP[1]);
const clip = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
/** What a degree of forearm turned away from the way wanted, of wrist bent and
 * of shaft turned away from its place in a relaxed fist is worth, in degrees of
 * shaft off its direction, and rate (1/s) at which the hand drifts back. */
const HAND_COST = [.10, .08, .03] as const, HAND_DRIFT = 10;
/** Fastest turn of the forearm, bend of the wrist and turn of the shaft in the
 * fist (rad/s), and how far off its way (rad) a shaft makes the hand turn over
 * to hold it better. */
const HAND_FASTEST = [14, 30, 60] as const, TURN_OVER = 12 * RAD;
/** Middle of the grip from the wrist of a hand. */
export const gripOf = (i: number, hand: Turn) => turned(hand, GRIP[i]);
/** Hand and pole for a turn of the forearm, a bend of the wrist and an angle
 * between forearm and shaft (rad). */
function handAt(i: number, f: V3, [thumb0, palm0]: readonly [V3, V3], turn: number, bend: number, angle: number) {
  const s = i === 0 ? -1 : 1, h = HOLD[i], c = Math.cos(turn), n = Math.sin(turn), t = add(mul(thumb0, c), mul(palm0, n)), p = add(mul(palm0, c), mul(thumb0, -n));
  const palm = add(mul(p, Math.cos(bend)), mul(f, -Math.sin(bend))), ask = angle - h.angle, tilt = clip(ask, -WRIST.little, WRIST.thumb);
  const hand = after(about(palm, s * tilt), after(about(t, -s * bend), onto(h.f, h.palm, f, p)));
  return { hand, pole: after(about(palm, s * (ask - tilt)), after(hand, POLE_TURN[i])), turn, tilt, bend };
}
/** Way the thumb points at rest with the forearm turned neither way: away from
 * the hinge of the elbow. */
const THUMB = [0, 1].map(i => unit(cross(ELBOW[i], REST.fore[i])));
/** Hand of a forearm whose pole points up along `up`: the forearm turns, the
 * wrist only tilts (fall.ts). With the forearm's direction, thumb and palm. */
export function handOn(i: number, fore: Turn, up: V3) {
  const way = turned(fore, REST.fore[i]), thumb = turned(fore, THUMB[i]), palm = mul(cross(way, thumb), i === 0 ? -1 : 1);
  return { ...handAt(i, way, [thumb, palm], clip(Math.atan2(dot(up, palm), dot(up, thumb)), -WRIST.supination, WRIST.pronation), 0, Math.acos(clip(dot(up, way), -1, 1))), thumb, palm, way };
}
/** Turn of the forearm, bend of the wrist and angle of the shaft in the fist
 * drawn last (rad), and the time since (s). */
export interface LastHand { turn: number; bend: number; angle: number; dt: number }
/** Hand and pole for a forearm along f under an elbow with this hinge and a
 * pole wanted upright along `up`, the forearm turned by about `palmDown` (rad)
 * from thumb up; `loose` more degrees (rad) in the fist. It goes on from the
 * last hand: one pole can be held in many ways. */
export function holdPole(i: number, f: V3, hinge: V3, up: V3, palmDown = 0, loose = 0, last?: LastHand) {
  const thumb0 = unit(cross(hinge, f)), palm0 = mul(cross(f, thumb0), i === 0 ? -1 : 1), h = HOLD[i], goal: V3 = [dot(up, f), dot(up, palm0), dot(up, thumb0)];
  const low = [-WRIST.supination, -WRIST.back, h.angle - WRIST.little - WRIST.fistLittle - loose], high = [WRIST.pronation, WRIST.palm, h.angle + WRIST.thumb + WRIST.fistThumb + loose];
  const rest = [palmDown, 0, h.angle], strainOf = (v: readonly number[]) => Math.acos(clip(dot(shaftIn(v).way, goal), -1, 1));
  const least = [...low], most = [...high];
  let v = last && [last.turn, last.bend, last.angle], strain: number = Math.PI;
  if (v && last) {
    const was = v, stay = 1 / (1 - Math.exp(-HAND_DRIFT * last.dt)) - 1;
    for (const [k, rate] of HAND_FASTEST.entries()) { const far = rate * last.dt, x = was[k]; [low[k], high[k]] = [Math.min(Math.max(low[k], x - far), x + far), Math.max(Math.min(high[k], x + far), x - far)]; }
    v = was.map((x, k) => clip(x, low[k], high[k]));
    for (let n = 0, moved = 1; n < 12 && moved > 1e-6; n++) {
      // Gauss-Newton on the way of the shaft, on what is not at its end.
      const { way, by } = shaftIn(v), off = sub(goal, way), pull = v.map((x, k) => dot(by[k], off) + HAND_COST[k] ** 2 * (rest[k] - x + stay * (was[k] - x)));
      const free = [0, 1, 2].filter(k => !(v![k] <= low[k] && pull[k] < 0 || v![k] >= high[k] && pull[k] > 0));
      const d = solveSmall(free.map(a => free.map(b => dot(by[a], by[b]) + (a === b ? HAND_COST[a] ** 2 * (1 + stay) : 0))), free.map(k => pull[k]));
      moved = 0; free.forEach((k, m) => { const x = clip(v![k] + clip(d[m], -.5, .5), low[k], high[k]); moved = Math.max(moved, Math.abs(x - v![k])); v![k] = x; });
    }
    strain = strainOf(v);
  }
  if (strain > TURN_OVER) {
    // Of every turn of the forearm the one that suits best, or the way to it.
    const at = (turn: number, low: readonly number[], high: readonly number[]) => {
      const c = Math.cos(turn), n = Math.sin(turn), t = goal[2] * c + goal[1] * n, p = goal[1] * c - goal[2] * n;
      let bend = Math.atan2(p, goal[0]), open = Math.asin(clip(t, -1, 1));
      if (Math.abs(bend) > Math.PI / 2) { bend -= Math.sign(bend) * Math.PI; open = Math.PI - open; }
      // A pole that trails in line with the forearm is on neither side of it.
      if (open - 2 * Math.PI > low[2] - (open - high[2])) open -= 2 * Math.PI;
      const v = [turn, clip(bend, low[1], high[1]), clip(open, low[2], high[2])], strain = strainOf(v);
      return { v, strain, cost: strain ** 2 + (HAND_COST[0] * (turn - palmDown)) ** 2 };
    };
    const from = -WRIST.supination, to = WRIST.pronation;
    let best = at(clip(palmDown, from, to), least, most);
    const tryAt = (turn: number) => { const k = at(clip(turn, from, to), least, most); if (k.cost < best.cost) best = k; };
    if (best.strain > 1e-4) {
      for (let n = 0; n <= 6; n++) tryAt(from + (to - from) * n / 6);
      for (let width = 14 * RAD; width > .4 * RAD; width *= .5) for (const turn of [best.v[0] - width, best.v[0] + width]) tryAt(turn);
    }
    if (!v) v = best.v; else if (best.strain < .5 * strain) v = at(clip(best.v[0], low[0], high[0]), low, high).v;
    strain = strainOf(v);
  }
  const [turn, bend, angle] = v!, held = handAt(i, f, [thumb0, palm0], turn, bend, angle);
  return { ...held, angle, grip: gripOf(i, held.hand), strain };
}
/** Way of the shaft up the grip (along the forearm, toward the palm and toward
 * the thumb of a forearm turned neither way) for a turn of the forearm, a bend
 * of the wrist and an angle of the shaft, and how it changes with each. */
function shaftIn([turn, bend, angle]: readonly number[]) {
  const c = Math.cos(turn), n = Math.sin(turn), cb = Math.cos(bend), sb = Math.sin(bend), ca = Math.cos(angle), z = Math.sin(angle), x = ca * cb, y = ca * sb, p = y * c + z * n, t = z * c - y * n;
  return { way: [x, p, t] as V3, by: [[0, t, -p], [-y, x * c, -x * n], [-z * cb, ca * n - z * sb * c, ca * c + z * sb * n]] as [V3, V3, V3] };
}
/** The collarbone brings the shoulder ahead and up with the arm. */
export function clavicleOf(chest: Place, i: number, toHand: V3): Place {
  const side = i === 0 ? -1 : 1, d = unit(unturned(chest.turn, toHand));
  const front = 20 * RAD * Math.max(-.5, d[2]), lift = 22 * RAD * Math.max(0, d[1] + .35);
  return { at: add(chest.at, turned(chest.turn, sub(JOINTS.clavicle[i], TRUNK.chest))), turn: after(chest.turn, after(yaw(-side * front), roll(side * lift))) };
}
export const shoulderOf = (c: Place, i: number) => add(c.at, turned(c.turn, sub(JOINTS.arm[i], JOINTS.clavicle[i])));
/** Shortest shoulder-wrist distance: an elbow bent by 145 degrees. */
export const ELBOW_MAX = 145 * RAD;
const CLOSED = Math.sqrt(ARM_LENGTH ** 2 + FOREARM_LENGTH ** 2 + 2 * ARM_LENGTH * FOREARM_LENGTH * Math.cos(ELBOW_MAX));
const FULL = ARM_LENGTH + FOREARM_LENGTH - .003;
export function buildArm(chest: Place, i: number, g: Reach, loose = 0, last?: LastHand): Arm {
  const base = add(chest.at, turned(chest.turn, sub(JOINTS.arm[i], TRUNK.chest))), clavicle = clavicleOf(chest, i, sub(g.grip, base)), shoulder = shoulderOf(clavicle, i);
  const up = unit(mul(g.shaft, -1)), solve = (to: V3) => {
    const l = bent(shoulder, to, ARM_LENGTH, FOREARM_LENGTH, g.elbow, CLOSED);
    return l.d > FULL ? bent(shoulder, along(shoulder, l.u, FULL), ARM_LENGTH, FOREARM_LENGTH, g.elbow, CLOSED) : l;
  };
  const hold = () => holdPole(i, unit(sub(l.end, l.joint)), cross(l.out, l.u), up, g.palmDown, loose, last);
  let l = solve(along(g.grip, unit(sub(g.grip, shoulder)), -HAND_LENGTH)), held = hold();
  for (let k = 0; k < 6; k++) {
    // The wrist sits where the hand puts the grip in its place.
    l = solve(sub(g.grip, held.grip)); held = hold();
    if (distance(add(l.end, held.grip), g.grip) < .0005) break;
  }
  const axis = cross(l.out, l.u);
  return { clavicle, shoulder, elbow: l.joint, wrist: l.end, grip: add(l.end, held.grip), arm: onto(REST.arm[i], ELBOW[i], sub(l.joint, shoulder), axis), fore: onto(REST.fore[i], ELBOW[i], sub(l.end, l.joint), axis),
    hand: held.hand, pole: held.pole, flex: l.flex, strain: held.strain, turn: held.turn, tilt: held.tilt, bend: held.bend, angle: held.angle };
}

/* --------------------------------------------------------- any posture */

/** Turns of the parts of a racer who is no longer over his skis (fall.ts). */
export interface Turns {
  hips: V3; pelvis: Turn; chest: Turn; head: Turn;
  thighs: Two<Turn>; shins: Two<Turn>; mounts: Two<Turn>; skis: Two<Ski>; arms: Two<Turn>; fores: Two<Turn>; hands: Two<Turn>; poles: Two<Turn>;
  /** Way to each hand from its shoulder at rest, and what its wrist does. */
  ways: Two<V3>; wrists: Two<Wrist>;
}
export type Two<T> = [T, T];
export const both = <T>(f: (i: number) => T): Two<T> => [f(0), f(1)];
/** Segments of the back, hips first, for a pelvis and a chest turned so: the
 * vertebrae share the turn between them. The last one leads to the neck. */
export const backOf = (pelvis: Turn, chest: Turn): V3[] => CHAIN.map((v, k) => turned(SHARES[k] === 0 ? pelvis : SHARES[k] === 1 ? chest : between(pelvis, chest, SHARES[k]), v));
/** Share of the turn of the head that the neck takes. */
export const NECK_SHARE = .45;
/** From the foot of the neck to the head. */
export const neckOf = (chest: Turn, head: Turn): V3 => turned(between(chest, head, NECK_SHARE), sub(TRUNK.head, TRUNK.neck));
/** Turn of the forearm, tilt and bend of the wrist (rad), see Arm. */
export type Wrist = Pick<Arm, "strain" | "turn" | "tilt" | "bend">;
export function figureOf(t: Turns): Figure {
  const spots: V3[] = [];
  backOf(t.pelvis, t.chest).reduce((at, v) => { const next = add(at, v); spots.push(next); return next; }, t.hips);
  const chest: Place = { at: spots[3], turn: t.chest }, joint = (from: V3, turn: Turn, a: SideBone, b: SideBone, i: number) => add(from, turned(turn, sub(JOINTS[b][i], JOINTS[a][i])));
  const bend = (a: V3, b: V3) => Math.acos(clip(dot(unit(a), unit(b)), -1, 1));
  const legs = both((i): Leg => {
    const hip = add(t.hips, turned(t.pelvis, sub(JOINTS.thigh[i], HIPS))), knee = joint(hip, t.thighs[i], "thigh", "shin", i), ankle = joint(knee, t.shins[i], "shin", "foot", i);
    return { hip, knee, ankle, thigh: t.thighs[i], shin: t.shins[i], flex: bend(sub(knee, hip), sub(ankle, knee)) };
  });
  const arms = both((i): Arm => {
    const clavicle = clavicleOf(chest, i, t.ways[i]), shoulder = shoulderOf(clavicle, i), elbow = joint(shoulder, t.arms[i], "arm", "fore", i), wrist = joint(elbow, t.fores[i], "fore", "hand", i);
    return { ...t.wrists[i], clavicle, shoulder, elbow, wrist, grip: add(wrist, gripOf(i, t.hands[i])), arm: t.arms[i], fore: t.fores[i], hand: t.hands[i], pole: t.poles[i], flex: bend(sub(elbow, shoulder), sub(wrist, elbow)) };
  });
  return { hips: t.hips, pelvis: { at: sub(t.hips, turned(t.pelvis, sub(HIPS, TRUNK.pelvis))), turn: t.pelvis },
    spine: [0, 1, 2].map(k => ({ at: spots[k], turn: between(t.pelvis, t.chest, SHARES[k + 1]) })) as [Place, Place, Place], chest,
    neck: { at: spots[4], turn: between(t.chest, t.head, NECK_SHARE) }, head: { at: add(spots[4], neckOf(t.chest, t.head)), turn: t.head },
    mounts: both(i => ({ at: sub(legs[i].ankle, turned(t.mounts[i], ANKLE)), turn: t.mounts[i] })), skis: t.skis, legs, arms };
}

/* ----------------------------------------------------------------- pole */

/** Middle of the shaft below the grip, tip last, in the frame of the pole (y
 * up the grip), m. Slalom poles are straight; the others are bent to pass
 * round the forearm, the knee and the hips of a tuck, whose way out is at
 * BEND_WAY about the grip. */
const BEND_WAY = -73 * RAD;
const BEND = [[-.065, 0], [-.15, .016], [-.25, .052], [-.36, .086], [-.50, .108], [-.66, .112], [-.82, .098], [-.98, .070], [-1.11, .036], [-1.138, .028]] as const;
export const BENT = BEND.map(([y, out]) => [out * Math.sin(BEND_WAY), y, out * Math.cos(BEND_WAY)] as const);
export const STRAIGHT = BENT.map(([, y]) => [0, y, 0] as const);
export const shaftOf = (slalom: boolean, i: number, a: { grip: V3; pole: Turn }): V3[] =>
  (slalom ? STRAIGHT : BENT).map(([x, y, z]) => add(a.grip, turned(a.pole, [i === 0 ? -x : x, y, z])));

/* ---------------------------------------------------------------- bones */

/** Where every bone of the model is, by name (scripts/racer/rigdef.py): the
 * joints, half-way bones that round them, twist bones, boots and poles. */
export function bonesOf(f: Figure): Record<string, Place> {
  const out: Record<string, Place> = { pelvis: f.pelvis, spine1: f.spine[0], spine2: f.spine[1], spine3: f.spine[2], chest: f.chest, neck: f.neck, head: f.head };
  const swing = (rel: Turn, d: V3) => shortest(d, turned(rel, d));
  for (const i of [0, 1]) {
    const s = i === 0 ? "R" : "L", leg = f.legs[i], arm = f.arms[i], mount = f.mounts[i];
    const put = (name: string, at: V3, turn: Turn) => { out[name + s] = { at, turn }; };
    const thigh = swing(after(inverse(f.pelvis.turn), leg.thigh), REST.thigh[i]);
    put("thigh", leg.hip, leg.thigh); put("thigh0", leg.hip, after(f.pelvis.turn, thigh)); put("hip", leg.hip, after(f.pelvis.turn, byVector(mul(vector(thigh), .5))));
    put("knee", leg.knee, between(leg.thigh, leg.shin, .5)); put("shin", leg.knee, leg.shin);
    const ski = f.skis[i];
    put("ski", ski.at, ski.turn);
    for (const [name, piece] of Object.entries(piecesOf(ski, ski.open))) put(name, piece.at, piece.turn);
    put("mount", mount.at, mount.turn); put("cuff", leg.ankle, onto(CUFF, X, sub(leg.knee, leg.ankle), mount.turn[0]));
    out["clavicle" + s] = arm.clavicle;
    const upper = swing(after(inverse(arm.clavicle.turn), arm.arm), REST.arm[i]);
    put("arm", arm.shoulder, arm.arm); put("arm0", arm.shoulder, after(arm.clavicle.turn, upper)); put("shoulder", arm.shoulder, after(arm.clavicle.turn, byVector(mul(vector(upper), .5))));
    put("elbow", arm.elbow, between(arm.arm, arm.fore, .5)); put("fore", arm.elbow, arm.fore);
    const rel = after(inverse(arm.fore), arm.hand);
    put("fore1", arm.elbow, after(arm.fore, after(inverse(swing(rel, REST.fore[i])), rel)));
    put("hand", arm.wrist, arm.hand); put("pole", arm.grip, arm.pole);
  }
  return out;
}
