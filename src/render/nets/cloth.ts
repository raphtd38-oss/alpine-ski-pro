import { BAY, NET_STEP, type NetRow } from "../../game/soft-net";

/* A stretch of safety net in the air, for the picture (docs/FILETS_SOUPLES.md): a sheet of points that hangs from
 * poles that bend and come out of the snow. The racer pushes it out of his way; what it does to him is reckoned
 * by the physics (src/game/soft-net.ts), on the same line. */

/** Height of a net (m), and its points one above the other. */
export const NET_TALL = 2, LEVELS = 5;
const UP = NET_TALL / (LEVELS - 1), G = 9.81;
/** Between two poles it sags by this much (m), and lies on the snow. It keeps this far off it (m). */
const SAG = .09, OFF = .03;
/** The poles are set leaning uphill (Barry's guide: about 10 degrees). */
const LEAN = Math.tan(10 * Math.PI / 180);
/** Its meshes and its hooks give this much before the ropes hold (share of the length), and how little that takes. */
const LOOSE = .05, EASE = .12;
/** Weight of a point of the net alone and of one on a pole, only their ratio counts. */
const NET_KG = .03, POLE_KG = .21;
/** Bending of a pole between two of its points (N/m): a tube of polycarbonate of 35 mm. */
const POLE_BENDS = 620;
/** How far the foot of a pole is dragged before it is out of the snow (m). */
const FREE = .7;
/** Air holds it back (1/s); friction on the snow and on the racer. */
const AIR = 1.6, SNOW = .5, CATCH = .5;
/** The net stays this far from the skin of the racer (m), its points being half a metre apart; it catches on what
 * passes this far above or below a point of it; how far behind him a net is still brought round to his far side. */
const ROUND = .1, HOOKS = .3, BEHIND = 2.5;

/** The way up of a net at each point of a row: it leans uphill along its line, less where that is level. */
function upAt(row: NetRow, ground: (x: number, z: number) => number, i: number, up: number[]) {
  const a = Math.max(0, i - 2), b = Math.min(row.x.length - 1, i + 2), dx = row.x[b] - row.x[a], dz = row.z[b] - row.z[a], l = Math.hypot(dx, dz) || 1;
  const climb = (ground(row.x[b], row.z[b]) - ground(row.x[a], row.z[a])) / l, lean = LEAN * Math.max(-1, Math.min(1, climb / .12)), s = 1 / Math.hypot(1, lean);
  up[0] = lean * dx / l * s; up[1] = s; up[2] = lean * dz / l * s;
}
/** Where the points of a net stand when nobody has touched it, column after column from the snow up. */
export function hangingNet(row: NetRow, ground: (x: number, z: number) => number, first: number, n: number) {
  const at = new Float64Array(n * LEVELS * 3), up = [0, 0, 0];
  for (let c = 0; c < n; c++) {
    const i = first + c, x = row.x[i], z = row.z[i], y = ground(x, z), u = i % BAY / BAY, drop = 4 * SAG * u * (1 - u); upAt(row, ground, i, up);
    for (let j = 0; j < LEVELS; j++) { const s = Math.max(OFF, j * UP - drop), k = (c * LEVELS + j) * 3; at[k] = x + up[0] * s; at[k + 1] = y + up[1] * s; at[k + 2] = z + up[2] * s; }
  }
  return at;
}

/** Round things that push the net: ends of each (a, b) in the world, and its radius at each end. */
export interface Limbs { from: Float64Array; to: Float64Array; radii: Float64Array }

export class NetCloth {
  p: Float64Array; private v: Float64Array; private was: Float64Array;
  /** What touches the racer goes with him: his way beside each point (m in a step), if any. */
  private ride: Float64Array;
  /** Lengths along and up at rest, feet of the poles, and whether they are still in the snow. */
  private long: Float64Array; private foot: Float64Array; private lean: Float64Array; holds: Uint8Array;
  /** Seconds since anything touched it, and greatest speed of a point (m/s). */
  quiet = 0; speed = 0;
  constructor(readonly row: NetRow, readonly first: number, readonly n: number, private ground: (x: number, z: number) => number) {
    this.p = hangingNet(row, ground, first, n); this.v = new Float64Array(this.p.length); this.was = this.p.slice(); this.ride = new Float64Array(this.p.length);
    this.long = new Float64Array(n * LEVELS); this.foot = new Float64Array(n * 3); this.lean = new Float64Array(n * 3);
    this.holds = Uint8Array.from({ length: n }, (_, c) => +((first + c) % BAY === 0));
    const up = [0, 0, 0];
    for (let c = 0; c < n; c++) {
      this.foot.set(this.p.subarray(c * LEVELS * 3, c * LEVELS * 3 + 3), c * 3); upAt(row, ground, first + c, up); this.lean.set(up, c * 3);
      if (c + 1 < n) for (let j = 0; j < LEVELS; j++) { const a = (c * LEVELS + j) * 3, b = a + LEVELS * 3; this.long[c * LEVELS + j] = Math.hypot(this.p[b] - this.p[a], this.p[b + 1] - this.p[a + 1], this.p[b + 2] - this.p[a + 2]); }
    }
  }
  /** Pulls two points together when they are further apart than `l`; the net eases a little first. */
  private tie(a: number, b: number, l: number, wa: number, wb: number, loose: number) {
    const p = this.p, dx = p[b] - p[a], dy = p[b + 1] - p[a + 1], dz = p[b + 2] - p[a + 2], d2 = dx * dx + dy * dy + dz * dz; if (d2 <= l * l) return;
    const d = Math.sqrt(d2), most = l * (1 + loose), s = (d > most ? d - most + EASE * loose * l : EASE * (d - l)) / (d * (wa + wb));
    p[a] += dx * s * wa; p[a + 1] += dy * s * wa; p[a + 2] += dz * s * wa; p[b] -= dx * s * wb; p[b + 1] -= dy * s * wb; p[b + 2] -= dz * s * wb;
  }
  /** `dt` seconds in steps of 1/240 s at most, the limbs on their way from one picture to the next. */
  step(dt: number, limbs?: Limbs) {
    const steps = Math.max(1, Math.ceil(dt * 240 - 1e-6)), h = dt / steps, count = limbs ? limbs.radii.length / 2 : 0, now = new Float64Array(count * 6), old = new Float64Array(count * 6);
    let touched = false;
    for (let s = 0; s < steps; s++) {
      if (limbs) for (let k = 0; k < now.length; k++) { const d = limbs.to[k] - limbs.from[k]; old[k] = limbs.from[k] + d * s / steps; now[k] = limbs.from[k] + d * (s + 1) / steps; }
      if (this.once(h, now, old, limbs?.radii)) touched = true;
    }
    this.quiet = touched ? 0 : this.quiet + dt;
  }
  private once(h: number, now: Float64Array, old: Float64Array, radii: Float64Array | undefined) {
    const { p, v, was, ride, n, row, first, holds, foot, lean, long, ground } = this, count = radii ? radii.length / 2 : 0, air = Math.exp(-AIR * h), W = 1 / NET_KG, WP = 1 / POLE_KG;
    was.set(p);
    for (let k = 0; k < p.length; k += 3) { v[k] *= air; v[k + 1] = v[k + 1] * air - G * h; v[k + 2] *= air; p[k] += v[k] * h; p[k + 1] += v[k + 1] * h; p[k + 2] += v[k + 2] * h; }
    const pole = (c: number) => (first + c) % BAY === 0, weight = (c: number, j: number) => c === 0 || c === n - 1 ? 0 : pole(c) ? j === 0 && holds[c] ? 0 : WP : W;
    // The column that the racer is beside: the net follows him from there.
    let lead = n >> 1; if (count) { let least = Infinity; const x = now[count * 6 - 6], z = now[count * 6 - 4]; for (let c = 0; c < n; c++) { const d = (p[c * LEVELS * 3 + 3] - x) ** 2 + (p[c * LEVELS * 3 + 5] - z) ** 2; if (d < least) { least = d; lead = c; } } }
    let touched = false; this.ride.fill(NaN);
    for (let round = 0; round < 3; round++) {
      if (radii) touched = this.push(now, old, radii, round === 2) || touched;
      const link = (c: number) => { for (let j = 0; j < LEVELS; j++) { const a = (c * LEVELS + j) * 3; this.tie(a, a + LEVELS * 3, long[c * LEVELS + j], weight(c, j), weight(c + 1, j), LOOSE); } };
      for (let c = Math.max(0, Math.min(n - 2, lead)); c < n - 1; c++) link(c);
      for (let c = Math.min(n - 2, lead - 1); c >= 0; c--) link(c);
      for (let c = 1; c < n - 1; c++) {
        const base = c * LEVELS * 3;
        if (!pole(c)) { for (let j = 0; j + 1 < LEVELS; j++) this.tie(base + j * 3, base + j * 3 + 3, UP, W, W, 0); continue; }
        if (holds[c]) { p[base] = foot[c * 3]; p[base + 1] = foot[c * 3 + 1]; p[base + 2] = foot[c * 3 + 2]; }
        // Bending, as of an elastic rod: from the hole in the snow to the first point, then over each three of them.
        const soft = 3 / (POLE_BENDS * h * h);
        if (holds[c]) for (let q = 0; q < 3; q++) p[base + 3 + q] -= (p[base + 3 + q] - foot[c * 3 + q] - lean[c * 3 + q] * (UP - OFF)) * WP / (WP + soft);
        for (let k = base + 3; k < base + (LEVELS - 1) * 3; k++) { const bend = (p[k - 3] - 2 * p[k] + p[k + 3]) * WP / (6 * WP + soft); p[k - 3] -= bend; p[k] += 2 * bend; p[k + 3] -= bend; }
        for (let j = holds[c] ? 2 : 1; j < LEVELS; j++) {
          const k = base + j * 3, l = j === 1 ? UP - OFF : UP, dx = p[k] - p[k - 3], dy = p[k + 1] - p[k - 2], dz = p[k + 2] - p[k - 1], d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1, s = (d - l) / d, down = .5;
          p[k - 3] += dx * s * down; p[k - 2] += dy * s * down; p[k - 1] += dz * s * down; p[k] -= dx * s * (1 - down); p[k + 1] -= dy * s * (1 - down); p[k + 2] -= dz * s * (1 - down);
        }
      }
    }
    if (radii) this.push(now, old, radii, false);
    // The ends of the stretch hang from the rest of the net, that stands still.
    for (const c of [0, n - 1]) for (let k = c * LEVELS * 3; k < (c + 1) * LEVELS * 3; k++) { p[k] = was[k]; v[k] = 0; }
    let speed = 0;
    for (let c = 1; c < n - 1; c++) {
      const base = c * LEVELS * 3;
      for (let j = 0; j < LEVELS; j++) {
        const k = base + j * 3, low = ground(p[k], p[k + 2]) + OFF, under = low - p[k + 1];
        if (under > 0) {
          p[k + 1] = low; const dx = p[k] - was[k], dz = p[k + 2] - was[k + 2], d = Math.hypot(dx, dz), s = d > 1e-9 ? Math.max(0, 1 - SNOW * (G * h * h + .1 * under) / d) : 0;
          p[k] = was[k] + dx * s; p[k + 2] = was[k + 2] + dz * s;
        }
        if (ride[k] === ride[k]) { v[k] = ride[k] / h; v[k + 1] = ride[k + 1] / h; v[k + 2] = ride[k + 2] / h; }
        else { v[k] = (p[k] - was[k]) / h; v[k + 1] = (p[k + 1] - was[k + 1]) / h; v[k + 2] = (p[k + 2] - was[k + 2]) / h; }
        const fast = Math.sqrt(v[k] * v[k] + v[k + 1] * v[k + 1] + v[k + 2] * v[k + 2]); if (fast > 30) { v[k] *= 30 / fast; v[k + 1] *= 30 / fast; v[k + 2] *= 30 / fast; } speed = Math.max(speed, fast);
      }
      if (!holds[c]) continue;
      // Laid flat and pulled further, its foot comes along.
      const k = base + 3, f = c * 3, dx = p[k] - foot[f], dy = p[k + 1] - foot[f + 1], dz = p[k + 2] - foot[f + 2], d = Math.sqrt(dx * dx + dy * dy + dz * dz), far = d - UP - .01; if (far <= 0) continue;
      foot[f] += dx * far / d; foot[f + 2] += dz * far / d; foot[f + 1] = ground(foot[f], foot[f + 2]) + OFF;
      if (Math.hypot(foot[f] - row.x[first + c], foot[f + 2] - row.z[first + c]) > FREE) holds[c] = 0;
    }
    this.speed = speed;
    return touched;
  }
  /** Out of the way of the racer. What stands at the height of a limb goes to its far side, whatever way he
   * came: a net is never behind him. What hangs over him lies on him. */
  private push(now: Float64Array, old: Float64Array, radii: Float64Array, rub: boolean) {
    const { p, was, ride, n, row, first } = this, count = radii.length / 2; let touched = false, x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (let k = 0; k < now.length; k += 3) { x0 = Math.min(x0, now[k]); x1 = Math.max(x1, now[k]); z0 = Math.min(z0, now[k + 2]); z1 = Math.max(z1, now[k + 2]); }
    x0 -= BEHIND; x1 += BEHIND; z0 -= BEHIND; z1 += BEHIND;
    for (let c = 1; c < n - 1; c++) {
      const i = first + c, a = Math.max(0, i - 1), b = Math.min(row.x.length - 1, i + 1), dx = row.x[b] - row.x[a], dz = row.z[b] - row.z[a], l = Math.hypot(dx, dz) || 1, tx = dx / l, tz = dz / l, ox = row.side * tz, oz = -row.side * tx;
      for (let j = 0; j < LEVELS; j++) {
        const k = (c * LEVELS + j) * 3; if (p[k] < x0 || p[k] > x1 || p[k + 2] < z0 || p[k + 2] > z1) continue;
        const along = p[k] * tx + p[k + 2] * tz; let out = p[k] * ox + p[k + 2] * oz, to = out, by = -1, share = 0, lift = 0, on = 0;
        for (let q = 0; q < count; q++) {
          const m = q * 6, sa = now[m] * tx + now[m + 2] * tz, sb = now[m + 3] * tx + now[m + 5] * tz, ra = radii[q * 2] + ROUND, rb = radii[q * 2 + 1] + ROUND;
          if (along < Math.min(sa - ra, sb - rb) || along > Math.max(sa + ra, sb + rb)) continue;
          const oa = now[m] * ox + now[m + 2] * oz, ob = now[m + 3] * ox + now[m + 5] * oz;
          for (let e = 0; e < 3; e++) {
            const t = e === 0 ? Math.abs(sb - sa) > 1e-6 ? Math.max(0, Math.min(1, (along - sa) / (sb - sa))) : 0 : e - 1, r = ra + (rb - ra) * t, off = along - sa - (sb - sa) * t; if (Math.abs(off) >= r) continue;
            const y = now[m + 1] + (now[m + 4] - now[m + 1]) * t, half = Math.sqrt(r * r - off * off), above = p[k + 1] - y, o = oa + (ob - oa) * t;
            // Hangs over him: it lies on his back.
            if (above > r + HOOKS) continue;
            if (above > r * .6 && j > 1) { const aside = out - o; const high = Math.abs(aside) < half ? Math.sqrt(half * half - aside * aside) - above : 0; if (high > lift) { lift = high; on = m; } continue; }
            if (above < -r - HOOKS || o + half <= to) continue;
            to = o + half; by = q; share = t;
          }
        }
        if (lift > 0) { p[k + 1] += lift; touched = true; for (let e = 0; e < 3; e++) ride[k + e] = (now[on + e] - old[on + e] + now[on + 3 + e] - old[on + 3 + e]) / 2; }
        if (by < 0) continue;
        const m = by * 6, mx = (now[m] - old[m]) * (1 - share) + (now[m + 3] - old[m + 3]) * share, mz = (now[m + 2] - old[m + 2]) * (1 - share) + (now[m + 5] - old[m + 5]) * share;
        // It is light: it takes the speed that he has there, however deep in him it was.
        ride[k] = mx; ride[k + 1] = 0; ride[k + 2] = mz; touched = true; p[k] += ox * (to - out); p[k + 2] += oz * (to - out); if (!rub) continue;
        const slip = ((mx - p[k] + was[k]) * tx + (mz - p[k + 2] + was[k + 2]) * tz) * CATCH; p[k] += tx * slip; p[k + 2] += tz * slip;
      }
    }
    return touched;
  }
}
