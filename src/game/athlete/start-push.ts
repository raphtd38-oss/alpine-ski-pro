import { terrainHeight } from "../course";
import { START_TIP_AHEAD } from "../start-gate";
import { clamp, type Course, type SkierState } from "../types";
import type { PhysicsDiscipline } from "../discipline-physics";
import { FOREARM, JOINT, RAD, STANCE_HALF, TRUNK_REACH, UPPER_ARM, drive } from "./anatomy";
import type { Mechanics, Runner } from "./dynamics";

/* The start on the poles (docs/DEPART.md): how the racer waits in the gate,
 * then double-poles down the ramp. The tips are stuck in the snow and the
 * hands stay on the grips: trunk, arms and shafts form a closed chain. The
 * racer pushes along the shafts until his hands have passed his hips, lets
 * them swing back, brings them forward again and strikes for the next push. */

type Track = Course<PhysicsDiscipline>;
/** Grip to tip (m). */
const POLE_LENGTH = 1.138;
/** Force along each shaft for a racer at rest (N): simultaneous poling gives
 * 200 to 400 N per pole in cross-country skiing (docs/SLALOM_NERVOSITE.md).
 * Like any muscle force it falls as the movement gets faster, to nothing at
 * PUSH_FADE (m/s). It rises over PUSH_RISE (s). */
const POLE_PUSH = 300, PUSH_FADE = 12, PUSH_RISE = .05;
/** Speed (m/s) up to which he still pushes: at the start, and with the tuck
 * key alone. */
const PUSH_SPEED = { start: 8, tuck: 5.5 } as const;
/** Lateral place of the tips (m from the middle of the body): outside the
 * skis. */
const TIP_HALF = .36;
/** How deep a planted tip is drawn in the snow (m, up to its basket). */
const TIP_DEPTH = .04;
/** Arm angle to the vertical (rad) at which the hand lets go of the push,
 * behind the hip, and time (s) both swing on before coming forward. */
const ARM_BACK = -.80, SWING_ON = .11;
/** Least room (m) between a planted tip and the middle of the ski beside it. */
const OFF_SKI = .07;
/** Bent over his poles, the racer has the arm along the trunk at 62° behind
 * the vertical: further back than when he skis upright. */
const SHOULDER = { ...JOINT.shoulder, min: -62 * RAD };
/** Off the snow the shafts may trail level behind the hands, down a slope. */
const POLE = { ...JOINT.pole, max: 100 * RAD };

/** The arms at the start: ready to strike, pushing on planted poles, or back
 * and coming forward again, and since when (s). */
export interface PoleArms { phase: "ready" | "push" | "back"; since: number }

/** Whether the racer uses his poles: slow, at the start or with the tuck key.
 * A push he has begun is finished. */
export function polesPushing(m: Mechanics, speed: number, push: boolean, tuck: boolean) {
  return push && speed < PUSH_SPEED.start || tuck && speed < PUSH_SPEED.tuck || m.arms?.phase === "push" && speed < PUSH_FADE;
}
/** Trunk flexion (rad) and knee flexion added (rad) of each part of the push:
 * the body drops on the poles, stays low while the hands swing past the hips
 * and rises to strike again. */
export function pushPosture(m: Mechanics): readonly [trunk: number, knees: number] {
  const arms = m.arms;
  return arms?.phase === "push" ? [1.08, .12] : !arms || arms.phase === "ready" ? [.95, 0] : arms.since < SWING_ON ? [1.05, 0] : [.62, -.24];
}

/** Shoulder of the reduced body, ahead of the boots and above the datum (m). */
const shoulderAt = (m: Mechanics) => [-.11 + TRUNK_REACH * Math.sin(m.trunk.angle), m.pelvisY + TRUNK_REACH * Math.cos(m.trunk.angle) - .043] as const;
/** Angles (rad) of the arm and of the shaft when the hand holds a pole whose
 * tip is `ahead` of the boots at height `y`, for this elbow flexion.
 * Undefined where the arm cannot reach the grip any more. */
export function armOnPole(m: Mechanics, elbow: number, ahead: number, y: number) {
  const [sz, sy] = shoulderAt(m), dz = ahead - sz, dy = y - sy, D = Math.hypot(dz, dy);
  const reach = Math.sqrt(UPPER_ARM ** 2 + FOREARM ** 2 + 2 * UPPER_ARM * FOREARM * Math.cos(elbow));
  if (D > POLE_LENGTH + reach || D < POLE_LENGTH - reach) return;
  const along = (reach * reach - POLE_LENGTH ** 2 + D * D) / (2 * D), off = Math.sqrt(Math.max(0, reach * reach - along * along));
  // Of the two places of the hand, the one ahead of the line to the tip.
  const gz = (along * dz - off * dy) / D, gy = (along * dy + off * dz) / D;
  return { shoulder: Math.atan2(gz, -gy) - Math.asin(clamp(FOREARM * Math.sin(elbow) / reach, -1, 1)), pole: Math.atan2(sz + gz - ahead, sy + gy - y) };
}

/** Moves an arm whose pole is off the snow, to these angles to the vertical. */
function swingArm(m: Mechanics, ski: Runner, shoulder: number, elbow: number, pole: number, h: number) {
  ski.anchor = ski.tip = undefined; ski.poleForce = 0;
  drive(ski.shoulder, SHOULDER, shoulder, clamp(-m.speedChange * .032, -1, 1), h);
  drive(ski.elbow, JOINT.elbow, elbow, 0, h);
  drive(ski.pole, POLE, pole, 0, h);
}
/** Both arms for one sub-step of a push. Returns the forces of the poles on
 * the body: along the heading, up, and the moment of the latter about the
 * boots (N, N·m). */
export function pushArms(m: Mechanics, s: SkierState, c: Track, strength: number, speed: number, h: number) {
  const hx = Math.sin(s.heading), hz = Math.cos(s.heading), arms = m.arms ??= { phase: "ready", since: 0 };
  const out = { forward: 0, up: 0, moment: 0 };
  arms.since += h;
  const turn = (phase: PoleArms["phase"]) => { arms.phase = phase; arms.since = 0; };
  const held = m.skis.map((ski, i) => {
    if (!ski.anchor) return;
    const ahead = (ski.anchor.x - s.x) * hx + (ski.anchor.z - s.z) * hz, arm = armOnPole(m, ski.elbow.angle, ahead, ski.anchor.y);
    // A ski that turns brings its tail to the pole: he lifts it out of the way.
    const side = i === 0 ? -1 : 1, yaw = i === 0 ? s.skiYawLeft : s.skiYawRight;
    const beside = side * ((ski.anchor.x - s.x) * Math.cos(yaw) - (ski.anchor.z - s.z) * Math.sin(yaw)) - STANCE_HALF * Math.cos(yaw - s.heading);
    if (arm && arm.shoulder >= ARM_BACK && beside > OFF_SKI) return { ahead, arm };
    ski.anchor = undefined; // his arm is back, or his ski comes: this hand lets go
  });
  if (arms.phase === "push" && !held.some(Boolean)) turn("back");
  // Behind him the shafts follow the slope he comes down.
  const swingBack = (ski: Runner) => swingArm(m, ski, -1.15, .12, 1.2 - ski.pitch, h);
  if (arms.phase === "back") {
    for (const ski of m.skis) if (arms.since < SWING_ON) swingBack(ski); else swingArm(m, ski, 1.15, .95, ski.shoulder.angle < .3 ? .95 - ski.pitch : .33, h);
    if (arms.since >= SWING_ON && m.skis.every(ski => ski.shoulder.angle > .85)) turn("ready");
    return out;
  }
  const [sz, sy] = shoulderAt(m);
  /** Where a pole off the snow points: its tip `over` the snow at x, y, z. */
  const tips = m.skis.map((ski, i) => {
    const a = ski.shoulder.angle, f = a + ski.elbow.angle, side = i === 0 ? -1 : 1;
    const ahead = sz + UPPER_ARM * Math.sin(a) + FOREARM * Math.sin(f) - POLE_LENGTH * Math.sin(ski.pole.angle);
    const x = s.x + side * TIP_HALF * hz + ahead * hx, z = s.z - side * TIP_HALF * hx + ahead * hz, y = terrainHeight(x, z, c);
    return { x, y, z, over: sy - UPPER_ARM * Math.cos(a) - FOREARM * Math.cos(f) - POLE_LENGTH * Math.cos(ski.pole.angle) - y };
  });
  for (const [i, ski] of m.skis.entries()) {
    const hand = held[i];
    if (!hand && arms.phase === "push" && ski.shoulder.angle < .3) { swingBack(ski); continue; }
    if (!hand) {
      // He strikes with both, the arm straighter on the lower side of a slope;
      // each tip holds where it meets the snow.
      const { over, ...place } = tips[i], { x, y, z } = place;
      if (over <= 0) {
        ski.anchor = place; ski.tip = [x, y - TIP_DEPTH, z];
        if (arms.phase === "ready") turn("push");
      } else {
        swingArm(m, ski, .45, .60 + clamp((y - tips[1 - i].y) * 2.1, -.45, .45), .33, h);
        ski.tip = [x, y + over, z];
      }
      continue;
    }
    const { shoulder, pole } = hand.arm;
    ski.shoulder = { angle: Math.min(shoulder, SHOULDER.max), speed: clamp((shoulder - ski.shoulder.angle) / h, -14, 14), torque: 0 };
    ski.pole = { angle: pole, speed: 0, torque: 0 };
    drive(ski.elbow, JOINT.elbow, shoulder > .35 ? .85 : .12, 0, h);
    // Nothing drives him until the hands are ahead of the tips, and the
    // push dies out as the arms get to the end of their travel.
    const effort = POLE_PUSH * strength * Math.max(0, 1 - speed / PUSH_FADE) * clamp((pole - .04) / .10, 0, 1) * clamp((shoulder - ARM_BACK) / .3, 0, 1);
    ski.poleForce = (ski.poleForce + effort * h / PUSH_RISE) / (1 + h / PUSH_RISE);
    const up = ski.poleForce * Math.cos(pole);
    out.forward += ski.poleForce * Math.sin(pole); out.up += up; out.moment += up * hand.ahead;
  }
  return out;
}
/** The arms of a racer who skis: the poles leave the snow. */
export function releasePoles(m: Mechanics) {
  if (!m.arms) return;
  m.arms = undefined;
  for (const ski of m.skis) { ski.anchor = ski.tip = undefined; ski.poleForce = 0; }
}
/** Joint of the shoulder when he skis: an arm still behind him after a push
 * comes forward without a jerk. */
export const skiingShoulder = (angle: number) => angle < JOINT.shoulder.min ? SHOULDER : JOINT.shoulder;

/** The racer in the gate, skis flat on the deck, leaning on both poles
 * planted beyond the wand: seconds before the signal, trunk, knee and elbow
 * flexion (rad), load on each pole (N). He waits half upright, gets set, sinks
 * back on straight arms, then drives over his poles so that the first push is
 * ready at the signal. */
const GATE = [[8, .60, .50, 1.00, 60], [3.2, .92, .78, .72, 90], [1.1, .92, .78, .72, 90], [.45, .80, 1.20, .20, 40], [0, 1.08, .62, .80, 280]] as const;
/** Trunk, knees, elbows and load `toGo` seconds before the signal. */
export function gateStance(toGo: number) {
  const next = GATE.findIndex(k => k[0] <= toGo), b = GATE[next < 0 ? GATE.length - 1 : next], a = GATE[Math.max(0, next - 1)];
  const u = a === b ? 1 : clamp((a[0] - toGo) / (a[0] - b[0]), 0, 1), ease = u * u * (3 - 2 * u);
  const [trunk, knee, elbow, load] = [1, 2, 3, 4].map(i => a[i] + (b[i] - a[i]) * ease);
  // Breathing: 15 breaths a minute, held for the last three seconds.
  return { trunk: trunk + .014 * Math.sin(toGo * Math.PI / 2) * clamp((toGo - 3) / 2, 0, 1), knee, elbow, load };
}
/** Hands on the poles planted in the gate. */
export function plantInGate(m: Mechanics, s: SkierState, c: Track, elbow: number, load: number) {
  const hx = Math.sin(s.heading), hz = Math.cos(s.heading);
  m.arms = { phase: "push", since: 0 };
  for (const [i, ski] of m.skis.entries()) {
    const out = (i === 0 ? -1 : 1) * TIP_HALF, x = s.x + out * hz + START_TIP_AHEAD * hx, z = s.z - out * hx + START_TIP_AHEAD * hz;
    const y = terrainHeight(x, z, c);
    ski.anchor = { x, y, z }; ski.tip = [x, y - TIP_DEPTH, z];
    ski.elbow.angle = elbow; ski.poleForce = load;
    const arm = armOnPole(m, elbow, START_TIP_AHEAD, y);
    if (arm) { ski.shoulder.angle = arm.shoulder; ski.pole.angle = arm.pole; }
  }
}
