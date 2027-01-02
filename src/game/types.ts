import type { AthleteSample } from "./athlete/anatomy";
import type { Mechanics } from "./athlete/dynamics";
import type { PushedNet } from "./soft-net";
import type { MeasuredSite } from "./veneto-terrain";
export type Discipline = "SG" | "SL" | "GS" | "DH";
export type Quality = "low" | "medium" | "high" | "ultra";
export type Weather = "clear" | "overcast" | "snow";
export type CrashCause = "banner" | "pole" | "edge" | "landing" | "boundary";
export interface Gate {
  /** Optional future single-pole course; existing SG gates default to speed. */
  gateKind?: "speed" | "slalom";
  id: number;
  x: number;
  z: number;
  width: number;
  heading?: number; // radians, downhill normal in world X/Z
  turning?: boolean;
  estimated?: boolean;
  /** Local-X side of the turning pole (see gate-geometry.ts). Absent: by id
   * parity, as in the older gate sets. */
  turnSide?: -1 | 1;
  /** Distance (m) that the racing line keeps from the turning pole here. Absent:
   * the one of the discipline (race-spline.ts). */
  room?: number;
  /** Vertical (closed) gate: the pole-to-pole line runs down the fall line
   * and the racer crosses it sideways (ICR 803.3). */
  vertical?: boolean;
  /** Gate combination this gate belongs to (ICR 801.2.3, 803.2, 1003.1.1). */
  combination?: { kind: "hairpin" | "vertical" | "delay"; index: number; size: number; position: number };
  /** Single Pole Slalom (ICR 804): only the turning pole stands. `width` is
   * then the distance to where the outside pole would be: it keeps the gate
   * centre and the race line, but nothing is drawn, hit or judged there.
   * The racer must pass the turning pole on its outside (ICR 804.3). */
  singlePole?: boolean;
}
export interface Course<D extends string = Discipline> {
  id: D;
  /** Run number of a two-run race (SL, GS). */
  slalomRun?: 1 | 2;
  /** Measured terrain of this course. While that site is loaded, the course
   * is drawn and simulated on it (see configureMeasuredCourse). */
  site?: MeasuredSite;
  name: string;
  subtitle: string;
  length: number;
  grade: number;
  width: number;
  /** Measured piste envelope: net distance from the centre line on each side,
   * sampled every `step` metres of station from `start`. Absent: width/2. */
  corridor?: CourseCorridor;
  gates: Gate[];
}
export interface CourseCorridor {
  start: number;
  step: number;
  left: number[];
  right: number[];
}
export interface Equipment<D extends string = Discipline> {
  id: D;
  name: string;
  length: number;
  radius: number;
  stiffness: number;
  grip: number;
  response: number;
  stability: number;
}
export interface Controls {
  /** Push at the start while a pole tip can transmit compression. */
  push?: boolean;
  steer: number;
  tuck: boolean;
  brake: boolean;
  jump: boolean;
  /** How hard (0 to 1) the racer checks his speed in the turn, by turning his
   * skis further than he travels. */
  check?: number;
  /** How far across his way (rad) he sets his skis when he brakes in a turn. */
  across?: number;
  /** How far (0 to 1) he stands up out of his racing stance. */
  stand?: number;
  /** Side acceleration (m/s²) the racer expects of his skis over the coming
   * moments: now, then every AHEAD_STEP_S. Without it he expects the present
   * arc to last. */
  ahead?: readonly number[];
}
/** Authoritative contact telemetry. Left/right refer to the skier's transverse
 * simulation axes (-X/+X at heading zero), not the imported GLB bone names. */
export interface SkiContactTelemetry {
  /** Velocity (m/s) of the racer's centre of mass over his skis, along X and Z:
   * `vx, vz` are those of the skis, which go from side to side under him. */
  overVx?: number;
  overVz?: number;
  athlete?: AthleteSample;
  edgeLeft: number;
  edgeRight: number;
  skiYawLeft: number;
  skiYawRight: number;
  normalForceLeft: number;
  normalForceRight: number;
  yawRate: number;
  suspension: number;
  suspensionVelocity: number;
  normalAcceleration: number;
  turnRadius: number;
}
export interface SkierState extends SkiContactTelemetry {
  mechanics?: Mechanics;
  x: number;
  z: number;
  vx: number;
  vz: number;
  heading: number;
  edge: number;
  load: number;
  flex: number;
  slip: number;
  /** Normalized micro-vibration of ski edges on hardpack and ice. */
  chatter: number;
  /** Recent breakaway-gate collision, eased down at the physics tick. */
  poleImpact: number;
  poleImpactSide: number;
  /** Persistent loss of edge grip (0 gripping, 1 skidding). */
  skid: number;
  /** What the edges hold on the snow of the day, as a share of what they hold on
   * race snow (`snowHold`): the racer knows it, and plans his run with it. */
  snowHold?: number;
  /** Normal force relative to level ground (crests/compressions). */
  pressure: number;
  /** Signed lateral snow contact acceleration in m/s² (120Hz signal). */
  lateralAcceleration: number;
  balance: number;
  height: number;
  verticalSpeed: number;
  /** Takeoff separation for realistic roller-triggered flight. */
  lastTakeoffZ: number;
  /** Damped landing compression after touchdown. */
  landingShock: number;
  fallen: number;
  /** Fixed-step seconds since a major crash; -1 inactive. */
  crashCause?: CrashCause;
  /** Travel direction at impact, kept stable even when the torso tumbles. */
  crashTravelHeading?: number;
  crashSecondaryImpacts?: number;
  crashSecondaryShock?: number;
  /** Internal contact debounce in seconds (not persisted). */
  crashSecondaryCooldown?: number;
  /** The nets that he pushes, as they hang now. */
  nets?: PushedNet[];
  gateCrashElapsed: number;
  gateCrashSide: number;
  gateCrashSeverity: number;
  jumpHeld: boolean;
  distance: number;
}
export interface Frame extends Partial<SkiContactTelemetry> {
  /** Optional render/replay kinematics; ignored by fixed-step physics. */
  vx?: number;
  vz?: number;
  speed?: number;
  skiHeading?: number;
  flex?: number;
  /** Optional for backwards-compatible saved replays. */
  load?: number;
  slip?: number;
  /** Optional so archived replays continue to load without force telemetry. */
  lateralAcceleration?: number;
  chatter?: number;
  poleImpact?: number;
  poleImpactSide?: number;
  crashCause?: CrashCause;
  crashTravelHeading?: number;
  crashSecondaryImpacts?: number;
  crashSecondaryShock?: number;
  gateCrashElapsed?: number;
  gateCrashSide?: number;
  gateCrashSeverity?: number;
  landingShock?: number;
  startPush?: number;
  /** Start launch elapsed seconds; -1 while waiting in the cabin. */
  startPhase?: number;
  /** One-wand mechanical start angle, preserved in replays. */
  startGateAngle?: number;
  finishGesture?: number; // V1.7 legacy replay field
  /** Low, forward-reaching hand crossing the timing beam, 0..1. */
  finishReach?: number;
  /** Optional live runout pose; historical race ghosts need no migration. */
  finishMood?: "leader" | "satisfied" | "disappointed" | "training";
  finishReaction?: number;
  finishLookYaw?: number;
  skid?: number;
  pressure?: number;
  t: number;
  x: number;
  z: number;
  heading: number;
  edge: number;
  height: number;
  tuck: number;
  fallen: number;
}
export type RacePhase = "ready" | "countdown" | "racing" | "finished";
export interface Result {
  time: number;
  valid: boolean;
  retirement?: CrashCause;
  passed?: number;
  missed: number;
  splits: number[];
  course: Discipline;
  equipment: Discipline;
  date: string;
}
export const clamp = (x: number, a: number, b: number) =>
  Math.max(a, Math.min(b, x));
export const smooth = (a: number, b: number, k: number, dt: number) =>
  a + (b - a) * (1 - Math.exp(-k * dt));
export const angleDiff = (a: number, b: number) =>
  Math.atan2(Math.sin(a - b), Math.cos(a - b));
/** Velocity (m/s) of the racer's centre of mass, along X and Z. */
export const massVelocity = (s: { vx?: number; vz?: number; overVx?: number; overVz?: number }): [number, number] =>
  [(s.vx ?? 0) + (s.overVx ?? 0), (s.vz ?? 0) + (s.overVz ?? 0)];
export const massSpeed = (s: Parameters<typeof massVelocity>[0]) => Math.hypot(...massVelocity(s));
