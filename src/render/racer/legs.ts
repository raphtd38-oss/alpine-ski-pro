import { RAD } from "../../game/athlete/anatomy";
import type { RaceEquipment } from "../../game/athlete/ski";
import { BOOT_TOP, RADII, overSnow, room, shankOf, skiRoom, thighOf, type Capsule, type Ground } from "./clear";
import { ankleOf, buildLeg, hipJoints, kneeAhead, kneeAt, kneeTurn, type Leg } from "./figure";
import { cross, distance, dot, follow, mix, size, square, sub, unit, Z, type Place, type V3 } from "./space";

/* The legs between the pelvis and the boots (docs/SKIEUR.md). The pelvis comes
 * from the forces (posture.ts); where that would take a joint out of its range
 * or a leg through the other or a ski, it makes the smallest move that does
 * not. */

/** Ranges of the healthy adult (degrees), docs/JALON4_BIOMECANIQUE.md: knee
 * 0-135, hip extension 20, abduction 40, adduction 20 (AAOS), hip rotation 42
 * (Sports Health, 2020). Hip flexion is measured on the pelvis itself, which
 * now tilts with the trunk: 130 is the mean of men of 20 to 44 in the CDC study
 * (Soucie et al., 2011); 121 +/- 6 (Boone and Azen, 1979) and 120 +/- 8 (Roaas
 * and Andersson, 1982) were measured on others. docs/SKIEUR.md. */
export const LEG_RANGES = { kneeFlexion: [0, 135], hipFlexion: [-20, 130], hipAbduction: [-20, 40], hipRotation: [-42, 42] } as const;
/** Most the pelvis tilts over the thighs (rad), a little inside the range. */
export const HIP_FLEX = 128 * RAD;
const DEG = 180 / Math.PI;
const clip = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
/** Hip angles of a leg (degrees), in a pelvis whose lateral axis joins both
 * hips and which faces the heading: flexion of the thigh from the vertical.
 * The turn of a thigh is told from its knee, `swivel`: it says nothing, and
 * is left out of the rotation, once the leg is nearly straight. */
export function hipAngles(hips: readonly [V3, V3], i: number, knee: V3, ankle: V3) {
  const lateral = unit(sub(hips[1], hips[0])), forward = unit(square(Z, lateral)), up = cross(forward, lateral);
  const thigh = sub(knee, hips[i]), calf = sub(ankle, knee), axis = unit(thigh), s = i === 0 ? -1 : 1;
  const flexion = Math.acos(clip(dot(axis, unit(calf)), -1, 1)) * DEG;
  const from = unit(square(lateral, axis)), plane = unit(cross(thigh, calf)), swivel = s * Math.atan2(dot(cross(from, plane), axis), dot(from, plane)) * DEG;
  return { knee: flexion, flexion: Math.atan2(dot(thigh, forward), -dot(thigh, up)) * DEG, abduction: Math.asin(clip(s * dot(axis, lateral), -1, 1)) * DEG, swivel, rotation: flexion > STRAIGHT_KNEE ? swivel : 0 };
}
/** Flexion (degrees) under which the knee does not tell the turn of a thigh. */
const STRAIGHT_KNEE = 20;
/** A gap (m) as a margin in degrees: 3 mm are worth 1, 10 mm 4, 30 mm 14. */
const gap = (g: number) => .7 + 100 * g + 400 * Math.max(0, g - .005);
const within = (v: number, [lo, hi]: readonly [number, number]) => Math.min(v - lo, hi - v);
/** The upper third of the thighs touches in anyone: it is left out. */
const apart = (i: number, hip: V3, knee: V3): Capsule => ({ name: "thigh" + "RL"[i], a: mix(hip, knee, .33), b: knee, ra: RADII.thigh[0] + .33 * (RADII.thigh[1] - RADII.thigh[0]), rb: RADII.thigh[1] });
/** Room (m) between the two legs. */
export function betweenLegs(r: { hip: V3; knee: V3; ankle: V3 }, l: { hip: V3; knee: V3; ankle: V3 }) {
  const tr = apart(0, r.hip, r.knee), tl = apart(1, l.hip, l.knee), sr = shankOf(0, r), sl = shankOf(1, l);
  return Math.min(room(tr, tl), room(sr, sl), room(tr, sl), room(sr, tl));
}
/** Room (m) between a leg and the ski of the other. */
export function legToSki(other: Place, l: { hip: V3; knee: V3; ankle: V3 }, e: RaceEquipment) {
  return Math.min(skiRoom(other, l.knee, mix(l.knee, l.ankle, BOOT_TOP), RADII.shank[0], RADII.shank[1], e), skiRoom(other, l.hip, l.knee, RADII.thigh[0], RADII.thigh[1], e));
}

/** Largest move of the pelvis for that: cm across, up and ahead, degrees. */
const MOST = [16, 30, 18, 12] as const;
/** Rate at which that move fades once it is no longer needed, 1/s. */
const FADE = 7;
/** Natural frequency (rad/s) at which a knee swings into the plane of its boot. */
const KNEE_RATE = 40;
/** How far a shin leans aside in its cuff (rad), at most, while that plane turns
 * away from its knee: a leg that folds under a landing is held by the boot. */
const STRAY = 5 * RAD;
/** Margins (degrees): the one no knee goes under, the one it keeps at its
 * natural bend and what it adds to that in the plane of its boot; and for how
 * long ahead (s) it reckons with one that shrinks, at the most (degrees),
 * which it slowly forgets (1/s). */
const ENOUGH = .8, EASY = 2, SOFT = 3, AHEAD = .07, SOONEST = 40, CALM = 12;
export interface Settled { hips: V3; roll: number; turn: number; mounts: [Place, Place]; legs: [Leg, Leg] }
/** The last move, the turn of each knee from its natural bend (rad), the plane
 * of its boot where it was free to go there, and how fast that turn changed,
 * the room left to each leg and between them, and how fast it shrinks. */
export interface LegState { move: number[]; turns?: readonly number[]; planes?: readonly (number | undefined)[]; pace: number[]; rooms?: number[]; near: number[] }
export const legState = (): LegState => ({ move: [0, 0, 0, 0, 0, 0], pace: [0, 0], near: [0, 0, 0] });

/** Hips at `hips` (middle of both joints), leaning by `lean` and turned by `turn`, over skis
 * that are `lifted` over the snow (m): the legs that reach both boots. A foot
 * in the air also gives way: its ski hangs lower if the other leg needs it. So
 * does the turn of the hips: past what the legs allow, his back twists. */
export function settleLegs(st: LegState, hips: V3, lean: number, skis: readonly [Place, Place], lifted: readonly [number, number], ground: Ground, e: RaceEquipment, dt: number, turn = 0): Settled {
  const planes = skis.map(m => m.turn[0]), aheads = skis.map(kneeAhead), idle = lifted[0] > lifted[1] ? 0 : 1, drop = 100 * Math.max(0, lifted[idle]);
  const back = -turn / RAD, bounds: [number, number][] = [...MOST.map((m): [number, number] => [-m, m]), [0, drop], [Math.min(0, back), Math.max(0, back)]];
  const place = (q: readonly number[]) => {
    const h: V3 = [hips[0] + q[0] * .01, hips[1] + q[1] * .01, hips[2] + q[2] * .01], l = lean - q[3] * RAD, yaw = turn + q[5] * RAD;
    const mounts = skis.map((m, i): Place => (i === idle && q[4] ? { ...m, at: [m.at[0], m.at[1] - q[4] * .01, m.at[2]] } : m)) as [Place, Place];
    return { hips: h, lean: l, yaw, joints: hipJoints(h, l, yaw), mounts, feet: mounts.map(ankleOf) };
  };
  type Stand = ReturnType<typeof place>;
  const legAt = ({ joints, feet, mounts }: Stand, i: number, swing: number) => {
    const k = kneeAt(joints[i], feet[i], aheads[i], swing), h = hipAngles(joints, i, k.knee, k.ankle), l = { hip: joints[i], ...k };
    return { ...l, own: Math.min(within(h.flexion, [-20, 120]), within(h.abduction, LEG_RANGES.hipAbduction), within(h.swivel, LEG_RANGES.hipRotation) + 5 * Math.max(0, STRAIGHT_KNEE - h.knee), gap(legToSki(mounts[1 - i], l, e)), gap(overSnow(thighOf(i, l), ground, [0, .5, 1]))) };
  };
  type Try = ReturnType<typeof legAt>;
  const inPlane = ({ joints, feet }: Stand, i: number) => kneeTurn(joints[i], feet[i], aheads[i], planes[i]);
  const both = (r: Try, l: Try) => Math.min(r.own, l.own, gap(betweenLegs(r, l)));
  const corners = [[1, 1], [0, 0], [1, 0], [0, 1]] as const;
  const search = (q: readonly number[]) => {
    const stand = place(q), ends = [0, 1].map(i => [0, inPlane(stand, i)].map(turn => legAt(stand, i, turn)));
    const values = corners.map(([r, l]) => both(ends[0][r], ends[1][l]));
    return { values, best: Math.max(...values) };
  };
  // The move of the previous frame fades out unless it is still needed, so
  // the pelvis neither jumps into a correction nor out of one.
  const fade = Math.exp(-dt * FADE);
  let q = st.move.map((x, i) => (Math.abs(x * fade) < .02 ? 0 : clip(x * fade, ...bounds[i]))), found = search(q);
  if (found.best < 1.2) {
    let best = q;
    for (const start of [q, [0, 0, 0, 0, 0, 0], [0, 10, 0, 0, 0, 0], [-6, 16, 0, -6, 0, 0], [6, 16, 0, 6, 0, 0], [-6, 16, 0, 0, 0, 0], [6, 16, 0, 0, 0, 0]]) {
      let p = start, m = search(p).best;
      for (let k = 0; k < 28; k++) {
        if (m > found.best) { best = p; found = { ...found, best: m }; }
        if (m >= 1.2) break;
        const slope = p.map((_, i) => ((i === 4 && !drop) || (i === 5 && !back) ? 0 : (search(p.map((x, j) => (i === j ? x + .25 : x))).best - m) / .25)), steep = slope.reduce((s, x) => s + x * x, 0);
        if (steep < 1e-6) break;
        const step = Math.min((1.3 - m) / steep, 3 / Math.sqrt(steep));
        p = p.map((x, i) => clip(x + slope[i] * step, ...bounds[i])); m = search(p).best;
      }
      if (found.best >= ENOUGH) break;
    }
    q = best; found = search(q);
  }
  st.move = q;
  // Knees as close to the plane of their boot as the margins allow: both
  // together from the bend with the most room, then each one alone. The
  // further in, the more room each leg and the gap between them must keep,
  // and more of it where it shrinks fast.
  const at = place(q), full = [inPlane(at, 0), inPlane(at, 1)], rooms = (turns: readonly number[]) => { const r = legAt(at, 0, turns[0]), l = legAt(at, 1, turns[1]); return [r.own, l.own, gap(betweenLegs(r, l))]; };
  const turnsOf = (s: readonly number[]) => s.map((x, k) => x * full[k]);
  const from = corners[found.values[1] >= Math.min(EASY, found.best) ? 1 : found.values.indexOf(found.best)], most = rooms(turnsOf(from));
  if (st.turns && st.rooms && dt < 1) { const before = st.rooms, now = rooms(st.turns); st.near = now.map((r, k) => Math.max((before[k] - r) / dt, st.near[k] * Math.exp(-dt * CALM), 0)); }
  const fits = (s: readonly number[]) => rooms(turnsOf(s)).every((r, k) => r >= Math.min(most[k], EASY + SOFT * (k < 2 ? s[k] : .5 * (s[0] + s[1])) + Math.min(SOONEST, AHEAD * st.near[k])));
  let shares: readonly number[] = [1, 1];
  if (!fits(shares)) {
    const reach = (to: readonly number[], start: readonly number[]) => {
      let lo = 0, hi = 1;
      const part = (t: number) => start.map((x, k) => x + (to[k] - x) * t);
      for (let k = 0; k < 7; k++) { const mid = .5 * (lo + hi); if (fits(part(mid))) lo = mid; else hi = mid; }
      return part(lo);
    };
    shares = reach([1, 1], from); shares = reach([1, shares[1]], shares); shares = reach([shares[0], 1], shares);
  }
  const goal = turnsOf(shares); let turns: readonly number[] = goal;
  if (st.turns && dt < 1) {
    // They swing there no faster than legs do, unless something would touch:
    // then each leg as far as it needs, then both.
    const was = st.turns, next = [...was], end = rooms(goal); follow(next, st.pace, goal, KNEE_RATE, dt);
    for (const k of [0, 1]) if (shares[k] === 1 && st.planes?.[k] !== undefined) {
      const { knee, ankle } = legAt(at, k, goal[k]), arm = size(square(sub(knee, ankle), unit(sub(at.joints[k], ankle))));
      const most = Math.max(STRAY * distance(knee, ankle) / arm, Math.abs(was[k] - st.planes[k])), late = next[k] - goal[k];
      if (Math.abs(late) > most) { next[k] = goal[k] + Math.sign(late) * most; st.pace[k] = (next[k] - was[k]) / dt; }
    }
    turns = next;
    for (const moved of [[0], [1], [0, 1]]) {
      const start = turns, part = (t: number) => start.map((x, k) => (moved.includes(k) ? x + (goal[k] - x) * t : x));
      const clear = (v: readonly number[]) => rooms(v).every((r, k) => (moved.length < 2 && k !== moved[0]) || r >= Math.min(ENOUGH, end[k]));
      if (clear(turns)) continue;
      let lo = 0, hi = 1; for (let n = 0; n < 6; n++) { const mid = .5 * (lo + hi); if (clear(part(mid))) hi = mid; else lo = mid; }
      turns = part(hi); for (const k of moved) st.pace[k] = (turns[k] - was[k]) / dt;
    }
  }
  st.turns = turns; st.planes = full.map((plane, k) => (shares[k] === 1 ? plane : undefined)); st.rooms = rooms(turns);
  const legs = [0, 1].map(i => buildLeg(i, at.joints[i], kneeAt(at.joints[i], at.feet[i], aheads[i], turns[i]))) as [Leg, Leg];
  return { hips: at.hips, roll: at.lean, turn: at.yaw, mounts: at.mounts, legs };
}
