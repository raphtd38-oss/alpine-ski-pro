import { GRAVITY } from "../../game/athlete/anatomy";
import { ZERO, add, after, along, byVector, cross, dot, inverse, mul, size, square, sub, turned, unit, vector, type Turn, type V3 } from "./space";

/* Rigid bodies tied to one another (docs/SKIEUR.md). Position-based dynamics:
 * each body drifts for a short step, every tie then moves and turns the two
 * bodies it holds, each by its share of mass and inertia, and the velocities
 * are what has moved over the step (Müller et al., "Detailed Rigid Body
 * Simulation with Extended Position Based Dynamics", SCA 2020). Many short
 * steps with one pass each hold better than a few long ones (Macklin et al.,
 * "Small Steps in Physics Simulation", SCA 2019). */

export class Solid {
  v: V3 = ZERO; w: V3 = ZERO;
  /** Inverse of the mass, 1/kg, and of the inertia. */
  free = 1; private around = 1; private extra = 0;
  private long: V3; private c0: V3; private t0: Turn;
  /** Mass (kg), inertia across and about its long axis (kg m2), centre of
   * mass and turn in the world. */
  constructor(readonly mass: number, private readonly across: number, private readonly about: number, private readonly axis: V3, public c: V3, public t: Turn) {
    this.weigh(1); this.long = turned(t, axis); this.c0 = c; this.t0 = t;
  }
  /** Counts as `share` of its mass, spread the same way. */
  weigh(share: number) { const k = 1 / share; this.free = k / this.mass; this.around = k / this.across; this.extra = k / this.about - k / this.across; }
  /** Place in the world of a point given from the centre of mass. */
  at(p: V3) { return add(this.c, turned(this.t, p)); }
  /** What a turning impulse makes it turn by. */
  spin(j: V3): V3 { const k = this.extra * dot(j, this.long), l = this.long, a = this.around; return [a * j[0] + k * l[0], a * j[1] + k * l[1], a * j[2] + k * l[2]]; }
  /** How much an impulse along n moves its point at r from the centre. */
  give(r: V3, n: V3) { const j = cross(r, n); return this.free + dot(j, this.spin(j)); }
  turnBy(d: V3) { this.t = after(byVector(d), this.t); this.long = turned(this.t, this.axis); }
  /** Moves by the impulse p at r from the centre. */
  push(r: V3, p: V3) { this.c = along(this.c, p, this.free); this.turnBy(this.spin(cross(r, p))); }
  /** Changes speed by the impulse p at r from the centre. */
  kick(r: V3, p: V3) { this.v = along(this.v, p, this.free); this.w = add(this.w, this.spin(cross(r, p))); }
  /** Turns more slowly by the turning impulse j (N m s), down to rest. */
  still(j: number) {
    const rate = size(this.w), n = mul(this.w, 1 / Math.max(rate, 1e-9));
    this.w = along(this.w, n, -Math.min(rate, j * dot(n, this.spin(n))));
  }
  /** Velocity of its point at r from the centre. */
  speed(r: V3) { return add(this.v, cross(this.w, r)); }
  /** Falls freely for h seconds. */
  drift(h: number) {
    this.c0 = this.c; this.t0 = this.t;
    this.v = [this.v[0], this.v[1] - GRAVITY * h, this.v[2]];
    this.c = along(this.c, this.v, h); this.turnBy(mul(this.w, h));
  }
  /** Its speeds are what has moved over these h seconds. */
  settle(h: number) {
    const y = unit(this.t[1]), x = unit(square(this.t[0], y));
    this.t = [x, y, cross(x, y)];
    this.v = mul(sub(this.c, this.c0), 1 / h); this.w = mul(vector(after(this.t, inverse(this.t0))), 1 / h);
  }
}

/** Brings the point of `a` at ra from its centre and the one of `b` together;
 * how far apart they were (m). */
export function pin(a: Solid, ra: V3, b: Solid, rb: V3) {
  const gap = sub(add(b.c, rb), add(a.c, ra)), d = size(gap);
  if (d < 1e-7) return d;
  const n = mul(gap, 1 / d), p = mul(n, d / (a.give(ra, n) + b.give(rb, n)));
  a.push(ra, p); b.push(rb, mul(p, -1));
  return d;
}
/** Turns `a` by v against `b`; `soft` (rad over N m s2) makes it a spring. */
export function twist(a: Solid, b: Solid, v: V3, soft = 0) {
  const angle = size(v);
  if (angle < 1e-7) return;
  const n = mul(v, 1 / angle), j = mul(n, angle / (dot(n, a.spin(n)) + dot(n, b.spin(n)) + soft));
  a.turnBy(a.spin(j)); b.turnBy(mul(b.spin(j), -1));
}
/** Moves `a` away from `b` by `lack` (m) along n at the point where they touch. */
export function part(a: Solid, ra: V3, b: Solid, rb: V3, n: V3, lack: number) {
  const p = mul(n, lack / (a.give(ra, n) + b.give(rb, n)));
  a.push(ra, p); b.push(rb, mul(p, -1));
}
/** Slows the turn of `a` over `b` by a share. */
export function brake(a: Solid, b: Solid, share: number) {
  const rel = sub(a.w, b.w), rate = size(rel);
  if (rate < 1e-6) return;
  const n = mul(rel, 1 / rate), j = mul(n, share * rate / (dot(n, a.spin(n)) + dot(n, b.spin(n))));
  a.w = sub(a.w, a.spin(j)); b.w = add(b.w, b.spin(j));
}
