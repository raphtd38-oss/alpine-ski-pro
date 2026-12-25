import { RAD, SHANK, STANCE_HALF, THIGH, type AthleteSample, type LimbSample } from "../game/athlete/anatomy";
import { BOOT_LEAN, HIP_FORWARD, ankleOf, hipOf, massOf, type Boot, type Pose } from "../game/athlete/posture";
import { ANKLE_ABOVE_BASE, type RaceEquipment } from "../game/athlete/ski";
import { terrainHeight } from "../game/course";
import { ALPINE_START_GATE, fromStartFrame, startHeading } from "../game/start-gate";
import { clamp, type Course, type Frame } from "../game/types";
import { stageOf } from "./racer/body";

/* The next racer warms up in the start house (docs/CABANE_DEPART.md).
 *
 * He is on his skis, both poles planted and his hands on the grips. He loosens
 * one leg, bends his knees twice, loosens the other leg, then shifts his
 * weight from ski to ski and looks down the course. No recorded clip can do
 * that with skis on: the order and the time of each move are those of a
 * recorded leg shake (Rocketbox, m_idle_shake_leg_01: the hips go over the
 * other foot first, the foot leaves the ground, swings and comes back, the
 * weight last), and the posture is solved, at any moment, from what holds him
 * up. So it is the same again for a replay, wherever it starts. */

/** What he does at a moment, for the diagnostics and the tests. */
export type WarmUpBeat = "stand" | "right-leg" | "left-leg" | "knees" | "weight";
export interface WarmUp { beat: WarmUpBeat; athlete: AthleteSample; /** Turn of each ski from its heading (rad), the -x one first. */ yaw: [number, number] }

/** The start film shows him from 2.0 to 4.6 s after it begins, 10 s before the
 * signal; then the same again. */
export const FILM_BEFORE_START = 10, WARM_UP_LOOP = 14;

/** Bib 41 in the start house: his place in its frame (m) and his heading. */
export const WAITING = { x: .38, z: .47, yaw: 12 * RAD } as const;
/** Holes of his poles: aside and ahead of his boots, and how deep (m). */
const POLE = { aside: .40, ahead: .42, deep: .04 } as const;

/** From 0 to 1 the way a limb gets from one place to another: with the least
 * jerk (Flash and Hogan, J. Neurosci. 1985, 5(7), 1688-1703). */
const glide = (x: number) => { const t = clamp(x, 0, 1); return t * t * t * (t * (6 * t - 15) + 10); };
const between = (t: number, from: number, to: number) => glide((t - from) / (to - from));
/** 0 until `on`, 1 from there until `off`, each taking `rise` seconds. */
const held = (t: number, on: number, off: number, rise: number) => between(t, on, on + rise) * (1 - between(t, off - rise, off));

/** Legs loosened one after the other: which one (0 is the -x one), when its
 * ski leaves the snow and when it is back, and the time of a swing (s). His
 * weight starts for the other one before that, and ends its way back after:
 * from and until when (s). */
const SWINGS = [{ leg: 1, off: .85, on: 2.45, beat: .8 }, { leg: 0, off: 4.1, on: 5.7, beat: .8 }] as const;
const LIFT = .3, OVER = [-.28, .40] as const, BACK = [-.45, .25] as const;
/** Two quick bends of the knees: from when, and seconds each. */
const BENDS = { from: 2.62, each: .65, times: 2 } as const;
/** Weight shifted from ski to ski: from when, seconds each way, and how much. */
const SHIFTS = { from: 7.4, each: 1.5, times: 2, share: .55 } as const;

/** Knee flexion upright on both skis, on one, how much more it gives as the
 * other leg swings ahead, and at the lowest of a bend. */
const KNEE = { stand: 27 * RAD, single: 33 * RAD, give: 3 * RAD, bent: 72 * RAD } as const;
/** Flexion of the cuffs of the boots (rad) upright and at the lowest, and over
 * a foot off the snow: a shin rests on its tongue. */
const CUFF = { stand: 2 * RAD, bent: 10 * RAD, free: 3 * RAD } as const;
/** A ski swung ahead: its tip rises, for its tail to stay over the snow, and
 * its whole length keeps that clear of the snow, ahead and as it comes back. */
const SWUNG = { pitch: 11.5 * RAD, clear: .03, back: .06, out: 3 * RAD } as const;
/** Place of the resultant of the snow under his boots and his poles, ahead of
 * the middle of the boots (m): upright, and at the lowest of a bend. */
const BASE = { stand: .075, bent: .025 } as const;
/** On one ski, the pole of the other side takes a tenth of his weight: this
 * share of the way to the ski is enough for him to stay up. */
const ONE_SKI = .62;
/** Lean of the hips and of the chest toward the ski he stands on (rad). */
const HIP_LEAN = 3 * RAD, CHEST_LEAN = 5 * RAD;
/** Deep breaths, 18 a minute (rad of the back). */
const BREATH = .7 * RAD, BREATHS = 2 * Math.PI * 18 / 60;

/** Channels of the moves at a time (s). */
function script(seconds: number) {
  const t = ((Number.isFinite(seconds) ? seconds : 0) % WARM_UP_LOOP + WARM_UP_LOOP) % WARM_UP_LOOP;
  let beat: WarmUpBeat = "stand", side = 0;
  /** Of each leg: how far it is lifted, and swung ahead (0 to 1). */
  const lifted = [0, 0], ahead = [0, 0];
  for (const { leg, off, on, beat: swing } of SWINGS) {
    side += (leg ? -1 : 1) * between(t, off + OVER[0], off + OVER[1]) * (1 - between(t, on + BACK[0], on + BACK[1]));
    if (t <= off || t >= on) continue;
    lifted[leg] = held(t, off, on, LIFT); ahead[leg] = .5 - .5 * Math.cos(2 * Math.PI * (t - off) / swing);
    beat = leg ? "left-leg" : "right-leg";
  }
  const bends = (t - BENDS.from) / BENDS.each, bent = bends > 0 && bends < BENDS.times ? .5 - .5 * Math.cos(2 * Math.PI * bends) : 0;
  if (bends > 0 && bends < BENDS.times) beat = "knees";
  const shifts = (t - SHIFTS.from) / (2 * SHIFTS.each);
  if (shifts > 0 && shifts < SHIFTS.times) { beat = "weight"; side += SHIFTS.share * Math.sin(2 * Math.PI * shifts) * held(shifts, 0, SHIFTS.times, .4); }
  return { t, beat, side, lifted, ahead, bent };
}

/** The boot of a ski off the snow: hung from its hip by a leg whose shin keeps
 * its lean in the boot, `clear` over the snow at its lowest point. */
function hung(hip: readonly number[], side: number, pitch: number, clear: number, lean: number, half: number): Boot {
  // Middle of the ski, then its ankle.
  const middle = clear + half * Math.abs(Math.sin(pitch)), ankle = middle + ANKLE_ABOVE_BASE * Math.cos(pitch) - .048 * Math.sin(pitch);
  const across = hip[0] - side * STANCE_HALF, down = Math.hypot(hip[1] - ankle, across), shin = lean - pitch;
  const thigh = Math.acos(clamp((down - SHANK * Math.cos(shin)) / THIGH, -1, 1));
  const at = hip[2] + THIGH * Math.sin(thigh) - SHANK * Math.sin(shin) + .048 * Math.cos(pitch) + ANKLE_ABOVE_BASE * Math.sin(pitch);
  const lead = at / Math.cos(pitch);
  return { side, heave: middle - lead * Math.sin(pitch), pitch, roll: 0, yaw: 0, lead };
}
/** Lean of the shin of a leg over the ski it stands flat on, along the ski and
 * across it (rad). */
function shinOver(hip: readonly number[], boot: Boot) {
  const ankle = ankleOf(boot), up = hip[1] - ankle[1], aside = hip[0] - ankle[0], down = Math.hypot(up, aside), along = hip[2] - ankle[2], length = Math.hypot(down, along);
  const open = Math.acos(clamp((length * length + SHANK * SHANK - THIGH * THIGH) / (2 * length * SHANK), -1, 1));
  return { lean: Math.atan2(along, down) + open, aside: Math.atan2(aside, up) };
}

/** The posture that stands on these boots, on the -x ski (-1), on both (0) or
 * on the +x one (1): its legs as bent as asked, its centre of mass over what
 * holds it up. */
function standing(side: number, knee: number, cuff: number, base: number, boots: readonly [Boot, Boot]): Pose {
  const shin = BOOT_LEAN + cuff, thigh = knee - shin, long = SHANK * Math.cos(shin) + THIGH * Math.cos(thigh), on = [.5 - .5 * side, .5 + .5 * side];
  const pose: Pose = { incline: 0, roll: HIP_LEAN * side, bend: (CHEST_LEAN - HIP_LEAN) * side, shift: 0, hip: 0, fore: -.048 + SHANK * Math.sin(shin) - THIGH * Math.sin(thigh) - HIP_FORWARD, flex: 0, lean: 0, compact: 0, lead: 0 };
  /** Both hips at the height his legs give them. */
  const level = (shift: number) => {
    pose.shift = shift; pose.hip = 0;
    pose.hip = [-1, 1].reduce((sum, s, i) => { const [x, y] = hipOf(pose, s); return sum + on[i] * (ANKLE_ABOVE_BASE + Math.sqrt(long ** 2 - (x - s * STANCE_HALF) ** 2) - y); }, 0);
    return massOf(pose, boots)[0] - ONE_SKI * side * STANCE_HALF;
  };
  // A straight line, nearly: two steps of the secant.
  let a = 0, off = level(0);
  for (let n = 0; n < 3 && Math.abs(off) > 1e-6; n++) { const b = a - off * 1.1, next = level(b), step = next === off ? 0 : next * (b - a) / (next - off); a = b - step; off = level(a); }
  const bent = massOf(pose, boots)[2]; pose.flex = Math.PI / 2;
  const reach = massOf(pose, boots)[2] - bent;
  pose.flex = Math.asin(clamp((base - bent) / reach, 0, .95));
  return pose;
}

/** What he does `seconds` after the start film began. `tips` are the holes of
 * his poles in the world and `course` where the piste is, turned from his
 * heading toward +x (rad). */
export function warmUp(seconds: number, equipment: RaceEquipment, tips: readonly (readonly [number, number, number])[], course: number): WarmUp {
  const { t, beat, side, lifted, ahead, bent } = script(seconds), half = 4 / 9 * equipment.length, single = Math.abs(side);
  const knee = KNEE.stand + (KNEE.single - KNEE.stand) * single + KNEE.give * (lifted[0] * ahead[0] + lifted[1] * ahead[1]) + (KNEE.bent - KNEE.stand) * bent, cuff = CUFF.stand + (CUFF.bent - CUFF.stand) * bent, base = BASE.stand + (BASE.bent - BASE.stand) * bent;
  const boots = [-1, 1].map((s): Boot => ({ side: s, heave: 0, roll: 0, pitch: 0, yaw: 0, lead: 0 })) as [Boot, Boot], rest = boots.map(b => ({ ...b }));
  // The hips are over the ski he stands on, the other leg hangs from them, and
  // its weight counts in the balance.
  let pose = standing(side, knee, cuff, base, boots);
  for (let n = 0; n < 3 && (lifted[0] || lifted[1]); n++) {
    for (const i of [0, 1]) if (lifted[i]) {
      const hip = hipOf(pose, boots[i].side), still = shinOver(hip, rest[i] as Boot), up = lifted[i], pitch = SWUNG.pitch * up * ahead[i];
      boots[i] = hung(hip, boots[i].side, pitch, up * (SWUNG.clear + SWUNG.back * (1 - ahead[i])), still.lean + (BOOT_LEAN + CUFF.free - still.lean) * up, half);
      // A shin is locked sideways in its boot: the ski leans with it.
      boots[i].roll = up * shinOver(hip, boots[i]).aside * .6; boots[i].yaw = boots[i].side * up * SWUNG.out;
    }
    pose = standing(side, knee, cuff, base, boots);
  }
  pose.flex += BREATH * Math.sin(BREATHS * t);
  // He looks down the course, and at the ski he swings.
  const at = lifted[0] ? 0 : 1, down = lifted[at] * .8;
  const gaze = [course + (boots[at].side * 8 * RAD - course) * down, (7 + 27 * down) * RAD] as const;
  const legs = boots.map((b, i): LimbSample => ({ heave: b.heave, pitch: b.pitch, roll: b.roll, bend: .004 * (1 - lifted[i]), twist: 0, cuff: cuff + (CUFF.free - cuff) * lifted[i],
    ...(b.lead && { ahead: b.lead }), shoulder: .62, elbow: 1.2, pronation: .34, pole: -4 * RAD, tip: [...tips[i]] })) as [LimbSample, LimbSample];
  return { beat, yaw: [boots[0].yaw, boots[1].yaw], athlete: { hip: pose.hip, bank: 0, trunk: pose.flex, counter: 0, axial: -5 * RAD * (lifted[1] * ahead[1] - lifted[0] * ahead[0]), legs, poling: true, pose, gaze } };
}

/** Where he waits, before he moves. */
export interface Stance { frame: Frame; tips: (readonly [number, number, number])[]; course: number }
export function waitingStance(course: Course): Stance {
  const [x, z] = fromStartFrame(course.id, WAITING.x, WAITING.z), heading = WAITING.yaw + startHeading(course.id);
  const frame: Frame = { x, z, t: 0, heading, height: 0, edge: 0, tuck: 0, fallen: 0 }, stage = stageOf(frame, course);
  // His poles stand in the snow on either side of him, a little ahead.
  const tips = [-1, 1].map(side => { const [px, , pz] = stage.toWorld([side * POLE.aside, 0, POLE.ahead]); return [px, terrainHeight(px, pz, course) - POLE.deep, pz] as const; });
  // He looks through the open front, over the racer in the gate.
  return { frame, tips, course: Math.atan2(-WAITING.x, ALPINE_START_GATE.z - WAITING.z) - WAITING.yaw };
}
/** Him, `seconds` after the start film began. */
export function waitingFrame({ frame, tips, course }: Stance, seconds: number, equipment: RaceEquipment): { beat: WarmUpBeat; frame: Frame } {
  const { beat, athlete, yaw } = warmUp(seconds, equipment, tips, course);
  return { beat, frame: { ...frame, t: Number.isFinite(seconds) ? seconds : 0, athlete, skiYawLeft: frame.heading + yaw[0], skiYawRight: frame.heading + yaw[1] } };
}
