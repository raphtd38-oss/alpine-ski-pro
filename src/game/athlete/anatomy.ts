import { clamp } from "../types";
import type { Pose } from "./posture";

/** Reduced coordinates use radians, seconds, kg m² and N m. Gains are tuning
 * values for this equipped athlete. X is pitch, Y vertical, Z longitudinal. */
export interface JointMechanics {
  axis: "transverse" | "longitudinal" | "spinal" | "forearm";
  min: number;
  max: number;
  inertia: number;
  stiffness: number;
  damping: number;
  maxTorque: number;
}
export const RAD = Math.PI / 180;
function joint(axis: JointMechanics["axis"], min: number, max: number, inertia: number,
  stiffness: number, damping: number, maxTorque: number): JointMechanics {
  return {axis, min: min * RAD, max: max * RAD, inertia, stiffness, damping, maxTorque};
}
export const JOINT = {
  bank: joint("longitudinal", -66, 66, 5.7, 500, 94, 195),
  trunk: joint("transverse", -12, 72, 4.1, 295, 64, 170),
  counter: joint("longitudinal", -32, 32, 2.8, 205, 48, 105),
  shoulder: joint("transverse", -30, 115, .31, 20, 4.6, 48),
  elbow: joint("transverse", 4, 145, .09, 9.8, 1.8, 34),
  forearm: joint("forearm", -78, 78, .019, 1.4, .29, 7),
  edge: joint("longitudinal", -75, 75, .68, 96, 13, 69),
  // 330 N.m, 4.1 per kg: what 3.2 body weights, the most measured on giant slalom
  // racers (Gilgien et al. 2018), ask of an outside knee bent at 45 deg.
  knee: joint("transverse", 5, 135, .37, 105, 10, 330),
  pole: joint("transverse", 18, 88, .065, 4.2, .75, 4.8),
  cuff: joint("transverse", -5, 12, .04, 135, 3.2, 32),
} as const;
export interface Motor { angle: number; speed: number; torque: number }
export const motor = (angle = 0): Motor => ({angle, speed: 0, torque: 0});
/** Antagonist groups represented by a net, activation-limited moment.
 * Short-range damping is passive and remains effective during activation lag. */
/** `anticipation` (N·m·s) is active braking in the command: the muscles
 * start decelerating the joint before it reaches its target, so a fast
 * movement stops there instead of overshooting into the joint stop. */
/** `about`: where the joint's range has its middle (rad), for a joint that goes
 * with something that moves: the edges, set against the snow. */
export function drive(m: Motor, p: JointMechanics, intention: number, external: number, dt: number, anticipation = 0, about = 0) {
  const least = about + p.min, most = about + p.max;
  const command = clamp(p.stiffness * (clamp(intention,least,most) - m.angle) - anticipation * m.speed, -p.maxTorque, p.maxTorque);
  const tau = Math.abs(command) > Math.abs(m.torque) ? .035 : .055;
  m.torque += (command - m.torque) * (1 - Math.exp(-dt / tau));
  m.speed = (m.speed + (m.torque + external) * dt / p.inertia) / (1 + p.damping * dt / p.inertia);
  m.angle += m.speed * dt;
  if (m.angle < least || m.angle > most) {
    m.angle = clamp(m.angle, least, most);
    m.speed = 0;
  }
}
export const GRAVITY = 9.81;
export const ATHLETE_MASS = 80;
export const STANCE_HALF = .192;
/** Dressed segment lengths are updated from the authored rest landmarks. */
export const THIGH = .447295;
export const SHANK = .455230;
/** Reduced arm: shoulder above the hips along the trunk, upper arm, forearm
 * to the grip (m). */
export const TRUNK_REACH = .47, UPPER_ARM = .265, FOREARM = .273;
export function kneeFromLength(length: number) {
  return Math.acos(clamp((length * length - THIGH * THIGH - SHANK * SHANK) / (2 * THIGH * SHANK), -1, 1));
}
export function kneeMomentArm(angle: number, length: number) {
  return Math.max(.035, THIGH * SHANK * Math.sin(angle) / Math.max(.15,length));
}
export interface LimbSample {
  heave: number; pitch: number; roll?:number; bend: number; twist: number; cuff: number;
  shoulder: number; elbow: number; pronation: number; pole: number;
  /** Tip, in the world, of a pole held in place: planted, or about to be. */
  tip?: [number, number, number];
  /** How far a ski off the snow is swung ahead of its place (m), by the racer
   * who warms up (render/start-warm-up.ts): not in the pictures of a race. */
  ahead?: number;
}
export interface AthleteSample {
  fallShift?:number; axial?:number; hip: number; bank: number; trunk: number; counter: number;
  legs: [LimbSample, LimbSample];
  /** Set while the racer pushes on his poles (start-push.ts). */
  poling?: boolean;
  /** Posture solved from the forces (posture.ts), drawn instead of the
   * mechanical pelvis while the athlete is on his skis. */
  pose?: Pose;
  /** Where he looks, when it is not down his line: turn toward +x and down
   * from the horizon (rad). Not in the pictures of a race. */
  gaze?: readonly [turn: number, down: number];
}
export function interpolateAthlete(a: AthleteSample | undefined, b: AthleteSample | undefined, t: number) {
  if (!a || !b) return a ?? b;
  const mix = (x:number,y:number) => x + (y-x)*t;
  function limb(x:LimbSample,y:LimbSample):LimbSample {
    const tip=x.tip&&y.tip?x.tip.map((v,i)=>mix(v,y.tip![i])) as LimbSample["tip"]:(t<.5?x:y).tip;
    return {heave:mix(x.heave,y.heave), roll:x.roll===undefined||y.roll===undefined?x.roll??y.roll:mix(x.roll,y.roll),pitch:mix(x.pitch,y.pitch), bend:mix(x.bend,y.bend),
      twist:mix(x.twist,y.twist), cuff:mix(x.cuff,y.cuff), shoulder:mix(x.shoulder,y.shoulder),
      elbow:mix(x.elbow,y.elbow), pronation:mix(x.pronation,y.pronation), pole:mix(x.pole,y.pole),
      ...(tip&&{tip})};
  }
  // Every channel of the solved posture, whichever ones it has: a channel left
  // out here would only be missing on screen, never in the tests of a step.
  const [p,q] = [a.pose,b.pose];
  const pose = p && q ? Object.fromEntries((Object.keys(q) as (keyof Pose)[])
    .filter(key=>q[key]!==undefined).map(key=>[key,mix(p[key]??q[key]!,q[key]!)])) as unknown as Pose : t < .5 ? p : q;
  return {pose,...((t<.5?a:b).poling&&{poling:true}),axial:mix(a.axial??0,b.axial??0),fallShift:a.fallShift===undefined&&b.fallShift===undefined?undefined:mix(a.fallShift??.50*Math.sin(a.bank),b.fallShift??.50*Math.sin(b.bank)), hip:mix(a.hip,b.hip), bank:mix(a.bank,b.bank), trunk:mix(a.trunk,b.trunk),
    counter:mix(a.counter,b.counter), legs:[limb(a.legs[0],b.legs[0]),limb(a.legs[1],b.legs[1])] } satisfies AthleteSample;
}
