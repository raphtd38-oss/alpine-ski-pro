import { terrainHeight } from "../../game/course";
import { gateWorld } from "../../game/gate-frame";
import { gatePoles, PANEL_OUTER_POLE_Z_M, PANEL_POLE_SPACING_M } from "../../game/gate-geometry";
import type { Course, Gate } from "../../game/types";
import { Panel, PANEL_BOTTOM, PANEL_TOP } from "./panel";
import { HingedPole, JOINT, POLE_LENGTH, type Snow } from "./pole";

/* What stands on one side of a gate: a slalom pole alone, or two poles and the
 * panel between them, and how the racer who is drawn goes through them. */

/** What of a racer may strike a pole: segments of his body in the world, limbs
 * first and the trunk last, where they were in the picture before and where they
 * are now, `time` seconds later. Six numbers each: both ends. */
export interface Strikers { names: readonly string[]; radii: Float64Array; from: Float64Array; to: Float64Array; time: number }
/** A pole struck: by what, how fast (m/s) and how high along it (m). */
export interface Hit { part: string; speed: number; height: number; outer: boolean }

/** Longest step of the poles (s), and most that the racer moves in one (m): his
 * wrist is seven centimetres thick. */
const STEP = 1 / 480, STRIDE = .025;
/** Rebound on the racer and on the snow (share of the speed): estimates. */
const ON_BODY = .2, ON_SNOW = .25;
/** Farther than this from the foot of a pole (m), nobody reaches it. */
const REACH = 2.6;
/** A pole not touched for this long (s) is struck anew by the next touch. */
const APART = .25;
/** A panel comes off when the trunk or the head goes through it farther than
 * this share of its width from the turning pole, and stays on when only its
 * pole is struck: release panels are tested with a blow in the middle, which
 * has to open them, and another on the turning pole, which must not (FIS
 * Specifications for Release Panels, 2019). */
const PAST = .3;
/** Slack of the cloth between the poles (share of its width). */
const SLACK = 1.012;
/** The pole passes the upright again from at least this far down (rad). */
const CAME_BACK = .35;

export class PolePair {
  readonly inner: HingedPole;
  readonly outer?: HingedPole;
  readonly panel?: Panel;
  /** Whether the cloth has moved since the last picture. */
  get blown() { return this.idle === 0; }
  /** What was struck since the last picture, and how hard a pole came back up (0 to 1). */
  hits: Hit[] = [];
  back = 0;
  private readonly width: number = 0;
  private clock = 0;
  private readonly apart = [Infinity, Infinity];
  private readonly low = [0, 0];
  private at = new Float64Array(0); private move = new Float64Array(0); private pace = new Float64Array(0);

  /** `x`, `y`, `z`: foot of the inner pole in the world, `heading`: of the gate.
   * `second`: foot of the outer pole from there, in the frame of the gate. */
  constructor(private readonly x: number, private readonly y: number, private readonly z: number, private readonly heading: number, snow: Snow,
    second?: readonly [number, number, number], cells: readonly [number, number] = [14, 8]) {
    this.inner = new HingedPole([0, 0, 0], snow);
    if (!second) return;
    this.outer = new HingedPole(second, snow);
    this.width = Math.hypot(...second) * SLACK;
    this.panel = new Panel(cells[0], cells[1], this.inner, this.outer);
  }
  get poles() { return this.outer ? [this.inner, this.outer] : [this.inner]; }
  get still() { return this.inner.still && (!this.outer || this.outer.still); }
  /** As they are set before a run. */
  reset() {
    for (const p of this.poles) p.reset();
    this.panel?.reset(); this.hits = []; this.back = 0; this.apart.fill(Infinity); this.low.fill(0);
  }

  /** `dt` seconds later, the racer having gone from where he was drawn last to
   * where he is. */
  advance(dt: number, body?: Strikers, rounds = 4) {
    this.hits = []; this.back = 0;
    if (!(dt > 0)) return;
    const travel = body ? this.near(body) : -1, met = travel >= 0;
    if (!met && this.still) { this.blow(dt, rounds); return; }
    this.idle = 0;
    const n = Math.min(120, Math.max(1, Math.ceil(Math.max(dt / STEP, met ? travel / STRIDE : 0)))), h = dt / n, { at, move, pace } = this, poles = this.poles;
    const cloth = Math.max(1, Math.round(met ? 2 : Math.min(n, 1 / 120 / h)));
    for (let k = 1, since = 0; k <= n; k++) {
      if (met) for (let j = 0; j < at.length; j++) at[j] += move[j] / n;
      poles.forEach((p, i) => {
        const was = p.way[2] * this.low[i];
        p.step(h); this.apart[i] += h;
        if (p.tilt > CAME_BACK) this.low[i] = p.way[2] < 0 ? -1 : 1;
        else if (this.low[i] && was > 0 && p.way[2] * this.low[i] <= 0) { this.back = Math.max(this.back, Math.min(1, Math.hypot(...p.turn) / 6)); this.low[i] = 0; }
      });
      for (let pass = 0; pass < 2; pass++) {
        if (met) for (const part of this.close) poles.forEach((p, i) => {
          const speed = p.meet(at, pace, part * 6, body!.radii[part * 2], body!.radii[part * 2 + 1], ON_BODY);
          if (!speed) return;
          if (this.apart[i] > APART && speed > .5) this.hits.push({ part: body!.names[part], speed, height: p.touched, outer: i === 1 });
          this.apart[i] = 0;
        });
        if (this.outer && !this.panel!.open) this.pull();
      }
      for (const p of poles) p.land(ON_SNOW);
      since += h;
      if (met && this.panel && !this.panel.open && this.through(body!)) this.panel.release();
      if (this.panel && (k % cloth === 0 || k === n)) {
        this.clock += since;
        this.panel.step(since, this.clock, rounds, met ? { at, radii: body!.radii, parts: this.close } : undefined); since = 0;
      }
    }
  }
  /** Whether the trunk or the head is in the opening between the poles, well
   * past the turning one. */
  private through({ names }: Strikers) {
    const { at, width } = this, side = Math.sign(this.outer!.foot[0]);
    for (const part of this.close) {
      if (!/^(trunk|head)/.test(names[part])) continue;
      for (const u of [0, .5, 1]) {
        const o = part * 6, x = side * (at[o] + (at[o + 3] - at[o]) * u), y = at[o + 1] + (at[o + 4] - at[o + 1]) * u, z = at[o + 2] + (at[o + 5] - at[o + 2]) * u;
        if (Math.abs(z) < .1 && x > PAST * width && x < width && y > PANEL_BOTTOM - .1 && y < PANEL_TOP + .1) return true;
      }
    }
    return false;
  }
  /** Nobody near and the poles upright: only the wind in the cloth. */
  private blow(dt: number, rounds: number) {
    this.idle += dt;
    if (!this.panel || this.idle < this.rest) return;
    const steps = this.idle > 1 / 40 ? 2 : 1, h = Math.min(this.idle, 1 / 15) / steps;
    for (let k = 0; k < steps; k++) { this.clock += h; this.panel.step(h, this.clock, rounds); }
    this.idle = 0;
  }
  /** Seconds between two steps of a cloth that only the wind moves: a panel far
   * away is a few pixels wide. */
  rest = 0;
  private idle = 0;
  /** The cloth keeps the poles from getting farther apart than it is wide. */
  private pull() {
    const { inner, outer, width } = this, long = POLE_LENGTH - JOINT / 2;
    for (const a of [PANEL_BOTTOM, PANEL_TOP]) {
      const p = inner.at(a, one), q = outer!.at(a, two), x = q[0] - p[0], y = q[1] - p[1], z = q[2] - p[2], far = Math.hypot(x, y, z);
      if (far <= width) continue;
      const nx = x / far, ny = y / far, nz = z / far, arm = Math.min(long, a - JOINT / 2), ease = inner.yields(nx, ny, nz, arm), other = outer!.yields(nx, ny, nz, arm), sum = ease + other;
      if (sum < 1e-6) continue;
      const parting = outer!.speed(nx, ny, nz, arm) - inner.speed(nx, ny, nz, arm);
      if (parting > 0) { inner.strike(nx, ny, nz, arm, parting / sum); outer!.strike(nx, ny, nz, arm, -parting / sum); }
      inner.shift(nx, ny, nz, arm, (far - width) * ease / sum); outer!.shift(nx, ny, nz, arm, -(far - width) * other / sum);
    }
  }

  private readonly close: number[] = [];
  /** Brings the body into the frame of the pair. Longest way one of its ends
   * goes (m), -1 when nothing comes near. */
  private near(body: Strikers) {
    const { x, y, z } = this, { from, to, time } = body, wide = REACH + this.width;
    const end = to.length - 6, fast = Math.hypot(to[end] - from[end], to[end + 2] - from[end + 2]);
    if (Math.hypot(to[end] - x, to[end + 2] - z) > wide + fast) return -1;
    if (this.at.length !== from.length) { this.at = new Float64Array(from.length); this.move = new Float64Array(from.length); this.pace = new Float64Array(from.length); }
    const c = Math.cos(this.heading), s = Math.sin(this.heading), { at, move, pace } = this;
    let most = 0;
    for (let i = 0; i < from.length; i += 3) {
      const fx = from[i] - x, fz = from[i + 2] - z, mx = to[i] - from[i], my = to[i + 1] - from[i + 1], mz = to[i + 2] - from[i + 2];
      at[i] = fx * c - fz * s; at[i + 1] = from[i + 1] - y; at[i + 2] = fx * s + fz * c;
      move[i] = mx * c - mz * s; move[i + 1] = my; move[i + 2] = mx * s + mz * c;
      for (let k = i; k < i + 3; k++) pace[k] = time > 0 ? move[k] / time : 0;
      most = Math.max(most, Math.hypot(mx, my, mz));
    }
    this.close.length = 0;
    for (let k = 0; k < body.names.length; k++) this.close.push(k);
    return most;
  }
}
const one = [0, 0, 0], two = [0, 0, 0];

/** What stands at each pole of the opening of a gate: one pair, or in slalom
 * a flexible pole without a panel (ICR 801.2.1, and 804 for a single one).
 * `x`: place along the gate, `y`: height of the snow there. */
export function pairsOf(course: Course, gate: Gate, cells?: readonly [number, number]) {
  return [...new Set(gatePoles(gate).filter(p => p.panel === "inner").map(p => p.side))].map(side => {
    const x = side * gate.width / 2, foot = gateWorld(gate, x, 0), y = terrainHeight(foot.x, foot.z, course);
    const snow = (dx: number, dz: number) => { const p = gateWorld(gate, x + dx, dz); return terrainHeight(p.x, p.z, course) - y; };
    const second = [side * PANEL_POLE_SPACING_M, snow(side * PANEL_POLE_SPACING_M, PANEL_OUTER_POLE_Z_M), PANEL_OUTER_POLE_Z_M] as const;
    return { side, x, y, pair: new PolePair(foot.x, y, foot.z, gate.heading ?? 0, snow, gate.gateKind === "slalom" ? undefined : second, cells) };
  });
}
