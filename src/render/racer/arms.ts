import type { PhysicsDiscipline } from "../../game/discipline-physics";
import { RAD } from "../../game/athlete/anatomy";
import type { ArmGesture } from "../../game/athlete/finish-gesture";
import { type RaceEquipment } from "../../game/athlete/ski";
import { armCapsules, foreArmOf, handOf, overSnow, poleAside, poleHeight, poleRoom, room, skiRoom, upperArmOf, type Capsule, type Ground } from "./clear";
import { ARM_LENGTH, BENT, FOREARM_LENGTH, HAND_LENGTH, JOINTS, STRAIGHT, TRUNK, buildArm, shaftOf, type Arm, type Reach, type Trunk } from "./figure";
import { X, add, after, along, cross, distance, mix, mul, pitch, roll, shortest, square, sub, turned, unit, unturned, yaw, type Place, type Turn, type V3 } from "./space";

/* Arms and poles (docs/SKIEUR.md). The hands are held in the frame of the
 * shoulders, where a racer of each discipline carries them; they trail the
 * body a little, as any mass does, and give way to it, to the skis and to the
 * snow by the smallest move that clears them. */

/** Where a hand is carried: out from the middle of the shoulders, up and
 * ahead (m), the way its elbow points and its shaft trails (out, up, ahead),
 * and how far the palm is turned down from thumb up (rad). */
export interface Carry { hand: V3; elbow: V3; shaft: V3; palmDown: number }
/** Between the turns, and on the outside and the inside of a turn in which
 * the body leans by 50 degrees. */
export interface Carries { level: Carry; outer: Carry; inner: Carry }
const carry = (hand: V3, elbow: V3, shaft: V3, palmDown: number): Carry => ({ hand, elbow, shaft, palmDown: palmDown * RAD });
/** Out of the tuck: hands ahead and apart, low to keep the wind off, elbows
 * away from the body. The outside hand drives low and ahead, the inside one is
 * held up out of the snow and leads the turn. */
export const OPEN: Record<PhysicsDiscipline, Carries> = {
  SL: { level: carry([.32, -.24, .45], [.60, -.75, -.25], [.36, -.52, -.78], 15), outer: carry([.33, -.26, .44], [.60, -.75, -.25], [.41, -.34, -.85], 15), inner: carry([.33, -.16, .50], [.65, -.72, -.24], [.46, -.45, -.77], 15) },
  GS: { level: carry([.36, -.26, .42], [.75, -.62, -.30], [.28, -.42, -.86], 25), outer: carry([.36, -.30, .42], [.75, -.62, -.30], [.28, -.30, -.91], 25), inner: carry([.34, -.18, .48], [.75, -.60, -.30], [.34, -.30, -.88], 25) },
  SG: { level: carry([.36, -.25, .42], [.75, -.62, -.30], [.26, -.32, -.91], 30), outer: carry([.36, -.28, .42], [.75, -.62, -.30], [.26, -.25, -.93], 30), inner: carry([.34, -.18, .48], [.75, -.60, -.30], [.32, -.25, -.91], 30) },
  DH: { level: carry([.38, -.24, .42], [.78, -.60, -.30], [.26, -.30, -.92], 30), outer: carry([.38, -.27, .42], [.78, -.60, -.30], [.26, -.25, -.93], 30), inner: carry([.36, -.18, .48], [.78, -.58, -.30], [.32, -.25, -.91], 30) },
};
/** Fists together below the chin, forearms ahead of the knees, shafts along
 * them and round the hips. */
export const TUCK: Carry = carry([.115, -.07, .54], [-.11, -.99, .11], [.18, -.09, -.98], 78);
/** Lean of the body (rad) at which the arms are carried as in a full turn. */
export const FULL_LEAN = 50 * RAD;
const blend = (a: Carry, b: Carry, t: number): Carry => ({ hand: mix(a.hand, b.hand, t), elbow: unit(mix(a.elbow, b.elbow, t)), shaft: unit(mix(a.shaft, b.shaft, t)), palmDown: a.palmDown + (b.palmDown - a.palmDown) * t });
const smooth = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const clip = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
/** How arm i is carried: `turn` is the lean toward +x, in full turns. */
export function carried(id: PhysicsDiscipline, i: number, turn: number, tuck: number): Carry {
  const { level, outer, inner } = OPEN[id], out = i === 0 ? turn : -turn, t = smooth(0, 1, Math.abs(out));
  // A slalom racer keeps his hands up between the gates: he only tucks them
  // where the course leaves him the time.
  return blend(blend(level, out > 0 ? outer : inner, t), TUCK, id === "SL" ? smooth(.75, 1, tuck) : tuck);
}

export interface ArmsInput {
  trunk: Trunk;
  /** Legs, trunk and head. */
  body: readonly Capsule[]; mounts: readonly [Place, Place]; ground: Ground;
  /** Tuck (0 to 1), lean of the body and of the shoulders toward +x, turn of
   * the shoulders and slope down the heading (rad). */
  tuck: number; incline: number; lean: number; axial: number; slope: number;
  /** Turning pole of the next gate in the heading frame, and time to it (s). */
  gate?: { at: V3; time: number };
  /** Pushing on the poles: angles of the mechanics, and the tips held. */
  poling: boolean; angles: readonly [ArmGesture, ArmGesture]; tips: readonly [V3 | undefined, V3 | undefined];
  /** In the finish area. */
  gesture?: { share: number; arms: readonly [ArmGesture, ArmGesture] };
}
interface ArmState { move: number[]; turn?: number; loose: number; lag: V3; drift: V3; was?: V3; speed: V3; stuck: number; tip?: V3;
  /** Something pushed the pole out of its hole: it is let go until it is lifted. */
  slipped?: boolean }
const armState = (): ArmState => ({ move: [...REST], loose: 0, lag: [0, 0, 0], drift: [0, 0, 0], speed: [0, 0, 0], stuck: 0 });
export interface ArmsState { arms: [ArmState, ArmState]; poling: number; fresh: boolean }
export const armsState = (): ArmsState => ({ arms: [armState(), armState()], poling: 0, fresh: true });

/** Natural frequency (rad/s) of a hand about its place in the shoulders: it
 * trails a body that accelerates at 10 m/s2 by 3 cm. */
const HAND_RATE = 18;
/** Rate (1/s) at which a hand leaves the pole it had planted, and height (m)
 * over the snow from which one on its way down aims at its hole. */
const FREE_RATE = 26, POLING_RATE = 9, STRIKE = .35;
/** How far from the middle of the shoulders the hands hold planted poles (m),
 * most bend of the elbow then (rad), and how far the fist opens on a pole
 * that trails. */
const STUCK_HAND = .31, STUCK_ELBOW = 75 * RAD, OPEN_FIST = 60 * RAD;
/** Angle to the vertical (rad) of a pole that trails behind him, on the flat. */
const TRAIL = 92 * RAD;
const POLE_LENGTH = Math.hypot(...BENT.at(-1)!), STRAIGHT_LENGTH = -STRAIGHT.at(-1)![1];

/** Shoulder and grip of an arm given by its joint angles (finish-gesture.ts):
 * flexion of the shoulder from the vertical and of the elbow, sideways share
 * of both segments, pole to the vertical, in the heading frame. */
export function byAngles(shoulder: V3, i: number, g: ArmGesture): Reach {
  const s = i === 0 ? -1 : 1, bent = g.shoulder + g.elbow;
  const upper = unit([s * g.out, -Math.cos(g.shoulder), Math.sin(g.shoulder)]), fore = unit([s * g.fore, -Math.cos(bent), Math.sin(bent)]);
  const elbow = along(shoulder, upper, ARM_LENGTH), grip = along(elbow, fore, FOREARM_LENGTH + HAND_LENGTH), line = unit(sub(grip, shoulder)), off = square(sub(elbow, shoulder), line);
  return { grip, elbow: Math.hypot(...off) > .01 ? unit(off) : unit([s * .4, -.5, -.75]), shaft: [s * .055, -Math.cos(g.pole), -Math.sin(g.pole)] };
}

/** The hands ride on the shoulders: square to the slope, turned and leaning
 * with them, a little less. */
export const shoulderFrame = (p: Pick<ArmsInput, "axial" | "slope" | "lean">): Turn => {
  const z = turned(after(yaw(.8 * p.axial), pitch(p.slope)), [0, 0, 1]), x = unit(square(turned(roll(-.9 * p.lean), X), z));
  return [x, cross(z, x), z];
};
export const hubOf = (chest: Place) => add(chest.at, turned(chest.turn, sub([0, JOINTS.arm[1][1], JOINTS.arm[1][2]], TRUNK.chest)));
/** The wish of a carry in the heading frame. */
export function wish(c: Carry, i: number, hub: V3, frame: Turn): Reach {
  const s = i === 0 ? -1 : 1, place = (o: V3): V3 => turned(frame, [s * o[0], o[1], o[2]]);
  return { grip: add(hub, place(c.hand)), elbow: place(c.elbow), shaft: place(c.shaft), palmDown: c.palmDown };
}

export function buildArms(st: ArmsState, p: ArmsInput, id: PhysicsDiscipline, e: RaceEquipment, dt: number): [Arm, Arm] {
  const chest = p.trunk.chest, slalom = id === "SL", hub = hubOf(chest), frame = shoulderFrame(p);
  const turn = clip(p.incline / FULL_LEAN, -1, 1), open = 1 - p.tuck;
  st.poling = st.fresh ? (p.poling ? 1 : 0) : st.poling + ((p.poling ? 1 : 0) - st.poling) * (1 - Math.exp(-dt * POLING_RATE));
  const made: Arm[] = [];
  for (const i of [0, 1]) {
    const a = st.arms[i], shoulder = add(chest.at, turned(chest.turn, sub(JOINTS.arm[i], TRUNK.chest)));
    let want = wish(carried(id, i, turn, p.tuck), i, hub, frame);
    if (slalom && p.gate && open > .3) want = cross_(want, p.gate, i, hub, frame, open);
    // Behind him, once the push is over, the poles fly up level with the slope.
    const g = p.angles[i], back = smooth(-5 * RAD, -40 * RAD, g.shoulder);
    if (st.poling > .01) want = share(want, byAngles(shoulder, i, { ...g, pole: g.pole + back * Math.max(0, TRAIL + p.slope - g.pole) }), st.poling);
    if (p.gesture && p.gesture.share > 0) want = share(want, byAngles(shoulder, i, p.gesture.arms[i]), smooth(0, 1, p.gesture.share));
    // A hand has a mass: it trails what its place in the shoulders does.
    if (st.fresh || !a.was || dt <= 0) { a.lag = [0, 0, 0]; a.drift = [0, 0, 0]; a.speed = [0, 0, 0]; }
    else {
      const w = HAND_RATE, speed = mul(sub(want.grip, a.was), 1 / dt), pull = mul(sub(speed, a.speed), 1 / dt), k = 1 / (1 + 2 * w * dt + w * w * dt * dt);
      a.drift = [0, 1, 2].map(n => (a.drift[n] - dt * (w * w * a.lag[n] + clip(pull[n], -60, 60))) * k) as unknown as V3;
      a.lag = [0, 1, 2].map(n => clip(a.lag[n] + dt * a.drift[n], -.08, .08)) as unknown as V3;
      a.speed = speed;
    }
    a.was = want.grip;
    want = { ...want, grip: add(want.grip, a.lag) };
    // The tip of a pole being planted, held or let go: before the arm is
    // straight, or it would be pulled back by its own pole.
    const tip = p.tips[i], long = slalom ? STRAIGHT_LENGTH : POLE_LENGTH;
    const down = tip ? (1 - smooth(0, STRIKE, tip[1] - p.ground(tip[0], tip[2]))) * (1 - smooth(long + reachAt(55 * RAD), long + reachAt(15 * RAD), distance(tip, shoulder))) : 0;
    if (down < .1) a.slipped = false;
    a.stuck = Math.max(a.slipped ? 0 : down, st.fresh ? 0 : a.stuck * Math.exp(-dt * FREE_RATE));
    if (tip) a.tip = tip;
    if (a.stuck < .01 || !a.tip) a.stuck = 0;
    a.loose = OPEN_FIST * Math.max(a.stuck, st.poling * back);
    made[i] = clearArm(a, want, i, p, chest, hub, shoulder, frame, made, e, slalom, st.fresh ? 1e3 : dt);
  }
  st.fresh = false;
  return made as [Arm, Arm];
}
const share = (a: Reach, b: Reach, t: number): Reach => ({ grip: mix(a.grip, b.grip, t), elbow: unit(mix(a.elbow, b.elbow, t)), shaft: unit(mix(unit(a.shaft), unit(b.shaft), t)), palmDown: (a.palmDown ?? 0) * (1 - t) + (b.palmDown ?? 0) * t });

/** Slalom: the outside hand crosses to strike the pole away with its guard as
 * the shin passes it; the inside hand stays out of the way. */
function cross_(want: Reach, gate: { at: V3; time: number }, i: number, hub: V3, frame: Turn, open: number): Reach {
  const s = i === 0 ? -1 : 1, near = Math.exp(-(((gate.time - .02) / (gate.time > 0 ? .13 : .09)) ** 2)), pole = Math.sign(gate.at[0]) || 1;
  const reach = near * open * (1 - smooth(.75, 1.15, Math.abs(gate.at[0] - hub[0])));
  if (reach < .01) return want;
  if (pole === s) return { ...want, grip: add(want.grip, mul(turned(frame, [s * .05, .02, -.05]), reach)) };
  // Fist in front of the pole, a forearm ahead of the chest.
  const to = unturned(frame, sub([gate.at[0], hub[1] - .24, hub[2] + .50], hub)), grip = add(hub, turned(frame, [clip(to[0], -.24, .24), clip(to[1], -.34, -.10), clip(to[2], .40, .56)]));
  return { ...want, grip: mix(want.grip, grip, reach), elbow: unit(mix(want.elbow, turned(frame, [s * .75, -.45, -.2]), reach)), shaft: unit(mix(want.shaft, turned(frame, [s * .78, -.55, -.30]), reach)) };
}

/* --------------------------------------------------- out of the way */

/** A move away from the wish: the hand out, up and ahead (m), the shaft up and
 * out, the elbow out (rad). */
type Move = readonly number[];
const REST: Move = [0, 0, 0, 0, 0, 0];
/** What a move costs, in metres: a shaft turned by 1 rad as a hand moved by
 * 35 cm, an elbow swung out by 1 rad as one moved by 15 cm. */
const WEIGHT = [1, 1, 1, .35, .35, .15] as const;
/** Largest moves. */
const MOST = [[-.20, .45], [-.35, .55], [-.45, .35], [-.9, 1], [-.4, .9], [-.8, .9]] as const;
/** Room always kept round the arms, the poles and over the snow (m), and room
 * they like to have: they begin to give way there, before anything touches. */
const ARM_ROOM = .004, POLE_ROOM = .006, EASY = .030, SNUG = .008;
/** Beyond this no difference is made (m). */
const FAR = .5;
/** Height over the snow (m) to which a free pole is held up. */
const TIP_HEIGHT = .035;
/** How much a missing EASY counts against a move of 10 cm. */
const PUSH = 5;
/** Fastest a hand gets out of the way (m/s) and rate at which it does (1/s). */
const DODGE = 3.2, DODGE_RATE = 24;
/** Moves from which the way round something is sought when the nearest one is
 * no way out: out, up, ahead or back, the pole swung out, up or down. */
const ROUND: readonly Move[] = [[.10, 0, 0, 0, .25, 0], [0, .12, 0, .30, .15, 0], [.05, 0, .14, 0, .20, 0], [.05, 0, -.14, 0, .20, 0], [0, 0, 0, .45, .10, 0], [0, 0, 0, -.45, .10, 0], [.05, .05, 0, 0, .55, .3], [.12, .12, .12, .3, .4, 0], [0, 0, 0, 0, -.25, 0]];
/** Fastest turn of a forearm (rad/s). */
const FOREARM_TURN = 14;

/** The shaft as near its way as it is over the snow. */
export function overGround(grip: V3, shaft: V3, long: number, ground: Ground): V3 {
  let d = shaft;
  for (let n = 0; n < 3; n++) {
    const tip = along(grip, d, long), lack = TIP_HEIGHT - (tip[1] - ground(tip[0], tip[2]));
    if (lack <= 0) break;
    const flat = Math.hypot(d[0], d[2]) || 1e-9, up = clip(d[1] + lack / long, -1, .9), k = Math.sqrt(1 - up * up) / flat;
    d = [d[0] * k, up, d[2] * k];
  }
  return d;
}
/** The wish after a move q. */
function moved(q: Move, want: Reach, i: number, shoulder: V3, frame: Turn, ground: Ground): Reach {
  const s = i === 0 ? -1 : 1, grip = add(want.grip, turned(frame, [s * q[0], q[1], q[2]]));
  let shaft = unit(want.shaft), elbow = want.elbow;
  if (q[3] || q[4]) {
    const side = unit(cross(frame[1], shaft)), up = cross(shaft, side);
    shaft = unit(add(add(mul(shaft, Math.cos(q[3])), mul(up, Math.sin(q[3]))), mul(frame[0], s * q[4])));
  }
  if (q[5]) {
    const line = unit(sub(grip, shoulder)), off = unit(square(elbow, line));
    elbow = add(mul(off, Math.cos(q[5])), mul(cross(line, off), s * Math.sin(q[5])));
  }
  return { ...want, grip, elbow, shaft: overGround(grip, shaft, POLE_LENGTH, ground) };
}
/** From the shoulder to the grip with an elbow bent by this (rad). */
const reachAt = (elbow: number) => { const f = FOREARM_LENGTH + .055; return Math.sqrt(ARM_LENGTH ** 2 + f * f + 2 * ARM_LENGTH * f * Math.cos(elbow)); };
/** Arm whose pole is planted, about to be or just let go: the hand holds it by
 * its tip, at the angle of the mechanics, within reach of the arm. Let go, it
 * leaves its hole and trails until the pole swings freely. */
function held(q: Move, free: Reach, st: ArmState, i: number, p: ArmsInput, chest: Place, hub: V3, shoulder: V3, slalom: boolean, last?: readonly [number, number]): Arm {
  const s = i === 0 ? -1 : 1, long = slalom ? STRAIGHT_LENGTH : POLE_LENGTH, own = along(free.grip, free.shaft, long);
  // Out of its hole the tip stays over the snow all its way.
  const out = (v: V3): V3 => (p.tips[i] ? v : [v[0], Math.max(v[1], p.ground(v[0], v[2]) + 2 * POLE_ROOM), v[2]]);
  const aim = out(mix(own, out(p.tips[i] ?? st.tip!), st.stuck)), wide = clip((hub[0] + s * (STUCK_HAND + q[0]) - aim[0]) / long, -.5, .5), flat = Math.sqrt(1 - wide * wide);
  const at = (a: number): V3 => along(aim, [wide, flat * Math.cos(a), flat * Math.sin(a)], long);
  // Ahead of the line from the tip to the shoulder, neither further than the
  // arm reaches nor closer than a pushing elbow bends.
  const line0 = Math.atan2(shoulder[2] - aim[2], shoulder[1] - aim[1]);
  const ahead = (reach: number) => { let lo = 0, hi = Math.PI; for (let n = 0; n < 14; n++) { const mid = .5 * (lo + hi); if (distance(at(line0 + mid), shoulder) < reach) lo = mid; else hi = mid; } return line0 + lo; };
  const a = clip(p.angles[i].pole, ahead(reachAt(STUCK_ELBOW)), ahead(reachAt(8 * RAD)));
  const grip = mix(free.grip, at(a), st.stuck), shaft = unit(sub(aim, grip)), line = unit(sub(grip, shoulder));
  const off = unit(square([s * .45, -.5, -.75], line)), way = add(mul(off, Math.cos(q[5])), mul(cross(line, off), s * Math.sin(q[5])));
  const arm = buildArm(chest, i, { grip, elbow: unit(mix(free.elbow, way, st.stuck)), shaft, palmDown: (free.palmDown ?? 0) * (1 - st.stuck) }, st.loose, last);
  // The shaft goes exactly through its hole.
  const now = unit(sub(shaftOf(slalom, i, arm).at(-1)!, arm.grip));
  return { ...arm, pole: after(shortest(now, unit(mix(now, unit(sub(aim, arm.grip)), smooth(0, .4, st.stuck)))), arm.pole) };
}
/** One thing in the way of an arm: the room (m) it leaves over what is always
 * kept, and the room that is enough to ignore it. */
export interface Obstacle { room: (a: ArmShape) => number; easy: number }
export interface ArmShape { arm: Arm; upper: Capsule; fore: Capsule; hand: Capsule; shaft: V3[] }
export const shapeOf = (i: number, arm: Arm, slalom: boolean): ArmShape => ({ arm, upper: upperArmOf(i, arm), fore: foreArmOf(i, arm), hand: handOf(i, arm), shaft: shaftOf(slalom, i, arm) });
/** Everything arm i and its pole must stay clear of: every part of the body,
 * the other arm and its pole, the skis and the snow. */
export function obstacles(p: Pick<ArmsInput, "body" | "mounts" | "ground">, i: number, other: Arm | undefined, e: RaceEquipment, slalom: boolean, stuck = 0): Obstacle[] {
  const out: Obstacle[] = [], arms = other ? armCapsules(1 - i, other) : [], add_ = (room: Obstacle["room"], easy = EASY) => out.push({ room, easy });
  for (const c of [...p.body, ...arms]) {
    const leg = c.name.startsWith("thigh") || c.name.startsWith("shank");
    add_(a => room(a.fore, c) - ARM_ROOM); add_(a => room(a.hand, c) - ARM_ROOM);
    if (!leg || !c.name.endsWith("RL"[i])) add_(a => poleRoom(a.shaft, [c], [], e).gap - POLE_ROOM);
    if (leg) add_(a => room(a.upper, c) - ARM_ROOM);
  }
  const own = [p.body.find(c => c.name === "thigh" + "RL"[i])!, p.body.find(c => c.name === "shank" + "RL"[i])!] as const;
  add_(a => poleAside(a.shaft, i, own) - POLE_ROOM);
  // A pole lies along its own arm in a tuck.
  add_(a => poleRoom(a.shaft, [a.upper, a.fore], [], e).gap - POLE_ROOM, SNUG);
  for (const m of p.mounts) {
    for (const part of ["upper", "fore", "hand"] as const) add_(a => (a[part].b[1] > .6 ? FAR : skiRoom(m, a[part].a, a[part].b, a[part].ra, a[part].rb, e) - ARM_ROOM));
    add_(a => poleRoom(a.shaft, [], [m], e).gap - POLE_ROOM);
  }
  add_(a => Math.min(overSnow(a.upper, p.ground, [.5, 1]), overSnow(a.fore, p.ground), overSnow(a.hand, p.ground, [1])) - ARM_ROOM);
  if (stuck < 1) add_(a => poleHeight(a.shaft, p.ground) - POLE_ROOM * (1 - stuck), SNUG);
  if (other) { const shaft = shaftOf(slalom, 1 - i, other); add_(a => poleRoom(shaft, [a.upper, a.fore, a.hand], [], e).gap - POLE_ROOM); }
  return out;
}
const least = (v: readonly number[]) => { let m = Infinity; for (const x of v) if (x < m) m = x; return m; };
const size_ = (q: Move, from: Move = REST) => Math.hypot(...q.map((v, k) => WEIGHT[k] * (v - from[k])));
/** The way least costly out of the way, reached from the move of the previous
 * frame without a jump: a few steps of least squares on the room missing. */
function clearArm(st: ArmState, want: Reach, i: number, p: ArmsInput, chest: Place, hub: V3, shoulder: V3, frame: Turn, others: readonly Arm[], e: RaceEquipment, slalom: boolean, dt: number): Arm {
  const other = others[1 - i], last = st.turn === undefined || dt >= 1 ? undefined : [st.turn, FOREARM_TURN * dt] as const;
  const make = (q: Move) => { const free = moved(q, want, i, shoulder, frame, p.ground); return st.stuck ? held(q, free, st, i, p, chest, hub, shoulder, slalom, last) : buildArm(chest, i, free, st.loose, last); };
  // A pole in its hole goes through the snow.
  const inWay = () => obstacles(p, i, other, e, slalom, p.tips[i] && !st.slipped ? 1 : st.stuck);
  let around = inWay();
  const left = (q: Move, of: readonly number[] | undefined = undefined) => { const a = shapeOf(i, make(q), slalom); return of ? of.map(k => Math.min(FAR, around[k].room(a))) : around.map(o => Math.min(FAR, o.room(a))); };
  const was = st.move, step = [.004, .004, .004, .01, .01, .02];
  // What a move costs with the room it leaves: squares of its size over 10 cm
  // and of the room missing over EASY.
  const worth = (q: Move, rooms: readonly number[]) => { let v = (size_(q) / .1) ** 2; for (let k = 0; k < rooms.length; k++) v += PUSH * (Math.max(0, around[k].easy - rooms[k]) / EASY) ** 2; return v; };
  /** A few steps of least squares from a move, on what is near. */
  const search = (from: Move) => {
    let q = [...from], rooms = left(q), value = worth(q, rooms), asked = false;
    for (let n = 0; n < 6; n++) {
      const near: number[] = [];
      rooms.forEach((r, k) => { if (r < around[k].easy) near.push(k); });
      if (!near.length && size_(q) < .001) break;
      asked = true;
      // No further than it does good.
      const slope = near.length ? q.map((_, k) => { const w = q.map((v, j) => (j === k ? v + step[k] : v)), r = left(w, near); return near.map((j, m) => (r[m] - rooms[j]) / step[k]); }) : q.map(() => []);
      const A = q.map((_, a) => q.map((_, b) => { let v = a === b ? (WEIGHT[a] / .1) ** 2 : 0; for (let j = 0; j < near.length; j++) v += PUSH / EASY ** 2 * slope[a][j] * slope[b][j]; return v; }));
      const g = q.map((v, a) => { let r = -v * (WEIGHT[a] / .1) ** 2; for (let j = 0; j < near.length; j++) r += PUSH / EASY ** 2 * (around[near[j]].easy - rooms[near[j]]) * slope[a][j]; return r; });
      const d = solve(A, g), long = size_(d);
      if (long < .0015) break;
      let k = long > .12 ? .12 / long : 1, better = false;
      for (let m = 0; m < 5 && !better; m++, k *= .4) {
        const next = q.map((v, a) => clip(v + k * d[a], MOST[a][0], MOST[a][1])), r = left(next), v = worth(next, r);
        if (v < value - 1e-4) { q = next; rooms = r; value = v; better = true; }
      }
      if (!better) break;
    }
    return { q, rooms, value, asked, least: least(rooms) };
  };
  /** The nearest way out; from the wrong side of something, the shortest one
   * round it. */
  const way = () => {
    let found = search(was);
    for (const wide of [1, 2, 3]) {
      if (found.least >= 0) break;
      for (const round of ROUND) {
        const other = search(round.map((v, k) => clip(v * wide + was[k], MOST[k][0], MOST[k][1])));
        if (other.least < 0 ? other.least > found.least : found.least < 0 || other.value < found.value) found = { ...other, asked: true };
      }
    }
    return found;
  };
  let found = way();
  // A leg or a ski pushes the pole out of its hole, as far as that takes.
  if (found.least < 0 && st.stuck && p.tips[i]) {
    const deep = st.stuck, first = found; let best = deep; st.slipped = true;
    for (const share of [.6, .3, 0]) {
      st.stuck = deep * share; around = inWay();
      const out = way();
      if (out.least > found.least) { found = out; best = st.stuck; }
      if (found.least >= 0) break;
    }
    st.stuck = best; if (found === first) st.slipped = false;
    around = inWay();
  }
  let { q } = found; const { rooms, asked } = found;
  if (asked && dt < 1) {
    // No faster than an arm dodges, unless something would be touched.
    const far = size_(q, was), k = Math.min(1 - Math.exp(-dt * DODGE_RATE), far > 0 ? DODGE * dt / far : 1), part = (t: number) => was.map((v, a) => v + (q[a] - v) * t);
    let t = k; const got = least(left(part(t))), end = least(rooms);
    if (got < 0 && end >= 0) { let lo = k, hi = 1; for (let n = 0; n < 6; n++) { const mid = .5 * (lo + hi); if (least(left(part(mid))) >= 0) hi = mid; else lo = mid; } t = hi; }
    else if (got < 0 && end > got) t = 1;
    q = part(t);
  }
  st.move = q;
  const arm = make(q); st.turn = arm.turn;
  return arm;
}
/** Solves a small symmetric system. */
function solve(A: number[][], b: number[]) {
  const n = b.length, m = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < n; c++) for (let r = c + 1; r < n; r++) { const f = m[r][c] / m[c][c]; for (let k = c; k <= n; k++) m[r][k] -= f * m[c][k]; }
  const x = new Array<number>(n).fill(0);
  for (let r = n - 1; r >= 0; r--) { let v = m[r][n]; for (let k = r + 1; k < n; k++) v -= m[r][k] * x[k]; x[r] = v / m[r][r]; }
  return x;
}
