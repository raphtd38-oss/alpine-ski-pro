import type { PhysicsDiscipline } from "../../game/discipline-physics";
import { RAD } from "../../game/athlete/anatomy";
import type { ArmGesture } from "../../game/athlete/finish-gesture";
import { type RaceEquipment } from "../../game/athlete/ski";
import { armCapsules, foreArmOf, handOf, overSnow, poleAside, poleHeight, poleRoom, room, skiRoom, upperArmOf, type Capsule, type Ground } from "./clear";
import { ARM_LENGTH, BENT, FOREARM_LENGTH, HAND_LENGTH, JOINTS, STRAIGHT, TRUNK, both, buildArm, shaftOf, type Arm, type LastHand, type Reach, type Trunk } from "./figure";
import { X, add, after, along, cross, distance, follow, mix, mul, pitch, roll, shortest, size, solveSmall, square, sub, turned, unit, unturned, yaw, type Place, type Turn, type V3 } from "./space";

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
  /** How much the snow under him, from which heights are counted, rose since
   * the last picture (m). */
  climb: number;
  /** Poles that turn him now: on which side of him (+1 toward +x), where in the
   * heading frame, and his speed (m/s). */
  gates?: readonly { id: number; side: number; at: V3; speed: number }[];
  /** Pushing on the poles: angles of the mechanics, and the tips held. */
  poling: boolean; angles: readonly [ArmGesture, ArmGesture]; tips: readonly [V3 | undefined, V3 | undefined];
  /** In the finish area. */
  gesture?: { share: number; arms: readonly [ArmGesture, ArmGesture] };
}
interface ArmState { move: number[]; swing: number[]; wrist?: Omit<LastHand, "dt">; loose: number; lag: V3; drift: V3; speed: V3; stuck: number;
  /** Height over the snow (m) from which its free pole is kept: it leaves the
   * snow little by little. */
  tall: number;
  /** How it is carried now, in the frame of the shoulders, and how fast that
   * changes: hand, way of the elbow, way of the shaft, palm. */
  held?: number[]; pace: number[];
  /** The same as it was really drawn, while the pole is planted. */
  real?: number[];
  /** On its way to a hole where the mechanics planted the pole at once: from
   * which share, and for how long (s). */
  grasp?: { from: number; time: number };
  /** Something pushed the pole out of its hole: it is let go until it is lifted. */
  slipped?: boolean;
  /** Room left round each thing in its way, and how fast each comes nearer. */
  rooms?: readonly number[]; near: number[];
  /** Made before the other arm, without a look at it. */
  alone?: boolean }
const armState = (): ArmState => ({ move: [...REST], swing: [...REST], near: [], loose: 0, lag: [0, 0, 0], drift: [0, 0, 0], speed: [0, 0, 0], stuck: 0, tall: TIP_HEIGHT, pace: new Array<number>(10).fill(0) });
/** The shoulders of the previous picture: their middle and their frame. */
/** And the poles he clears. */
export interface ArmsState { arms: [ArmState, ArmState]; poling: number; fresh: boolean; hub?: V3; frame?: Turn; poles: Coming[];
  /** The arm that goes its way first: the other one gives way to it. */
  first: number }
export const armsState = (): ArmsState => ({ arms: [armState(), armState()], poling: 0, fresh: true, poles: [], first: 0 });

/** Natural frequency (rad/s) of a hand about its place in the shoulders: it
 * trails a body that accelerates at 10 m/s2 by 3 cm. */
const HAND_RATE = 18;
/** The same (rad/s) for a change of the way it is carried: it takes 0.1 s, as
 * a quick gesture does, and never jumps. */
const GESTURE_RATE = 30;
/** Rate (1/s) at which the push fills the arms, and height (m) over the snow
 * from which a pole on its way down aims at its hole. */
const POLING_RATE = 9, STRIKE = .35;
/** How far from its shoulder a hand reaches back after the pole it has let go
 * (m): as far as an arm goes (see `stretch`). */
const FOLLOW = .6;
/** How long it takes to plant a pole in no time (s), and the rate (1/s) from
 * which it is planted in no time. The gesture is the smoothest there is, as
 * those of a hand from a place to another. */
const PLANT = .2, SUDDEN = 30;
const gesture = (t: number) => t * t * t * (10 - 15 * t + 6 * t * t);
/** Height over the snow (m) to which a free pole is held up, and how fast it
 * gets there once out of its hole (m/s). */
const TIP_HEIGHT = .035, LIFT = .3;
/** How fast a fist closes on its pole again (rad/s). */
const CLOSE = 10;
/** Most a hand is sped up or slowed down in a gesture (m/s2), and the same for
 * the way of an elbow or of a shaft (rad/s2): at the end of a push it is
 * thrown back at the speed of the racer. */
const HAND_PULL = 200, TURN_PULL = 400;
/** Fastest a hand is let go about the shoulders (m/s), and turn of an elbow or
 * of a shaft then (rad/s). */
const THROWN = 9, SWUNG = 12;
/** A carry goes to the one that is wanted now. */
function chase(at: number[], pace: number[], goal: readonly number[], dt: number) {
  const x = [...at], v = [...pace]; follow(at, pace, goal, GESTURE_RATE, dt);
  for (const [from, to, most] of [[0, 3, HAND_PULL], [6, 9, TURN_PULL], [9, 10, TURN_PULL]] as const) {
    const pull = Math.hypot(...pace.slice(from, to).map((w, k) => (w - v[from + k]) / dt));
    if (pull <= most) continue;
    for (let k = from; k < to; k++) { pace[k] = v[k] + (pace[k] - v[k]) * most / pull; at[k] = x[k] + .5 * dt * (v[k] + pace[k]); }
  }
}
/** How far from the middle of the shoulders the hands hold planted poles (m),
 * most bend of the elbow then (rad), and how far the fist opens on a pole
 * that trails. */
const STUCK_HAND = .31, STUCK_ELBOW = 75 * RAD, OPEN_FIST = 60 * RAD;
/** Angle to the vertical (rad) of a pole that trails behind him, on the flat. */
const TRAIL = 92 * RAD;
const POLE_LENGTH = Math.hypot(...BENT.at(-1)!), STRAIGHT_LENGTH = -STRAIGHT.at(-1)![1];

/** Which way the elbow of a pushing arm points, for a hand in this direction
 * from the shoulder: behind and out from an arm held low ahead of him, and
 * from there it goes along with the arm without a roll of its own. */
const LOW_AHEAD = both(i => unit([i === 0 ? -.25 : .25, -.6, .76])), ELBOW_OUT = 30 * RAD;
const LOW_ELBOW = both(i => unit(add(mul(unit(cross(X, LOW_AHEAD[i])), Math.cos(ELBOW_OUT)), mul(unit(square([i === 0 ? -1 : 1, 0, 0], LOW_AHEAD[i])), Math.sin(ELBOW_OUT)))));
const pushElbow = (i: number, line: V3): V3 => turned(shortest(LOW_AHEAD[i], line), LOW_ELBOW[i]);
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
  st.poles = (p.gates ?? []).map(g => coming(st, g, hub, dt, slalom ? "SL" : "GS"));
  st.poling = st.fresh ? (p.poling ? 1 : 0) : st.poling + ((p.poling ? 1 : 0) - st.poling) * (1 - Math.exp(-dt * POLING_RATE));
  // The hand that crosses his chest goes first, and the other arm gives way to it.
  const next = st.poles.reduce<Coming | undefined>((a, q) => (q.near > (a?.near ?? .002) ? q : a), undefined);
  if (next) st.first = next.side > 0 === next.across[0] > .5 ? 0 : 1;
  const made: Arm[] = [];
  for (const i of st.first ? [1, 0] : [0, 1]) {
    const a = st.arms[i], shoulder = add(chest.at, turned(chest.turn, sub(JOINTS.arm[i], TRUNK.chest)));
    let want = wish(carried(id, i, turn, p.tuck), i, hub, frame);
    for (const pole of st.poles) want = clearing(want, pole, i, hub, frame, smooth(.2, .8, open));
    // Behind him, once the push is over, the poles fly up level with the slope.
    const g = p.angles[i], back = smooth(-5 * RAD, -40 * RAD, g.shoulder);
    if (st.poling > .01) {
      const push = byAngles(shoulder, i, { ...g, pole: g.pole + back * Math.max(0, TRAIL + p.slope - g.pole) });
      want = share(want, { ...push, elbow: pushElbow(i, unit(sub(push.grip, shoulder))) }, st.poling);
    }
    // How firmly the snow holds the tip, on its way down or in its hole, and
    // how far the body has left it behind, up to an arm nearly straight. Then
    // the hand lets go, or that arm would be pulled back by its own pole: it
    // goes on the way it was going, the pole still pointing at its hole.
    const tip = p.tips[i], long = slalom ? STRAIGHT_LENGTH : POLE_LENGTH, line = tip && unit(sub(tip, shoulder));
    const planted = tip ? 1 - smooth(0, STRIKE, tip[1] - p.ground(tip[0], tip[2])) : 0, left = tip ? smooth(long + reachAt(55 * RAD), long + reachAt(15 * RAD), distance(tip, shoulder)) : 0;
    if (line && planted * left > 0) want = share(want, { grip: along(shoulder, line, FOLLOW), elbow: pushElbow(i, line), shaft: line }, planted * left);
    if (p.gesture && p.gesture.share > 0) want = share(want, byAngles(shoulder, i, p.gesture.arms[i]), smooth(0, 1, p.gesture.share));
    // It gets there as a gesture does.
    const goal = [...unturned(frame, sub(want.grip, hub)), ...unturned(frame, unit(want.elbow)), ...unturned(frame, unit(want.shaft)), want.palmDown ?? 0];
    if (st.fresh || !a.held || dt <= 0) { a.held = goal; a.pace = goal.map(() => 0); a.lag = [0, 0, 0]; a.drift = [0, 0, 0]; a.speed = [0, 0, 0]; }
    else {
      chase(a.held, a.pace, goal, dt);
      // A hand has a mass: it trails what its place in the shoulders does.
      const place = a.held.slice(0, 3) as unknown as V3, now = add(hub, turned(frame, place)), before = add(st.hub!, turned(st.frame!, place));
      const w = HAND_RATE, speed = mul(add(sub(now, before), [0, p.climb, 0]), 1 / dt), pull = mul(sub(speed, a.speed), 1 / dt), k = 1 / (1 + 2 * w * dt + w * w * dt * dt);
      a.drift = [0, 1, 2].map(n => (a.drift[n] - dt * (w * w * a.lag[n] + clip(pull[n], -60, 60))) * k) as unknown as V3;
      a.lag = [0, 1, 2].map(n => clip(a.lag[n] + dt * a.drift[n], -.08, .08)) as unknown as V3;
      a.speed = speed;
    }
    const h = a.held;
    const to = sub(add(add(hub, turned(frame, [h[0], h[1], h[2]])), a.lag), shoulder);
    want = { grip: along(shoulder, unit(to), stretch(Math.hypot(...to))), elbow: turned(frame, unit([h[3], h[4], h[5]])), shaft: turned(frame, unit([h[6], h[7], h[8]])), palmDown: h[9] };
    const down = planted * (1 - left);
    if (down < .1) a.slipped = false;
    // A push that begins has its poles in the snow at once: the hands take
    // the time of a gesture to get there.
    if (!down || a.slipped || st.fresh) a.grasp = undefined; else if (down - a.stuck > SUDDEN * dt) a.grasp ??= { from: a.stuck, time: 0 };
    if (a.grasp) { a.grasp.time += dt; if (a.grasp.time >= PLANT) a.grasp = undefined; }
    a.stuck = a.slipped ? 0 : a.grasp ? a.grasp.from + (down - a.grasp.from) * gesture(a.grasp.time / PLANT) : down;
    a.tall = a.stuck ? 0 : st.fresh ? TIP_HEIGHT : Math.min(TIP_HEIGHT, a.tall + dt * LIFT);
    if (a.stuck < .01) a.stuck = 0;
    // The fist opens at once and closes in a tenth of a second.
    const open_ = OPEN_FIST * Math.max(a.stuck, st.poling * back);
    a.loose = st.fresh ? open_ : Math.max(open_, a.loose - dt * CLOSE);
    const was = [...a.held], arm = made[i] = clearArm(a, want, i, p, chest, hub, shoulder, frame, made, e, slalom, st.fresh ? 1e3 : dt);
    // Holding a planted pole is no gesture: once let go, the hand goes on from
    // where it really is, as fast as it really goes. What it gives way comes
    // on top.
    if (a.stuck) {
      const line = unit(sub(arm.grip, shoulder)), off = square(sub(arm.elbow, shoulder), line);
      const q = a.move, real = [...sub(unturned(frame, sub(sub(arm.grip, a.lag), hub)), [(i === 0 ? -1 : 1) * q[0], q[1], q[2]]), ...(Math.hypot(...off) > .01 ? unturned(frame, unit(off)) : a.held.slice(3, 6)), ...unturned(frame, mul(arm.pole[1], -1)), arm.turn];
      a.held.forEach((v, k) => { a.held![k] += (real[k] - v) * a.stuck; });
      a.real ??= was;
      if (!st.fresh && dt > 0) {
        a.pace = a.pace.map((v, k) => v + ((real[k] - a.real![k]) / dt - v) * a.stuck);
        for (const [from, to, most] of [[0, 3, THROWN], [3, 6, SWUNG], [6, 9, SWUNG], [9, 10, SWUNG]] as const) { const fast = Math.hypot(...a.pace.slice(from, to)); if (fast > most) for (let k = from; k < to; k++) a.pace[k] *= most / fast; }
      }
      a.real = real;
    } else a.real = undefined;
  }
  st.fresh = false; st.hub = hub; st.frame = frame;
  return made as [Arm, Arm];
}
const share = (a: Reach, b: Reach, t: number): Reach => ({ grip: mix(a.grip, b.grip, t), elbow: unit(mix(a.elbow, b.elbow, t)), shaft: unit(mix(unit(a.shaft), unit(b.shaft), t)), palmDown: (a.palmDown ?? 0) * (1 - t) + (b.palmDown ?? 0) * t });

/** How he clears a pole that turns him, in slalom and in giant slalom
 * (docs/PIQUETS.md). He leans over its foot, and it comes nearer to his shoulders
 * as he goes: his hand meets it `ahead` metres in front of them. Up to `across`
 * metres from their middle there, the outside hand crosses to it; farther, the
 * inside one strikes it; and none where it is out of reach. */
const CLEARING = {
  ahead: .45, across: { SL: .36, GS: .32 }, reach: [.55, .70],
  /** Where it will be then, from the way he sees it now, which hardly changes as
   * it comes: metres aside at the strike for a metre aside each metre ahead, more
   * of it for each second left and less for its square; and what is added to that,
   * with the square of the time left. Found on the racer's own run, good to 5 cm a
   * twentieth of a second before, 8 to 12 cm a tenth before. */
  seen: { SL: [.53, 3.7, -3, -.04, -3.2], GS: [.42, 12.5, -19.4, .05, -2.9] }, far: .3,
  /** Where each hand goes from the middle of his shoulders (m): beyond the pole,
   * up, ahead. And where the inside one waits while the outside one strikes, past
   * the pole on its other side. */
  outside: [.14, -.24, .42], inside: [.05, -.25, .48], aside: [.58, -.34, .16],
  /** Each goes there in a gesture of `going` seconds that ends `lead` metres before
   * the strike, stays there, and comes back. He changes hands when the pole is
   * `sure` metres on the other side of `across`, until `late` seconds before, as
   * fast as `mind` (rad/s). */
  going: .30, lead: .1, stays: .06, back: .30, sure: .10, late: .14, mind: 18,
} as const;
/** A pole that turns him: on which side, where it will be at the strike (m from
 * the middle of his shoulders toward it), how much his hands are there, and how
 * much of it is for the outside one (0 to 1, where that goes, how fast). */
interface Coming { id: number; side: number; place: number; near: number; across: number[]; to: number; pace: number[] }
function coming(st: ArmsState, gate: NonNullable<ArmsInput["gates"]>[number], hub: V3, dt: number, race: "SL" | "GS"): Coming {
  const C = CLEARING, { id, side, speed } = gate, was = st.poles.find(q => q.id === id), begun = !!was && was.near >= .01;
  const z = gate.at[2] - hub[2], left = (z - C.ahead) / speed, l = clip(left, 0, C.far), [a, more, less, b, drop] = C.seen[race];
  const place = left < 0 && was ? was.place : side * (gate.at[0] - hub[0]) / Math.max(z, C.ahead) * (a + more * l + less * l * l) + b + drop * l * l;
  const t = left - C.lead / speed - 2 / GESTURE_RATE, near = t > 0 ? gesture(Math.max(0, 1 - t / C.going)) : 1 - gesture(clip((-t - C.stays) / C.back, 0, 1));
  const to = begun && (left < C.late || Math.abs(place - C.across[race]) < C.sure) ? was.to : place < C.across[race] ? 1 : 0;
  const across = begun ? was.across : [to], pace = begun ? was.pace : [0];
  if (dt > 0) follow(across, pace, [to], C.mind, dt);
  return { id, side, place, near, across, to, pace };
}
/** The outside hand crosses his chest to strike the pole away with its guard
 * before it comes to him, and the inside arm goes round it; or that one strikes
 * a pole that passes farther. */
function clearing(want: Reach, pole: Coming, i: number, hub: V3, frame: Turn, open: number): Reach {
  const C = CLEARING, s = i === 0 ? -1 : 1, inside = pole.side === s, across = clip(pole.across[0], 0, 1);
  const share = pole.near * open * (1 - smooth(C.reach[0], C.reach[1], Math.abs(pole.place))) * (inside ? 1 : across);
  if (share < .002) return want;
  const at = (v: readonly [number, number, number]): V3 => add(hub, [pole.side * (pole.place + v[0]), v[1], v[2]]);
  if (inside) return { ...want, grip: mix(want.grip, mix(at(C.inside), add(hub, turned(frame, [s * C.aside[0], C.aside[1], C.aside[2]])), across), share) };
  return { ...want, grip: mix(want.grip, at(C.outside), share), elbow: unit(mix(want.elbow, turned(frame, [s * .75, -.45, -.2]), share)), shaft: unit(mix(want.shaft, turned(frame, [s * .78, -.55, -.30]), share)) };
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
/** Room over what is kept under which something is about to be touched: only
 * then may an arm go round it, or faster than it dodges. */
const TOUCH = -.003;
/** Angle (rad) between a pole and the way it is wanted that counts as much as
 * something about to be touched. */
const WRUNG = 25 * RAD;
/** Beyond this no difference is made (m). */
const FAR = .5;
/** How much a missing EASY counts against a move of 10 cm. */
const PUSH = 5;
/** Natural frequencies (rad/s) at which an arm finds an easier place, and at
 * which it gets out of the way of something close. It does so for what comes
 * nearer as if this were already there in AHEAD (s), at most SOONEST (m)
 * earlier, and only slowly forgets it (1/s). */
const EASY_RATE = 30, DODGE_RATE = 45, AHEAD = .05, CALM = 12, SOONEST = .04;
/** Moves from which the way round something is sought when the nearest one is
 * no way out: out, up, ahead or back, the pole swung out, up or down. */
const ROUND: readonly Move[] = [[.10, 0, 0, 0, .25, 0], [0, .12, 0, .30, .15, 0], [.05, 0, .14, 0, .20, 0], [.05, 0, -.14, 0, .20, 0], [0, 0, 0, .45, .10, 0], [0, 0, 0, -.45, .10, 0], [.05, .05, 0, 0, .55, .3], [.12, .12, .12, .3, .4, 0], [0, 0, 0, 0, -.25, 0]];

/** How many of them are looked at closely. */
const LOOKS = 3;

/** The shaft as near its way as it is over the snow. */
export function overGround(grip: V3, shaft: V3, long: number, ground: Ground, tall = TIP_HEIGHT): V3 {
  let d = shaft;
  for (let n = 0; n < 3; n++) {
    const tip = along(grip, d, long), lack = tall - (tip[1] - ground(tip[0], tip[2]));
    if (lack <= 0) break;
    const flat = Math.hypot(d[0], d[2]) || 1e-9, up = clip(d[1] + lack / long, -1, .9), k = Math.sqrt(1 - up * up) / flat;
    d = [d[0] * k, up, d[2] * k];
  }
  return d;
}
/** The wish after a move q. */
function moved(q: Move, want: Reach, i: number, shoulder: V3, frame: Turn, ground: Ground, tall: number): Reach {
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
  return { ...want, grip, elbow, shaft: overGround(grip, shaft, POLE_LENGTH, ground, Math.max(tall, 2 * POLE_ROOM)) };
}
/** From the shoulder to the grip with an elbow bent by this (rad). */
const reachAt = (elbow: number) => { const f = FOREARM_LENGTH + .055; return Math.sqrt(ARM_LENGTH ** 2 + f * f + 2 * ARM_LENGTH * f * Math.cos(elbow)); };
/** Arm whose pole is planted or about to be: the hand holds it by its tip, at
 * the angle of the mechanics, within reach of the arm. */
function held(q: Move, free: Reach, st: ArmState, i: number, p: ArmsInput, chest: Place, hub: V3, shoulder: V3, slalom: boolean, last?: LastHand): Arm {
  const s = i === 0 ? -1 : 1, long = slalom ? STRAIGHT_LENGTH : POLE_LENGTH, own = along(free.grip, free.shaft, long);
  const aim = mix(own, p.tips[i]!, st.stuck), most = reachAt(8 * RAD), over = sub(shoulder, aim);
  const line0 = Math.atan2(over[2], over[1]), put = (wide: number, a: number): V3 => { const flat = Math.sqrt(1 - wide * wide); return along(aim, [wide, flat * Math.cos(a), flat * Math.sin(a)], long); };
  // As far out as a hand pushes, or toward the line from the tip to the
  // shoulder when it would not reach there.
  const far = clip((hub[0] + s * (STUCK_HAND + q[0]) - aim[0]) / long, -.5, .5), near = over[0] / size(over);
  let toLine = 0;
  if (distance(put(far, line0), shoulder) > most) { let lo = 0, hi = 1; for (let n = 0; n < 12; n++) { const mid = .5 * (lo + hi); if (distance(put(far + (near - far) * mid, line0), shoulder) > most) lo = mid; else hi = mid; } toLine = hi; }
  const wide = far + (near - far) * toLine, at = (a: number) => put(wide, a);
  // Ahead of the line from the tip to the shoulder, neither further than the
  // arm reaches nor closer than a pushing elbow bends.
  const ahead = (reach: number) => { let lo = 0, hi = Math.PI; for (let n = 0; n < 14; n++) { const mid = .5 * (lo + hi); if (distance(at(line0 + mid), shoulder) < reach) lo = mid; else hi = mid; } return line0 + lo; };
  const a = clip(p.angles[i].pole, ahead(reachAt(STUCK_ELBOW)), ahead(most));
  const grip = mix(free.grip, at(a), st.stuck), shaft = unit(sub(aim, grip)), line = unit(sub(grip, shoulder));
  const off = pushElbow(i, line), way = add(mul(off, Math.cos(q[5])), mul(cross(line, off), s * Math.sin(q[5])));
  const arm = buildArm(chest, i, { grip, elbow: unit(mix(free.elbow, way, st.stuck)), shaft, palmDown: (free.palmDown ?? 0) * (1 - st.stuck) }, st.loose, last);
  // The shaft goes exactly through its hole.
  const now = unit(sub(shaftOf(slalom, i, arm).at(-1)!, arm.grip));
  return { ...arm, pole: after(shortest(now, unit(mix(now, unit(sub(aim, arm.grip)), smooth(0, .4, st.stuck)))), arm.pole) };
}
/** One thing in the way of an arm: the room (m) it leaves over what is always
 * kept, and the room that is enough to ignore it. */
export interface Obstacle { room: (a: ArmShape) => number; easy: number; over: number }
export interface ArmShape { arm: Arm; upper: Capsule; fore: Capsule; hand: Capsule; shaft: V3[] }
export const shapeOf = (i: number, arm: Arm, slalom: boolean): ArmShape => ({ arm, upper: upperArmOf(i, arm), fore: foreArmOf(i, arm), hand: handOf(i, arm), shaft: shaftOf(slalom, i, arm) });
/** Everything arm i and its pole must stay clear of: every part of the body,
 * the other arm and its pole, the skis and the snow. */
export function obstacles(p: Pick<ArmsInput, "body" | "mounts" | "ground">, i: number, other: Arm | undefined, e: RaceEquipment, slalom: boolean, stuck = false): Obstacle[] {
  const out: Obstacle[] = [], arms = other ? armCapsules(1 - i, other) : [], add_ = (room: Obstacle["room"], easy = EASY) => out.push({ room, easy, over: EASY });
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
  add_(a => (stuck ? FAR : poleHeight(a.shaft, p.ground) - POLE_ROOM), SNUG);
  if (other) { const shaft = shaftOf(slalom, 1 - i, other); add_(a => poleRoom(shaft, [a.upper, a.fore, a.hand], [], e).gap - POLE_ROOM); }
  // Nor does it like a pole its wrist cannot hold the way it is wanted.
  add_(a => EASY * Math.max(0, 1 - a.arm.strain / WRUNG));
  return out;
}
const least = (v: readonly number[]) => { let m = Infinity; for (const x of v) if (x < m) m = x; return m; };
const size_ = (q: Move, from: Move = REST) => Math.hypot(...q.map((v, k) => WEIGHT[k] * (v - from[k])));
/** How far from its shoulder a hand is held (m) to be where it is wanted: an
 * arm slows down before it is straight. */
const NEARLY = reachAt(45 * RAD), STRETCHED = reachAt(12 * RAD);
const stretch = (far: number) => (far < NEARLY ? far : NEARLY + (STRETCHED - NEARLY) * (1 - Math.exp(-(far - NEARLY) / (STRETCHED - NEARLY))));
/** The way least costly out of the way, reached from the move of the previous
 * frame without a jump: a few steps of least squares on the room missing. */
function clearArm(st: ArmState, want: Reach, i: number, p: ArmsInput, chest: Place, hub: V3, shoulder: V3, frame: Turn, others: readonly Arm[], e: RaceEquipment, slalom: boolean, dt: number): Arm {
  const other = others[1 - i]; if (st.alone !== !other) st.rooms = undefined;
  st.alone = !other;
  const last = !st.wrist || dt >= 1 ? undefined : { ...st.wrist, dt };
  const make = (q: Move) => { const free = moved(q, want, i, shoulder, frame, p.ground, st.tall); return st.stuck ? held(q, free, st, i, p, chest, hub, shoulder, slalom, last) : buildArm(chest, i, free, st.loose, last); };
  // A pole in its hole goes through the snow. What comes nearer is given way
  // to sooner.
  const inWay = () => obstacles(p, i, other, e, slalom, !!p.tips[i] && !st.slipped).map((o, k) => { const more = Math.min(SOONEST, AHEAD * (st.near[k] ?? 0)); return { ...o, easy: o.easy + more, over: o.over + more }; });
  let around = inWay();
  const left = (q: Move, of: readonly number[] | undefined = undefined) => { const a = shapeOf(i, make(q), slalom); return of ? of.map(k => Math.min(FAR, around[k].room(a))) : around.map(o => Math.min(FAR, o.room(a))); };
  const was = st.move, step = [.004, .004, .004, .01, .01, .02];
  let press = 0;
  if (dt < 1 && st.rooms) { const before = st.rooms, now = left(was); press = 1 - smooth(TOUCH, EASY, least(now)); st.near = now.map((r, k) => Math.max((before[k] - r) / dt, (st.near[k] ?? 0) * Math.exp(-dt * CALM), 0)); }
  else st.near = [];
  around = inWay();
  // What a move costs with the room it leaves: squares of its size over 10 cm
  // and of the room missing over EASY.
  const worth = (q: Move, rooms: readonly number[]) => { let v = (size_(q) / .1) ** 2; for (let k = 0; k < rooms.length; k++) v += PUSH * (Math.max(0, around[k].easy - rooms[k]) / around[k].over) ** 2; return v; };
  /** A few steps of least squares from a move, on what is near. */
  const search = (from: Move) => {
    let q = [...from], rooms = left(q), value = worth(q, rooms);
    for (let n = 0; n < 6; n++) {
      const near: number[] = [];
      rooms.forEach((r, k) => { if (r < around[k].easy) near.push(k); });
      if (!near.length && size_(q) < .001) break;
      // No further than it does good.
      const slope = near.length ? q.map((_, k) => { const w = q.map((v, j) => (j === k ? v + step[k] : v)), r = left(w, near); return near.map((j, m) => (r[m] - rooms[j]) / step[k]); }) : q.map(() => []);
      const A = q.map((_, a) => q.map((_, b) => { let v = a === b ? (WEIGHT[a] / .1) ** 2 : 0; for (let j = 0; j < near.length; j++) v += PUSH / around[near[j]].over ** 2 * slope[a][j] * slope[b][j]; return v; }));
      const g = q.map((v, a) => { let r = -v * (WEIGHT[a] / .1) ** 2; for (let j = 0; j < near.length; j++) r += PUSH / around[near[j]].over ** 2 * (around[near[j]].easy - rooms[near[j]]) * slope[a][j]; return r; });
      // What is at its limit stays there, and the rest of the move makes up for it.
      q.forEach((v, a) => { if (g[a] < 0 ? v > MOST[a][0] + 1e-6 : v < MOST[a][1] - 1e-6) return; g[a] = 0; for (let b = 0; b < q.length; b++) A[a][b] = A[b][a] = a === b ? 1 : 0; });
      const d = solveSmall(A, g), long = size_(d);
      if (long < .0015) break;
      let k = long > .12 ? .12 / long : 1, better = false;
      for (let m = 0; m < 5 && !better; m++, k *= .4) {
        const next = q.map((v, a) => clip(v + k * d[a], MOST[a][0], MOST[a][1])), r = left(next), v = worth(next, r);
        if (v < value - 1e-4) { q = next; rooms = r; value = v; better = true; }
      }
      if (!better) break;
    }
    return { q, rooms, value, least: least(rooms) };
  };
  /** The nearest way out; from the wrong side of something, the shortest one
   * round it. Only the most promising ones are looked at closely. */
  const way = () => {
    let found = search(was);
    if (found.least >= TOUCH) return found;
    const starts = [1, 2, 3].flatMap(wide => ROUND.map(round => round.map((v, k) => clip(v * wide + was[k], MOST[k][0], MOST[k][1]))))
      .map(q => ({ q, value: worth(q, left(q)) })).sort((a, b) => a.value - b.value);
    for (const start of starts.slice(0, LOOKS)) {
      const other = search(start.q);
      if (other.least < TOUCH ? other.least > found.least : found.least < TOUCH || other.value < found.value) found = other;
    }
    return found;
  };
  let found = way();
  // A leg or a ski pushes the pole out of its hole, as far as that takes.
  if (found.least < TOUCH && st.stuck && p.tips[i]) {
    const deep = st.stuck, first = found; let best = deep; st.slipped = true;
    for (const share of [.6, .3, 0]) {
      st.stuck = deep * share; around = inWay();
      const out = way();
      if (out.least > found.least) { found = out; best = st.stuck; }
      if (found.least >= TOUCH) break;
    }
    st.stuck = best; if (found === first) st.slipped = false;
    around = inWay();
  }
  let { q } = found;
  if (dt < 1) {
    // As fast as an arm dodges, unless something would be touched.
    const goal = q, next = [...was], swing = [...st.swing]; follow(next, swing, goal, EASY_RATE + (DODGE_RATE - EASY_RATE) * press, dt);
    const part = (t: number) => next.map((v, a) => clip(v + (goal[a] - v) * t, MOST[a][0], MOST[a][1])), enough = Math.min(TOUCH, found.least - 1e-4);
    q = part(0); st.swing = swing;
    if (least(left(q)) < enough) {
      let lo = 0, hi = 1; for (let n = 0; n < 6; n++) { const mid = .5 * (lo + hi); if (least(left(part(mid))) >= enough) hi = mid; else lo = mid; }
      q = part(hi); st.swing = q.map((v, a) => (v - was[a]) / dt);
    }
  } else st.swing = [...REST];
  st.move = q; st.rooms = left(q);
  const arm = make(q); st.wrist = { turn: arm.turn, bend: arm.bend, angle: arm.angle! };
  return arm;
}
