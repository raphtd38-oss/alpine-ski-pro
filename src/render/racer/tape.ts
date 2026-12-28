import type { RaceEquipment } from "../../game/athlete/ski";
import type { Frame } from "../../game/types";
import type { Stage } from "./body";
import { Fall, type Drawn, type Slide, type Snow } from "./fall";
import { figureOf, type Figure, type Ski, type Turns, type Two, type Wrist } from "./figure";
import { after, between, mix, turned, yaw, type Turn, type V3 } from "./space";

/* A fall as it happened (docs/SKIEUR.md). The simulation only goes forward: its
 * postures are kept, so that a replay shows the same fall, slowed down, paused
 * or sought back. */

interface Shot { slide: Slide; posture: Turns }

/** Time (s) the simulation goes on at most between two drawings: a hidden page
 * draws nothing for longer. */
const LONGEST = 3;
/** How far (m) a frame of the same fall may be from the place kept. */
const SAME = 2;

const slideOf = (f: Frame): Slide => ({ x: f.x, z: f.z, height: f.height, vx: f.vx ?? 0, vz: f.vz ?? 0, time: f.gateCrashElapsed!, side: (f.gateCrashSide ?? 1) < 0 ? -1 : 1, severity: f.gateCrashSeverity ?? .7 });
const both = <T, U>(f: (a: T, b: T) => U, a: Two<T>, b: Two<T>): Two<U> => [f(a[0], b[0]), f(a[1], b[1])];
/** Posture `u` of the way from one to the next. */
function blend(a: Turns, b: Turns, u: number): Turns {
  const turn = (p: Turn, q: Turn) => between(p, q, u), point = (p: V3, q: V3) => mix(p, q, u), n = (p: number, q: number) => p + (q - p) * u;
  const wrist = (p: Wrist, q: Wrist): Wrist => ({ strain: n(p.strain, q.strain), turn: n(p.turn, q.turn), tilt: n(p.tilt, q.tilt), bend: n(p.bend, q.bend) });
  const ski = (p: Ski, q: Ski): Ski => ({ at: point(p.at, q.at), turn: turn(p.turn, q.turn), open: n(p.open, q.open) });
  return { hips: point(a.hips, b.hips), pelvis: turn(a.pelvis, b.pelvis), chest: turn(a.chest, b.chest), head: turn(a.head, b.head), thighs: both(turn, a.thighs, b.thighs), shins: both(turn, a.shins, b.shins),
    mounts: both(turn, a.mounts, b.mounts), skis: both(ski, a.skis, b.skis), arms: both(turn, a.arms, b.arms), fores: both(turn, a.fores, b.fores), hands: both(turn, a.hands, b.hands), poles: both(turn, a.poles, b.poles), ways: both(point, a.ways, b.ways), wrists: both(wrist, a.wrists, b.wrists) };
}
/** A posture of the world seen from the stage of a frame. */
function onStage(p: Turns, stage: Stage): Figure {
  const back = yaw(-stage.heading), turn = (t: Turn) => after(back, t), two = (t: Two<Turn>): Two<Turn> => [turn(t[0]), turn(t[1])], ski = (s: Ski): Ski => ({ at: stage.toBody(s.at), turn: turn(s.turn), open: s.open });
  return figureOf({ ...p, hips: stage.toBody(p.hips), pelvis: turn(p.pelvis), chest: turn(p.chest), head: turn(p.head), thighs: two(p.thighs), shins: two(p.shins), mounts: two(p.mounts), skis: [ski(p.skis[0]), ski(p.skis[1])],
    arms: two(p.arms), fores: two(p.fores), hands: two(p.hands), poles: two(p.poles), ways: [turned(back, p.ways[0]), turned(back, p.ways[1])] });
}

export class Tape {
  private readonly fall: Fall;
  private readonly shots: Shot[];
  /** The fall of frame `f`, from the place of the drawing before it on. */
  constructor(f: Frame, last: Drawn, equipment: RaceEquipment, snow: Snow, before?: Drawn) {
    const now = slideOf(f), { x, z } = last.stage, rate = Math.hypot(now.vx, now.vz);
    const slide = { ...now, x, z, time: now.time - (rate > 1 ? Math.hypot(now.x - x, now.z - z) / rate : 0) };
    this.fall = new Fall(last, slide, equipment, snow, before);
    this.shots = [{ slide, posture: this.fall.posture() }];
  }
  /** Shots around a time: how far it is from the first to the second. */
  private around(time: number): [Shot, Shot, number] {
    let lo = 0, hi = this.shots.length - 1;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (this.shots[mid].slide.time < time) lo = mid + 1; else hi = mid; }
    const b = this.shots[lo], a = this.shots[Math.max(0, lo - 1)], span = b.slide.time - a.slide.time;
    return [a, b, span > 0 ? Math.max(0, Math.min(1, (time - a.slide.time) / span)) : 1];
  }
  /** Is it the fall of this frame, or does it go on to it? */
  holds(f: Frame) {
    const now = slideOf(f), last = this.shots[this.shots.length - 1].slide, late = now.time - last.time, [a, b, u] = this.around(now.time);
    if (now.side !== last.side || Math.abs(now.severity - last.severity) > .001 || late > LONGEST) return false;
    return Math.hypot(now.x - a.slide.x - (b.slide.x - a.slide.x) * u, now.z - a.slide.z - (b.slide.z - a.slide.z) * u) < SAME + Math.max(0, late) * 45;
  }
  /** The racer of a frame of this fall. */
  figure(f: Frame, stage: Stage): Figure {
    const now = slideOf(f), last = this.shots[this.shots.length - 1];
    if (now.time > last.slide.time + 1e-6) {
      this.fall.advance(now);
      if (this.fall.time > last.slide.time) this.shots.push({ slide: { ...now, time: this.fall.time }, posture: this.fall.posture() });
    }
    const [a, b, u] = this.around(now.time);
    return onStage(blend(a.posture, b.posture, u), stage);
  }
}
