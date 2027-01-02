import { BAY, NET_BODY, netAround, pushNet, type NetRow, type PushedNet, type Pusher } from "../../game/soft-net";

/* A row of safety net in the air, for the picture (docs/FILETS_SOUPLES.md). Seen from above it goes where the physics
 * puts it: the same string of points (src/game/soft-net.ts), pushed by the same racer. Here it gets its height: a
 * sheet that hangs from poles that bend, falls when they come out of the snow, and lies on who is under it.
 * All heights are above the snow under each point: a net that is pulled down a slope follows it. */

/** Height of a net (m), and its points one above the other. */
export const NET_TALL = 2, LEVELS = 5;
const UP = NET_TALL / (LEVELS - 1), G = 9.81;
/** Between two poles it sags by this much (m). It keeps this far off the snow (m). */
const SAG = .09, OFF = .03;
/** The poles are set leaning uphill (Barry's guide: about 10 degrees). */
const LEAN = Math.tan(10 * Math.PI / 180);
/** Its meshes and its hooks give this much before the ropes hold (share of the length), and how little that takes. */
const LOOSE = .05, EASE = .12;
/** Weight of a point of the net alone and of one on a pole, only their ratio counts. */
const NET_KG = .03, POLE_KG = .21;
/** Bending of a pole between two of its points (N/m). A tube of polycarbonate of 35 mm has about 700; here the net
 * pulls it with more force than any real one, as it goes where the string goes: this keeps the same arcs. Out of
 * the snow nothing holds it against that pull and it stays nearly straight. */
const POLE_BENDS = 5000, POLE_FREE = 25000;
/** Share of the way to the string of the physics that a point makes in a round, and the levels that follow it: the
 * racer pushes a standing pole about a metre high, and pulls along by the foot what is out of the snow. */
const FOLLOWS = .5, HIGH = 2, LOW = 1;
/** Columns on either side of him that he takes up when he flies with it. */
const TAKEN = 2;
/** The air holds it back, the more the faster it goes: its thin strands much more for their weight than the poles
 * (1/m, from the drag of a cylinder). The rest of what damps it (1/s); friction on the snow and on the racer. */
const AIR = [.5, .15] as const, DAMPS = 2, SNOW = .5, CATCH = .5;
/** Once he lies still (m/s) what damps it grows to this (1/s) in this long (s), and it is left alone after this long (s). */
const LIES = 1, SETTLES = 1.2, RESTS = 28, SLEEPS = 2.2;
/** The net stays this far from the skin of the racer (m), its points being half a metre apart; it catches on what
 * passes this far above or below a point of it; how far behind him a net is still brought round to his far side;
 * and how far past the end of a limb its push fades. */
const ROUND = .1, HOOKS = .3, BEHIND = 2.5, FADES = .2;
/** Fastest it falls or springs back by itself, and fastest it gets out of him (m/s). */
const FALLS = 3.5, LEAVES = 8;
/** Steps of the string and of the sheet (s). */
const TICK = 1 / 120, HALVES = 2;
/** It is still when nothing goes faster than this (m/s) for this long (s). */
const STILL = .05, QUIET = .5;

/** A row of net when nobody has touched it, column after column from the snow up: x, height, z. */
export interface HungRow { row: NetRow; index: number; rest: Float32Array; /** Way up of each column: it leans uphill, less where that is level. */ up: Float32Array; /** Way out of the piste (x, z). */ out: Float32Array }
export function hangRow(row: NetRow, index: number, ground: (x: number, z: number) => number): HungRow {
  const n = row.x.length, rest = new Float32Array(n * LEVELS * 3), up = new Float32Array(n * 3), out = new Float32Array(n * 2), y = Float64Array.from({ length: n }, (_, i) => ground(row.x[i], row.z[i]));
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 2), b = Math.min(n - 1, i + 2), dx = row.x[b] - row.x[a], dz = row.z[b] - row.z[a], l = Math.hypot(dx, dz) || 1;
    const lean = LEAN * Math.max(-1, Math.min(1, (y[b] - y[a]) / l / .12)), s = 1 / Math.hypot(1, lean), u = i % BAY / BAY, top = NET_TALL - 4 * SAG * u * (1 - u);
    up.set([lean * dx / l * s, s, lean * dz / l * s], i * 3); out.set([row.side * dz / l, -row.side * dx / l], i * 2);
    for (let j = 0; j < LEVELS; j++) { const h = OFF + (top - OFF) * j / (LEVELS - 1), k = (i * LEVELS + j) * 3; rest[k] = row.x[i] + up[i * 3] * h; rest[k + 1] = s * h; rest[k + 2] = row.z[i] + up[i * 3 + 2] * h; }
  }
  return { row, index, rest, up, out };
}

/** The racer who pushes the net, at the last picture and at this one: the ends of each limb (a, b: x, height above the
 * snow, z) and its radius at each end, and the place where the physics has him (x, z). */
export interface Body { from: Float64Array; to: Float64Array; radii: Float64Array; was: readonly [number, number]; at: readonly [number, number];
  /** He flies higher than the net stands, and this row lets him pass; or he is caught in it and takes it up with him. */ over?: boolean; takes?: boolean }

export class NetCloth {
  /** Places of its points; the same as at rest out of `from`..`to` (columns), which were moved. */
  readonly p: Float64Array; from = Infinity; to = -1;
  private v: Float64Array; private was: Float64Array;
  /** What touches the racer goes with him: his way beside each point (m in a step), if any. */
  private ride: Float64Array;
  private readonly lay = new Float64Array(LEVELS * 3); private long: Float64Array; private chain?: PushedNet; private beat = TICK / HALVES; private still = 0; private calm = 0;
  constructor(readonly hung: HungRow) {
    const { rest } = hung, n = rest.length / 3 / LEVELS;
    this.p = Float64Array.from(rest); this.v = new Float64Array(rest.length); this.was = new Float64Array(rest.length); this.ride = new Float64Array(rest.length); this.long = new Float64Array(n * LEVELS);
    for (let k = 0, up = LEVELS * 3; k + up < rest.length; k += 3) this.long[k / 3] = Math.hypot(rest[k + up] - rest[k], rest[k + up + 1] - rest[k + 1], rest[k + up + 2] - rest[k + 2]);
  }
  /** Whether it still moves. */
  get moves() { return this.to >= 0 && this.still < QUIET && this.calm < SLEEPS; }
  /** Whether the pole at a column stands in the snow. */
  holds(c: number) { const { chain } = this, i = chain ? c - chain.first : -1; return c % BAY === 0 && (!chain || i < 0 || i >= chain.x.length || chain.holds[i] === 1); }

  /** `dt` seconds, the limbs on their way from one picture to the next. */
  step(dt: number, body: Body) {
    const { row, index } = this.hung, { from, to, was, at } = body, steps = Math.max(1, Math.ceil(dt / TICK - 1e-6)), h = dt / steps, now = new Float64Array(to.length), old = new Float64Array(to.length);
    const place = (t: number, into: Float64Array) => { for (let k = 0; k < into.length; k++) into[k] = from[k] + (to[k] - from[k]) * t; };
    const disc: Pusher = { x: 0, z: 0, vx: (at[0] - was[0]) / dt, vz: (at[1] - was[1]) / dt, r: NET_BODY }, chain = this.chain = netAround(this.chain, row, index, at[0], at[1]);
    this.beat = h / HALVES;
    let speed = 0;
    for (let s = 0; s < steps; s++) {
      disc.x = was[0] + disc.vx * h * (s + 1); disc.z = was[1] + disc.vz * h * (s + 1); pushNet(chain, row, disc, 0, h, body.over ? [] : undefined);
      for (let i = 0; i < chain.x.length; i++) {
        const c = i + chain.first; if (c >= this.from && c <= this.to || Math.abs(chain.x[i] - row.x[c]) + Math.abs(chain.z[i] - row.z[c]) < .004) continue;
        this.from = Math.min(this.from, c); this.to = Math.max(this.to, c);
      }
      for (let half = 0; half < HALVES; half++) { place((s + half / HALVES) / steps, old); place((s + (half + 1) / HALVES) / steps, now); speed = Math.max(speed, this.once(now, old, body.radii, 1 - (half + 1) / HALVES, body.takes)); }
    }
    this.still = speed < STILL ? this.still + dt : 0;
  }

  /** Pulls two points together when they are further apart than `l`; the net eases a little first. */
  private tie(a: number, b: number, l: number, wa: number, wb: number, loose: number) {
    const p = this.p, dx = p[b] - p[a], dy = p[b + 1] - p[a + 1], dz = p[b + 2] - p[a + 2], d2 = dx * dx + dy * dy + dz * dz; if (d2 <= l * l || wa + wb === 0) return;
    const d = Math.sqrt(d2), most = l * (1 + loose), s = (d > most ? d - most + EASE * loose * l : EASE * (d - l)) / (d * (wa + wb));
    p[a] += dx * s * wa; p[a + 1] += dy * s * wa; p[a + 2] += dz * s * wa; p[b] -= dx * s * wb; p[b + 1] -= dy * s * wb; p[b + 2] -= dz * s * wb;
  }
  /** Puts point `a` of a pole at its distance from point `b`, over the snow. */
  private keep(a: number, b: number) {
    const p = this.p, dx = p[a] - p[b], dy = p[a + 1] - p[b + 1], dz = p[a + 2] - p[b + 2], s = UP / (Math.sqrt(dx * dx + dy * dy + dz * dz) || 1);
    const y = Math.max(p[b + 1] + dy * s, OFF), rise = y - p[b + 1], flat = Math.sqrt(Math.max(0, UP * UP - rise * rise)) / (Math.sqrt(dx * dx + dz * dz) || 1);
    p[a] = p[b] + dx * flat; p[a + 1] = y; p[a + 2] = p[b + 2] + dz * flat;
  }
  /** One step of the sheet; `before`: part of the step of the string that is still to come. Returns its greatest speed. */
  private once(now: Float64Array, old: Float64Array, radii: Float64Array, before: number, takes = false) {
    const { p, v, was, ride, long, hung: { rest, up }, beat: h } = this, chain = this.chain!, { first } = chain, W = 1 / NET_KG, WP = 1 / POLE_KG, all = rest.length / 3 / LEVELS, wide = LEVELS * 3;
    let pace = 0; for (let k = 0; k < now.length; k += 3) pace = Math.max(pace, Math.hypot(now[k] - old[k], now[k + 2] - old[k + 2]) / h);
    this.calm = pace < LIES ? this.calm + h : 0; const damps = DAMPS + (RESTS - DAMPS) * Math.min(1, this.calm / SETTLES);
    // One column more than what moved on either side: those stand still and hold the rest. The end of a row is free.
    const from = Math.max(first, this.from - 2), to = Math.min(first + chain.x.length - 1, all - 1, this.to + 2); if (to < from) return 0;
    was.set(p.subarray(from * wide, (to + 1) * wide), from * wide); ride.fill(NaN, from * wide, (to + 1) * wide);
    for (let c = from, k = from * wide; c <= to; c++) for (const thin = c % BAY ? AIR[0] : AIR[1], end = k + wide; k < end; k += 3) {
      const slows = 1 / (1 + h * (damps + thin * Math.sqrt(v[k] * v[k] + v[k + 1] * v[k + 1] + v[k + 2] * v[k + 2])));
      v[k] *= slows; v[k + 1] = v[k + 1] * slows - G * h; v[k + 2] *= slows; p[k] += v[k] * h; p[k + 1] += v[k + 1] * h; p[k + 2] += v[k + 2] * h;
    }
    const weight = (c: number, j: number) => c < from || c > to ? 0 : c % BAY ? W : j === 0 && chain.holds[c - first] ? 0 : WP;
    const beside = Math.max(from, Math.min(to, this.lead(now, from, to))), back = h * HALVES * before;
    let low = takes ? Infinity : 0; if (takes) for (let k = 1; k < now.length; k += 3) low = Math.min(low, now[k]);
    for (let round = 0; round < 3; round++) {
      this.push(now, old, radii, from, to, round === 2);
      for (let c = from; c <= to; c++) {
        const i = c - first, holds = chain.holds[i] === 1, k = (c * LEVELS + (c % BAY === 0 && holds ? HIGH : LOW)) * 3, high = holds ? HIGH * UP : 0;
        p[k] += (chain.x[i] - chain.vx[i] * back + up[c * 3] * high - p[k]) * FOLLOWS; p[k + 2] += (chain.z[i] - chain.vz[i] * back + up[c * 3 + 2] * high - p[k + 2]) * FOLLOWS;
        if (!holds && low > p[k + 1] && Math.abs(c - beside) <= TAKEN) p[k + 1] += (low - p[k + 1]) * FOLLOWS;
      }
      const link = (c: number) => { if (c >= 0 && c + 1 < all) for (let j = 0; j < LEVELS; j++) { const a = (c * LEVELS + j) * 3; this.tie(a, a + wide, long[c * LEVELS + j], weight(c, j), weight(c + 1, j), LOOSE); } };
      for (let c = beside; c <= to; c++) link(c);
      for (let c = beside - 1; c >= from - 1; c--) link(c);
      for (let c = from; c <= to; c++) {
        const base = c * wide, i = c - first, holds = chain.holds[i] === 1;
        if (c % BAY) { for (let j = 0; j + 1 < LEVELS; j++) this.tie(base + j * 3, base + j * 3 + 3, UP, W, W, 0); continue; }
        // Bending, as of an elastic rod: from the hole in the snow to the first point, then over each three of them.
        const soft = 3 / ((holds ? POLE_BENDS : POLE_FREE) * h * h);
        if (holds) {
          p[base] = chain.ax[i]; p[base + 1] = OFF; p[base + 2] = chain.az[i];
          for (let q = 0; q < 3; q++) p[base + 3 + q] -= (p[base + 3 + q] - p[base + q] - up[c * 3 + q] * UP) * WP / (WP + soft);
        }
        for (let k = base + 3; k < base + (LEVELS - 1) * 3; k++) { const bend = (p[k - 3] - 2 * p[k] + p[k + 3]) * WP / (6 * WP + soft); p[k - 3] -= bend; p[k] += 2 * bend; p[k + 3] -= bend; }
        for (let j = 1; j < LEVELS; j++) {
          const k = base + j * 3, dx = p[k] - p[k - 3], dy = p[k + 1] - p[k - 2], dz = p[k + 2] - p[k - 1], d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1, s = (d - UP) / d, down = j === 1 && holds ? 0 : .5;
          p[k - 3] += dx * s * down; p[k - 2] += dy * s * down; p[k - 1] += dz * s * down; p[k] -= dx * s * (1 - down); p[k + 1] -= dy * s * (1 - down); p[k + 2] -= dz * s * (1 - down);
        }
      }
    }
    this.push(now, old, radii, from, to, false);
    // Nothing throws it but him: it goes little faster than he does, and hardly any more once he lies still.
    const most = (FALLS * (1 - .9 * Math.min(1, this.calm / SETTLES)) + 1.1 * pace) * h; let speed = 0;
    for (let k = from * wide; k < (to + 1) * wide; k += 3) {
      const under = OFF - p[k + 1];
      if (under > 0) {
        p[k + 1] = OFF; const dx = p[k] - was[k], dz = p[k + 2] - was[k + 2], d = Math.hypot(dx, dz), s = d > 1e-9 ? Math.max(0, 1 - SNOW * (G * h * h + .1 * under) / d) : 0;
        p[k] = was[k] + dx * s; p[k + 2] = was[k + 2] + dz * s;
      }
      const dx = p[k] - was[k], dy = p[k + 1] - was[k + 1], dz = p[k + 2] - was[k + 2], d = Math.sqrt(dx * dx + dy * dy + dz * dz); speed = Math.max(speed, Math.min(d, most) / h);
      if (d > most) { p[k] = was[k] + dx * most / d; p[k + 1] = was[k + 1] + dy * most / d; p[k + 2] = was[k + 2] + dz * most / d; }
    }
    // A pole keeps its length: from its hole in the snow, or else from where he pushes it, or from its middle.
    for (let c = Math.ceil(from / BAY) * BAY; c <= to; c += BAY) {
      const base = c * wide, holds = chain.holds[c - first] === 1; let j0 = holds ? 0 : -1;
      if (!holds) for (let j = 0; j < LEVELS; j++) if (ride[base + j * 3] === ride[base + j * 3] && (j0 < 0 || Math.abs(j - 2) < Math.abs(j0 - 2))) j0 = j;
      const pushed = !holds && j0 >= 0; if (j0 < 0) j0 = 2;
      for (let again = 0; j0 >= 0 && again < 3; again++) {
        for (let j = j0 + 1; j < LEVELS; j++) this.keep(base + j * 3, base + j * 3 - 3);
        for (let j = j0 - 1; j >= 0; j--) this.keep(base + j * 3, base + j * 3 + 3);
        if (!pushed) break;
        // Stiff as it is, it may now cut into him elsewhere: it goes on from there.
        for (let q = 0; q < wide; q++) this.lay[q] = p[base + q];
        this.push(now, old, radii, c, c, false); let far = .01; j0 = -1;
        for (let j = 0; j < LEVELS; j++) { const q = j * 3, d = Math.hypot(p[base + q] - this.lay[q], p[base + q + 1] - this.lay[q + 1], p[base + q + 2] - this.lay[q + 2]); if (d > far) { far = d; j0 = j; } }
      }
      // Two ways to lie on him are as good as each other: it does not go to and fro between them once he lies still.
      if (pushed && this.calm > 0) for (let q = base, slow = .85 * Math.min(1, this.calm / SETTLES); q < base + wide; q++) p[q] += (was[q] - p[q]) * slow;
    }
    for (let k = from * wide; k < (to + 1) * wide; k += 3) {
      const goes = ride[k] === ride[k], dx = goes ? ride[k] : p[k] - was[k], dy = goes ? ride[k + 1] : p[k + 1] - was[k + 1], dz = goes ? ride[k + 2] : p[k + 2] - was[k + 2], s = Math.min(1, most / (Math.sqrt(dx * dx + dy * dy + dz * dz) || 1)) / h;
      v[k] = dx * s; v[k + 1] = dy * s; v[k + 2] = dz * s;
    }
    return speed;
  }
  /** The column that the racer is beside: the net follows him from there. */
  private lead(now: Float64Array, from: number, to: number) {
    const { p } = this; let best = from, least = Infinity, x = 0, z = 0;
    for (let k = 0; k < now.length; k += 3) { x += now[k] * 3 / now.length; z += now[k + 2] * 3 / now.length; }
    for (let c = from; c <= to; c++) { const k = (c * LEVELS + LOW) * 3, d = (p[k] - x) ** 2 + (p[k + 2] - z) ** 2; if (d < least) { least = d; best = c; } }
    return best;
  }
  /** Out of the way of the racer. What stands at the height of a limb goes to its far side, whatever way he
   * came: a net is never behind him. What hangs over him lies on him. Past the ends of a limb, above it and
   * under it the push fades: a hard limit would let a point spring to and fro over it. */
  private push(now: Float64Array, old: Float64Array, radii: Float64Array, from: number, to: number, rub: boolean) {
    const { p, was, ride, hung: { out: ways } } = this, count = radii.length / 2; let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (let k = 0; k < now.length; k += 3) { x0 = Math.min(x0, now[k]); x1 = Math.max(x1, now[k]); z0 = Math.min(z0, now[k + 2]); z1 = Math.max(z1, now[k + 2]); }
    x0 -= BEHIND; x1 += BEHIND; z0 -= BEHIND; z1 += BEHIND;
    for (let c = from; c <= to; c++) {
      const ox = ways[c * 2], oz = ways[c * 2 + 1], tx = -oz, tz = ox;
      for (let j = 0; j < LEVELS; j++) {
        const k = (c * LEVELS + j) * 3; if (p[k] < x0 || p[k] > x1 || p[k + 2] < z0 || p[k + 2] > z1) continue;
        const along = p[k] * tx + p[k + 2] * tz, out = p[k] * ox + p[k + 2] * oz; let far = 0, by = -1, share = 0, lift = 0, on = 0;
        for (let q = 0; q < count; q++) {
          const m = q * 6, sa = now[m] * tx + now[m + 2] * tz, sb = now[m + 3] * tx + now[m + 5] * tz, ra = radii[q * 2] + ROUND, rb = radii[q * 2 + 1] + ROUND;
          if (along < Math.min(sa - ra, sb - rb) - FADES || along > Math.max(sa + ra, sb + rb) + FADES) continue;
          const oa = now[m] * ox + now[m + 2] * oz, ob = now[m + 3] * ox + now[m + 5] * oz;
          for (let e = 0; e < 3; e++) {
            const t = e === 0 ? Math.abs(sb - sa) > 1e-6 ? Math.max(0, Math.min(1, (along - sa) / (sb - sa))) : 0 : e - 1, r = ra + (rb - ra) * t, past = Math.abs(along - sa - (sb - sa) * t); if (past >= r + FADES) continue;
            const y = now[m + 1] + (now[m + 4] - now[m + 1]) * t, half = past < r ? Math.sqrt(r * r - past * past) : 0, above = p[k + 1] - y, o = oa + (ob - oa) * t;
            if (above > r * .6 && j > 1) {
              const aside = out - o, high = Math.abs(aside) < half ? Math.sqrt(half * half - aside * aside) - above : 0; if (high > lift) { lift = high; on = m; }
              if (above > r) continue;
            }
            const need = (o + half - out) * Math.min(1, (r + FADES - past) / FADES, above > 0 ? j > 1 ? (r - above) / (r * .4) : (r + HOOKS - above) / HOOKS : (r + HOOKS + above) / HOOKS);
            if (need > far) { far = need; by = q; share = t; }
          }
        }
        if (lift > 0) { p[k + 1] += lift; for (let e = 0; e < 3; e++) ride[k + e] = (now[on + e] - old[on + e] + now[on + 3 + e] - old[on + 3 + e]) / 2; }
        if (by < 0) continue;
        const m = by * 6, mx = (now[m] - old[m]) * (1 - share) + (now[m + 3] - old[m + 3]) * share, mz = (now[m + 2] - old[m + 2]) * (1 - share) + (now[m + 5] - old[m + 5]) * share;
        // It is light: it goes on with him, whatever pulls it back, and what was deep in him gets out little by little.
        far = Math.min(far, Math.max(0, was[k] * ox + was[k + 2] * oz + Math.max(0, mx * ox + mz * oz) + LEAVES * this.beat - out));
        ride[k] = mx; ride[k + 1] = 0; ride[k + 2] = mz; p[k] += ox * far; p[k + 2] += oz * far; if (!rub) continue;
        const slip = ((mx - p[k] + was[k]) * tx + (mz - p[k + 2] + was[k + 2]) * tz) * CATCH; p[k] += tx * slip; p[k + 2] += tz * slip;
      }
    }
  }
}
