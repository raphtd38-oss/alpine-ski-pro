import { SLALOM_FOV, speedFov } from "./camera-rig";
import { terrainHeight } from "./course";
import { courseMiddleX } from "./guide";
import { clamp, type Course, type Discipline } from "./types";

/* The camera that chases the racer (docs/CAMERA.md), flown like a drone:
 *  - it goes where the course goes, not where the skis point: they cross under
 *    the racer and are seen to turn, while the next gates stay in the picture;
 *  - it follows his body rather than his skis, and a little late to the side:
 *    he is seen to go where the player sends him;
 *  - it flies over the slope, not over each bump, and leans into the turns.
 * It knows nothing of the 3D engine, so that its picture can be measured over a
 * whole race in a test. */

type Vec3 = [number, number, number];
const RAD = Math.PI / 180;

/** What the camera reads of the racer: the time (s), his place and speed, his
 * height over the snow, how far aside of his skis his hips are (m), how much he
 * leans (rad) and how much he tucks, his edges rattle and a landing shakes him
 * (0 to 1). */
export interface Chased { t: number; x: number; z: number; vx: number; vz: number; heading: number; height: number; shift: number; lean: number; tuck: number; rattle: number; shock: number }
/** Place of the lens and point it looks at in the world, roll toward +x (rad)
 * and vertical field of view (deg); where the course goes (rad from +z) and the
 * slope along it (rad, down is negative). */
export interface ChaseView { eye: Vec3; look: Vec3; roll: number; fov: number; around: number; slope: number }

export interface ChaseStyle {
  /** Distance behind the racer (m), what each m/s adds to it, height over the
   * slope (m), and what a tuck takes from the distance and from the height. */
  back: number; stretch: number; over: number; close: number; duck: number;
  /** Where his hips stand in the picture: 0 is its middle, -1 its lower edge. */
  low: number;
  /** Field of view at a stop (deg), what speed adds to it and the speed (m/s)
   * that brings two thirds of that. */
  lens: { readonly baseDeg: number; readonly gainDeg: number; readonly scaleMs: number };
  /** Seconds of the course ahead that give the direction, share of the turns of
   * the racer that the camera takes too, and its natural frequencies (rad/s)
   * around and aside. */
  foresight: number; turn: number; around: number; aside: number;
  /** Share of his lean that the picture takes. */
  bank: number;
}
export const CHASE: Record<Discipline, ChaseStyle> = {
  SL: { back: 3.7, stretch: .01, over: 3.5, close: .3, duck: .3, low: -.44, lens: SLALOM_FOV, foresight: 1.9, turn: .2, around: 3.5, aside: 8, bank: .05 },
  GS: { back: 4.0, stretch: .01, over: 2.3, close: .5, duck: .4, low: -.42, lens: { baseDeg: 52, gainDeg: 13, scaleMs: 18 }, foresight: 2, turn: .3, around: 4, aside: 8, bank: .1 },
  SG: { back: 4.0, stretch: .01, over: 2.3, close: 1, duck: .6, low: -.39, lens: { baseDeg: 52, gainDeg: 15, scaleMs: 24 }, foresight: 2, turn: .35, around: 4, aside: 8, bank: .1 },
  DH: { back: 4.0, stretch: .01, over: 2.4, close: .7, duck: .45, low: -.34, lens: { baseDeg: 52, gainDeg: 16, scaleMs: 26 }, foresight: 2, turn: .35, around: 4, aside: 8, bank: .1 },
};
/** The sketched super-G, that the game shows when it cannot load the measured
 * one: its racer is nearer and seen through a longer lens. */
export const SKETCH_CHASE: ChaseStyle = { ...CHASE.SG, back: 3, stretch: .012, over: 1.9, close: 1.2, low: -.36, lens: { baseDeg: 38, gainDeg: 11, scaleMs: 25 } };
/** The nearer of the two chase views: over his shoulder. */
const nearer = (s: ChaseStyle): ChaseStyle => ({ ...s, back: s.back * .74, over: s.over * .84, low: s.low - .1 });
/** In slalom it stays lower and nearer than three quarters of the far one. */
export const NEAR_CHASE: Record<Discipline, ChaseStyle> = { SL: nearer({ ...CHASE.SL, back: 3.5, over: 2.85 }), GS: nearer(CHASE.GS), SG: nearer(CHASE.SG), DH: nearer(CHASE.DH) };
export const CHASE_TUNING = {
  /** The camera turns with a racer who leaves the direction of the course by
   * more than this, and with him alone beyond that (rad). */
  strayFrom: 35 * RAD, strayTo: 70 * RAD,
  /** Farthest his hips go to the side of the picture (m). */
  mostAside: 1.5,
  /** Stretch of snow behind, ahead and to each side that gives the slope (m), its natural
   * frequency and the one of the height over the bumps (rad/s), and how much of
   * the slope the camera tilts with. */
  slopeBack: 6, slopeAhead: 14, slopeAside: 6, slopeRate: 5, heightRate: 6, tilt: .85,
  /** Share of a jump that it follows, and least height over any snow (m). */
  jump: .45, clear: .9,
  bankRate: 4, duckRate: 3,
  /** Shake of the picture when the edges rattle (rad at full rattle), and the
   * nod of a hard landing (rad), a spring of this frequency (rad/s) and damping. */
  rattle: .0022, nod: .02, nodRate: 16, nodDamping: .45,
  /** A racer farther than this from his last picture (m) is another shot. */
  jumpCut: 12,
};
/** Hips of a standing racer over the snow, and what a tuck takes from them (m). */
const HIPS = .75, TUCKED = .2;

/** The point ten metres from a place in a direction. */
const ahead = (from: Vec3, around: number, pitch: number): Vec3 => [from[0] + 10 * Math.cos(pitch) * Math.sin(around), from[1] + 10 * Math.sin(pitch), from[2] + 10 * Math.cos(pitch) * Math.cos(around)];
const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const turnTo = (from: number, to: number) => Math.atan2(Math.sin(to - from), Math.cos(to - from));
/** A value that follows another one without overshooting a still one:
 * critically damped, exact for a target that moves steadily between two
 * pictures, whatever the time between them. */
export class Glide {
  private aim: number; private rate = 0;
  constructor(public at: number) { this.aim = at; }
  to(target: number, frequency: number, dt: number) {
    if (dt > 0) {
      const v = (target - this.aim) / dt, lag = -2 * v / frequency, a = this.at - this.aim - lag, b = this.rate - v + frequency * a, left = Math.exp(-frequency * dt);
      this.at = target + lag + (a + b * dt) * left; this.rate = v + (b - frequency * (a + b * dt)) * left; this.aim = target;
    }
    return this.at;
  }
  /** The same for an angle, by the shorter way. */
  toward(angle: number, frequency: number, dt: number) { return this.to(this.aim + turnTo(this.aim, angle), frequency, dt); }
}

export class ChaseCamera {
  private way: { x: number; z: number; across: number; along: number; around: Glide; aside: Glide; slope: Glide; side: Glide; ground: Glide; bank: Glide; duck: Glide; shock: number; nod: number; nodding: number } | null = null;
  constructor(readonly course: Course, public style: ChaseStyle = CHASE[course.id], public calm = false) {}
  /** The next picture is a new shot. */
  cut() { this.way = null; }
  private snow(x: number, z: number) { return terrainHeight(x, z, this.course); }
  /** Direction of the course over the next metres (rad from +z). */
  private wayDown(z: number, metres: number, around: number) {
    const far = Math.max(8, metres * Math.max(.4, Math.cos(around)));
    return Math.atan2(courseMiddleX(this.course, z + far) - courseMiddleX(this.course, z), far);
  }
  update(f: Chased, dt: number): ChaseView {
    const S = this.style, T = CHASE_TUNING, speed = Math.hypot(f.vx, f.vz), going = speed > 2 ? Math.atan2(f.vx, f.vz) : f.heading;
    const metres = clamp(speed * S.foresight, 14, 70), body = { x: f.x + f.shift * Math.cos(f.heading), z: f.z - f.shift * Math.sin(f.heading) };
    const slopeOf = (a: number) => (this.snow(f.x + T.slopeAhead * Math.sin(a), f.z + T.slopeAhead * Math.cos(a)) - this.snow(f.x - T.slopeBack * Math.sin(a), f.z - T.slopeBack * Math.cos(a))) / (T.slopeAhead + T.slopeBack);
    const sideOf = (a: number) => (this.snow(f.x + T.slopeAside * Math.cos(a), f.z - T.slopeAside * Math.sin(a)) - this.snow(f.x - T.slopeAside * Math.cos(a), f.z + T.slopeAside * Math.sin(a))) / (2 * T.slopeAside);
    const course = this.wayDown(f.z, metres, this.way?.around.at ?? f.heading), off = turnTo(course, going);
    const wanted = course + off * (S.turn + (1 - S.turn) * smooth(T.strayFrom, T.strayTo, Math.abs(off)));
    const fov = speedFov(S.lens.baseDeg, speed, S.lens.gainDeg * (this.calm ? .5 : 1), S.lens.scaleMs), ground = this.snow(f.x, f.z) + T.jump * f.height;
    if (this.way && Math.hypot(body.x - this.way.x, body.z - this.way.z) > T.jumpCut) this.cut();
    const w = this.way ??= { ...body, across: 0, along: 0, around: new Glide(wanted), aside: new Glide(0), slope: new Glide(slopeOf(wanted)), side: new Glide(sideOf(wanted)), ground: new Glide(ground), bank: new Glide(0), duck: new Glide(f.tuck), shock: f.shock, nod: 0, nodding: 0 };
    const a = w.around.toward(wanted, S.around, dt), sin = Math.sin(a), cos = Math.cos(a);
    // He goes aside of the axis of the camera, which comes back to him.
    const dx = body.x - w.x, dz = body.z - w.z; w.x = body.x; w.z = body.z;
    w.across += dx * cos - dz * sin;
    const aside = T.mostAside * Math.tanh((w.across - w.aside.to(w.across, S.aside, dt)) / T.mostAside);
    // The slope he is on, and his height over it without the bumps.
    const slope = w.slope.to(slopeOf(a), T.slopeRate, dt), side = w.side.to(sideOf(a), T.slopeRate, dt); w.along += slope * (dx * sin + dz * cos) + side * (dx * cos - dz * sin);
    const base = w.along + w.ground.to(ground - w.along, T.heightRate, dt), duck = w.duck.to(f.tuck, T.duckRate, dt);
    const back = S.back + S.stretch * speed - S.close * duck, over = S.over - S.duck * duck;
    const eye: Vec3 = [body.x - aside * cos - back * sin, base - slope * back - side * aside + over, body.z + aside * sin - back * cos];
    eye[1] = Math.max(eye[1], this.snow(eye[0], eye[2]) + T.clear);
    // A landing makes it nod once; edges that rattle on hard snow shake it.
    if (f.shock > w.shock) w.nodding -= T.nod * (f.shock - w.shock) * T.nodRate * Math.E;
    w.shock = f.shock;
    for (let left = Math.min(dt, .1), step = 1 / 240; left > 1e-6; left -= step) {
      const h = Math.min(step, left); w.nodding -= (T.nodRate ** 2 * w.nod + 2 * T.nodDamping * T.nodRate * w.nodding) * h; w.nod += w.nodding * h;
    }
    const shaken = this.calm ? 0 : T.rattle * f.rattle * clamp(speed / 25, 0, 1);
    const down = Math.atan2(over - HIPS + TUCKED * duck, back) + Math.atan(S.low * Math.tan(fov * RAD / 2)), pitch = T.tilt * Math.atan(slope) - down + (this.calm ? .5 : 1) * w.nod + shaken * Math.sin(93.7 * f.t + 1.3);
    const roll = this.calm ? 0 : w.bank.to(S.bank * f.lean, T.bankRate, dt) + shaken * Math.sin(71.3 * f.t);
    return { eye, look: ahead(eye, a, pitch), roll, fov, around: a, slope: Math.atan(slope) };
  }
}

/** What the racer sees from his helmet: his eyes go with his head, but look down
 * the course like the chase camera, and level out three quarters of his lean. */
export const HELMET = { up: .1, forward: .13, down: 20 * RAD, level: .25, lens: { baseDeg: 82, gainDeg: 8, scaleMs: 25 } };
export function helmetView(head: readonly number[], chase: ChaseView, lean: number, speed: number): ChaseView {
  const { up, forward, down, level, lens } = HELMET, eye: Vec3 = [head[0] + forward * Math.sin(chase.around), head[1] + up, head[2] + forward * Math.cos(chase.around)];
  return { ...chase, eye, look: ahead(eye, chase.around, CHASE_TUNING.tilt * chase.slope - down), roll: level * lean, fov: speedFov(lens.baseDeg, speed, lens.gainDeg, lens.scaleMs) };
}
