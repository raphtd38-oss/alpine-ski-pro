import { courseCenterX, courseNet, courseNetLine, courseNetX, terrainHeight } from "./course";
import { FUNNEL_M, safetyNet } from "./finish-compound";
import { biarcLine } from "./racing-line";
import { measuredRacingPath } from "./race-spline";
import type { Course, Discipline } from "./types";

/* The safety nets give way (docs/FILETS_SOUPLES.md). Seen from above each row is a string of light points, held by
 * poles that bend, then lie down, then come out of the snow. It slows a racer by what it takes to pull it along. */

/** Metres between two points of a net, how many of them make one bay between two poles, and metres between two rows. */
export const NET_STEP = .475, BAY = 4, ROWS_APART = 2;
const G = 9.81;
/** Netting and its ropes: mass (kg/m), pull that makes it twice as long (N), and how loose it hangs. */
const NETTING = .25, STRETCH = 12000, SLACK = .06;
/** A pole: mass (kg), push that bends it by one metre (N), how far it bends before its foot gives (m), and how far
 * the foot is dragged before it comes out of the snow (m). */
const POLE = .9, BENDS = 240, FOLDS = .55, OUT = 1.5;
/** Friction of the net on the racer, whose skis and boots it catches, and on the snow. */
export const CATCHES = .6;
const DRAGS = .4;
/** Push of the net on a racer who is pressed one metre deep into its meshes (N). */
const MESHES = 15000;

/** Where the points of a row stand when nobody touches it, the uphill end first, and the length of the net between
 * them. A pole stands at every fourth. */
export interface NetRow { readonly side: number; readonly out: number; readonly x: Float64Array; readonly z: Float64Array; readonly long: Float64Array }
/** A stretch of a row as it hangs now: its first point, places, speeds, feet of the poles and whether they hold. */
export interface PushedNet { row: number; first: number; x: Float64Array; z: Float64Array; vx: Float64Array; vz: Float64Array; ax: Float64Array; az: Float64Array; holds: Uint8Array }
/** A round thing that pushes a net from the side of the piste. */
export interface Pusher { x: number; z: number; vx: number; vz: number; r: number }

/** Mean speed over the snow in each discipline (m/s): that of the racer of the game (docs/VRAIS_VIRAGES.md). */
const PACE: Record<Discipline, number> = { SL: 9.7, GS: 18.3, SG: 25.3, DH: 29.2 };
/** Speeds into the net (m/s) from which a second and a third row stand behind the first. */
const TWO_ROWS = 7, THREE_ROWS = 12;
/** How a fallen racer slows on the way (m/s²), and how far his way can stray from the line of the race (rad). */
const SLOWS = 2, STRAYS = .2;
/** Metres of net that must stand above and below the place that he runs into: he pulls it along with him. */
const ABOVE = 40, BELOW = 20;

/** Speed (m/s) at which who falls on the line of the race runs into each point of a row of nets. */
function threats(course: Course, rows: readonly NetRow[]) {
  const into = rows.map(row => new Float64Array(row.x.length)), line = biarcLine(measuredRacingPath(course.gates, course.length)).samples, pace = PACE[course.id as Discipline];
  for (let k = 0; k < line.length; k += 8) for (const stray of [-STRAYS, 0, STRAYS]) {
    const heading = line[k].heading + stray, dx = Math.sin(heading), dz = Math.cos(heading), most = pace * pace / (2 * SLOWS);
    let { x, z } = line[k], far = 0, net = courseNet(x, z, course);
    while (net.edge < -.05 && far < most) { const on = Math.max(.1, -net.edge); x += dx * on; z += dz * on; far += on; net = courseNet(x, z, course); }
    if (far >= most || z > course.length - FUNNEL_M) continue;
    const row = rows.findIndex(r => r.side === net.side), at = nearestPoint(rows[row], x, z);
    into[row][at] = Math.max(into[row][at], Math.sqrt(pace * pace - 2 * SLOWS * far) * (dx * net.nx + dz * net.nz));
  }
  const above = Math.round(ABOVE / NET_STEP), below = Math.round(BELOW / NET_STEP);
  return into.map(at => at.map((_, i) => { let most = 0; for (let j = Math.max(0, i - below); j <= Math.min(at.length - 1, i + above); j++) most = Math.max(most, at[j]); return most; }));
}

/** Ground that nobody may be let slide into (slope, and change of slope over a metre): a rock face, a ditch, a drop. */
const STEEP = 1, CREASE = .7;
/** How far a racer can go behind the first net before he meets such ground (m), metre by metre down the course: his
 * limbs reach that much further than he does, and no net holds with less room than that. */
const LIMBS = 1.2, LEAST_ROOM = 2;
function roomBehind({ side, x, z }: NetRow, course: Course) {
  const room = new Float32Array(Math.ceil(course.length) + 2).fill(NET_LANE);
  for (let i = 2; i + 2 < x.length; i += 2) {
    const dx = x[i + 2] - x[i - 2], dz = z[i + 2] - z[i - 2], long = Math.hypot(dx, dz), nx = side * dz / long, nz = -side * dx / long, at = Math.round(z[i]);
    const slopes = Array.from({ length: NET_LANE + LIMBS + 2 }, (_, d) => terrainHeight(x[i] + nx * d, z[i] + nz * d, course)).map((h, d, all) => all[d + 1] - h);
    const free = slopes.findIndex((g, d) => Math.abs(g) > STEEP || Math.abs(slopes[d + 1] - g) > CREASE);
    if (free >= 0 && room[at] !== undefined) room[at] = Math.min(room[at], Math.max(LEAST_ROOM, free - LIMBS));
  }
  // It narrows and widens slowly along the way.
  for (let i = 1; i < room.length; i++) room[i] = Math.min(room[i], room[i - 1] + .3);
  for (let i = room.length - 2; i >= 0; i--) room[i] = Math.min(room[i], room[i + 1] + .3);
  return room;
}

const rowsOf = new WeakMap<Course, { corridor: unknown; length: number; rows: NetRow[]; room: Float32Array[] }>();
/** The rows of nets of a course: one all along each side of the piste, and one or two more behind it where who
 * falls would run into it fast. */
export const netRows = (course: Course): NetRow[] => hang(course).rows;
function hang(course: Course) {
  const known = rowsOf.get(course);
  if (known && known.corridor === course.corridor && known.length === course.length) return known;
  const end = course.length - FUNNEL_M, row = (side: number, out: number, from: number, to: number): NetRow => {
    const line = course.corridor ? courseNetLine(course, side, from, to, NET_STEP, out)
      : Array.from({ length: Math.ceil((to - from) / NET_STEP) }, (_, i) => [courseCenterX(from + i * NET_STEP, course) + side * (courseNetX(from + i * NET_STEP, side, course) + out), from + i * NET_STEP]);
    const x = Float64Array.from(line, p => p[0]), z = Float64Array.from(line, p => p[1]);
    return { side, out, x, z, long: x.map((v, i) => i + 1 < x.length ? Math.hypot(x[i + 1] - v, z[i + 1] - z[i]) * (1 + SLACK) : 0) };
  };
  const rows = [-1, 1].map(side => row(side, 0, 0, end));
  for (const [k, into] of threats(course, rows).entries()) for (const [n, from] of [TWO_ROWS, THREE_ROWS].entries())
    for (let i = 0; i < into.length; i++) if (into[i] >= from) {
      let last = i; while (last + 1 < into.length && into[last + 1] >= from) last++;
      if (rows[k].z[last] > rows[k].z[i] + 5) rows.push(row(rows[k].side, (n + 1) * ROWS_APART, rows[k].z[i], rows[k].z[last]));
      i = last;
    }
  const hung = { corridor: course.corridor, length: course.length, rows, room: rows.slice(0, 2).map(row => roomBehind(row, course)) };
  rowsOf.set(course, hung);
  return hung;
}

/** A stretch of a row that nobody has touched yet, from point `from` to point `to`. */
export function restingNet(row: NetRow, index: number, from: number, to: number): PushedNet {
  const first = Math.max(0, from), last = Math.min(row.x.length, to + 1), n = last - first;
  return { row: index, first, x: row.x.slice(first, last), z: row.z.slice(first, last), vx: new Float64Array(n), vz: new Float64Array(n), ax: row.x.slice(first, last), az: row.z.slice(first, last),
    holds: Uint8Array.from({ length: n }, (_, i) => +((i + first) % BAY === 0)) };
}

/** Point of a row that lies nearest to (x, z). */
export function nearestPoint(row: { x: Float64Array; z: Float64Array }, x: number, z: number) {
  let best = 0, least = Infinity;
  for (let i = 0; i < row.x.length; i++) { const dx = row.x[i] - x, dz = row.z[i] - z, d = dx * dx + dz * dz; if (d < least) { least = d; best = i; } }
  return best;
}

let size = 0, fx: Float64Array, fz: Float64Array, x0: Float64Array, z0: Float64Array, A: Float64Array, E: Float64Array, R: Float64Array, C: Float64Array, D: Float64Array;
function room(n: number) {
  if (n <= size) return;
  size = n; fx = new Float64Array(n); fz = new Float64Array(n); x0 = new Float64Array(n); z0 = new Float64Array(n);
  A = new Float64Array(3 * n); E = new Float64Array(4 * n); R = new Float64Array(2 * n); C = new Float64Array(4 * n); D = new Float64Array(4 * n);
}

/** One step of `h` seconds: the net and a racer of `mass` kg together, by three rounds of Newton's method on the
 * equations of the end of the step (a long string of light points with a heavy man in it comes apart otherwise).
 * `p` is where he would be without the net; he comes back where it lets him be. Without a mass he goes his way. */
export function pushNet(net: PushedNet, row: NetRow, p: Pusher, mass: number, h: number, pushers: readonly Pusher[] = [p]) {
  const { x, z, vx, vz, ax, az, holds, first } = net, n = x.length, side = row.side, k = STRETCH / NET_STEP, bx = p.x, bz = p.z; room(n);
  let push = 0;
  for (let i = 0; i < n; i++) { x0[i] = x[i]; z0[i] = z[i]; x[i] = fx[i] = x[i] + h * vx[i]; z[i] = fz[i] = z[i] + h * vz[i]; }
  for (let round = 0; round < 3; round++) {
    A.fill(0, 0, 3 * n); E.fill(0, 0, 4 * n); R.fill(0, 0, 2 * n); C.fill(0, 0, 4 * n); push = 0;
    let ma = mass / (h * h), mb = 0, mc = ma, rx = -ma * (p.x - bx), rz = -ma * (p.z - bz);
    for (let i = 0; i < n; i++) {
      const kg = NETTING * NET_STEP + ((i + first) % BAY ? 0 : POLE), m = kg / (h * h), v = Math.hypot(x[i] - x0[i], z[i] - z0[i]) / h;
      const drag = DRAGS * kg * G / Math.max(v, .2) / h, spring = holds[i] ? BENDS : 0;
      A[3 * i] = A[3 * i + 2] = m + drag + spring;
      R[2 * i] = -m * (x[i] - fx[i]) - drag * (x[i] - x0[i]) - spring * (x[i] - ax[i]);
      R[2 * i + 1] = -m * (z[i] - fz[i]) - drag * (z[i] - z0[i]) - spring * (z[i] - az[i]);
    }
    for (let i = 0; i + 1 < n; i++) {
      const dx = x[i + 1] - x[i], dz = z[i + 1] - z[i], l = Math.sqrt(dx * dx + dz * dz), long = row.long[i + first]; if (l <= long) continue;
      const ux = dx / l, uz = dz / l, pull = k * (l - long), s = 1 - long / l, a = k * (ux * ux + s * uz * uz), b = k * (1 - s) * ux * uz, c = k * (uz * uz + s * ux * ux);
      A[3 * i] += a; A[3 * i + 1] += b; A[3 * i + 2] += c; A[3 * i + 3] += a; A[3 * i + 4] += b; A[3 * i + 5] += c;
      E[4 * i] -= a; E[4 * i + 1] -= b; E[4 * i + 2] -= b; E[4 * i + 3] -= c;
      R[2 * i] += pull * ux; R[2 * i + 1] += pull * uz; R[2 * i + 2] -= pull * ux; R[2 * i + 3] -= pull * uz;
    }
    for (const q of pushers) {
      let before = 0;
      for (let i = 0; i + 1 < n; i++) {
        if (Math.abs(x[i] - q.x) > 3.5 || Math.abs(z[i] - q.z) > 3.5) { before = 0; continue; }
        const dx = x[i + 1] - x[i], dz = z[i + 1] - z[i], ll = dx * dx + dz * dz, u = ((q.x - x[i]) * dx + (q.z - z[i]) * dz) / ll;
        // Beside this bit of the net, or before a corner of it that points at him.
        const at = u >= 0 && u < 1 ? u : u < 0 && before >= 1 ? 0 : -1; before = u; if (at < 0) continue;
        const l = Math.sqrt(ll); let ox = side * dz / l, oz = -side * dx / l;
        if (u < 0) { const cx = x[i] - q.x, cz = z[i] - q.z, d = Math.sqrt(cx * cx + cz * cz), s = Math.sign(cx * ox + cz * oz) || 1; if (d > 1e-6) { ox = s * cx / d; oz = s * cz / d; } }
        const w0 = 1 - at, w1 = at, deep = q.r - ((x[i] - q.x) * ox + (z[i] - q.z) * oz); if (deep <= 0 || deep > q.r + 3) continue;
        const force = MESHES * deep, tx = -oz, tz = ox, own = q === p; push += force;
        // Friction along the net, from the speed at which it runs past him.
        const slipX = (w0 * (x[i] - x0[i]) + w1 * (x[i + 1] - x0[i + 1])) / h - q.vx - (own ? (q.x - bx) / h : 0), slipZ = (w0 * (z[i] - z0[i]) + w1 * (z[i + 1] - z0[i + 1])) / h - q.vz - (own ? (q.z - bz) / h : 0);
        const slip = slipX * tx + slipZ * tz, rub = CATCHES * force / Math.max(Math.abs(slip), .3), kt = rub / h;
        const a = MESHES * ox * ox + kt * tx * tx, b = MESHES * ox * oz + kt * tx * tz, c = MESHES * oz * oz + kt * tz * tz, gx = force * ox - rub * slip * tx, gz = force * oz - rub * slip * tz, w = w0 * w1;
        A[3 * i] += w0 * w0 * a; A[3 * i + 1] += w0 * w0 * b; A[3 * i + 2] += w0 * w0 * c; A[3 * i + 3] += w1 * w1 * a; A[3 * i + 4] += w1 * w1 * b; A[3 * i + 5] += w1 * w1 * c;
        E[4 * i] += w * a; E[4 * i + 1] += w * b; E[4 * i + 2] += w * b; E[4 * i + 3] += w * c;
        R[2 * i] += w0 * gx; R[2 * i + 1] += w0 * gz; R[2 * i + 2] += w1 * gx; R[2 * i + 3] += w1 * gz;
        if (!own || !mass) continue;
        ma += a; mb += b; mc += c; rx -= gx; rz -= gz;
        C[4 * i] -= w0 * a; C[4 * i + 1] -= w0 * b; C[4 * i + 2] -= w0 * b; C[4 * i + 3] -= w0 * c; C[4 * i + 4] -= w1 * a; C[4 * i + 5] -= w1 * b; C[4 * i + 6] -= w1 * b; C[4 * i + 7] -= w1 * c;
      }
    }
    // Down the string and back up again, each point by the next, then the racer from what is left of his own two equations.
    for (let i = 0; i < n; i++) {
      const a = A[3 * i], b = A[3 * i + 1], c = A[3 * i + 2], det = a * c - b * b, ia = c / det, ib = -b / det, ic = a / det;
      A[3 * i] = ia; A[3 * i + 1] = ib; A[3 * i + 2] = ic;
      const c0 = C[4 * i], c1 = C[4 * i + 1], c2 = C[4 * i + 2], c3 = C[4 * i + 3], r0 = R[2 * i], r1 = R[2 * i + 1];
      if (c0 || c1 || c2 || c3) {
        const u1 = c0 * ia + c2 * ib, u2 = c0 * ib + c2 * ic, w1 = c1 * ia + c3 * ib, w2 = c1 * ib + c3 * ic;
        ma -= u1 * c0 + u2 * c2; mb -= u1 * c1 + u2 * c3; mc -= w1 * c1 + w2 * c3; rx -= u1 * r0 + u2 * r1; rz -= w1 * r0 + w2 * r1;
      }
      if (i + 1 === n) break;
      const e = E[4 * i], f = E[4 * i + 1], g = E[4 * i + 2], d = E[4 * i + 3], p0 = e * ia + g * ib, q0 = e * ib + g * ic, r2 = f * ia + d * ib, s0 = f * ib + d * ic;
      A[3 * i + 3] -= p0 * e + q0 * g; A[3 * i + 4] -= p0 * f + q0 * d; A[3 * i + 5] -= r2 * f + s0 * d;
      R[2 * i + 2] -= p0 * r0 + q0 * r1; R[2 * i + 3] -= r2 * r0 + s0 * r1;
      C[4 * i + 4] -= p0 * c0 + q0 * c2; C[4 * i + 5] -= p0 * c1 + q0 * c3; C[4 * i + 6] -= r2 * c0 + s0 * c2; C[4 * i + 7] -= r2 * c1 + s0 * c3;
    }
    let cx = 0, cz = 0, y0 = 0, y1 = 0;
    if (mass) { const det = ma * mc - mb * mb; cx = (mc * rx - mb * rz) / det; cz = (ma * rz - mb * rx) / det; p.x += cx; p.z += cz; }
    for (let i = n - 1; i >= 0; i--) {
      const r0 = R[2 * i] - C[4 * i] * cx - C[4 * i + 1] * cz - E[4 * i] * y0 - E[4 * i + 1] * y1, r1 = R[2 * i + 1] - C[4 * i + 2] * cx - C[4 * i + 3] * cz - E[4 * i + 2] * y0 - E[4 * i + 3] * y1;
      y0 = A[3 * i] * r0 + A[3 * i + 1] * r1; y1 = A[3 * i + 1] * r0 + A[3 * i + 2] * r1; x[i] += y0; z[i] += y1;
    }
  }
  for (let i = 0; i < n; i++) {
    vx[i] = (x[i] - x0[i]) / h; vz[i] = (z[i] - z0[i]) / h; if (!holds[i]) continue;
    const dx = x[i] - ax[i], dz = z[i] - az[i], d = Math.sqrt(dx * dx + dz * dz); if (d <= FOLDS) continue;
    ax[i] += dx * (1 - FOLDS / d); az[i] += dz * (1 - FOLDS / d);
    if (Math.hypot(ax[i] - row.x[first + i], az[i] - row.z[first + i]) > OUT) holds[i] = 0;
  }
  if (mass) { p.vx += (p.x - bx) / h; p.vz += (p.z - bz) / h; }
  return push;
}

/** Points of net on either side of the racer that are worked out, how near to an end of them he may come, and how near
 * what he pulls out behind him: the pull runs up the net much faster than he goes. */
const REACH = Math.round(60 / NET_STEP), MARGIN = Math.round(30 / NET_STEP), PULLED = Math.round(6 / NET_STEP);
/** The stretch of a row around a racer at (x, z), as it hangs: a new one, or that one made longer where he or what he moves comes near its end. */
export function netAround(net: PushedNet | undefined, row: NetRow, index: number, x: number, z: number): PushedNet {
  if (!net) { const at = nearestPoint(row, x, z); return restingNet(row, index, at - REACH, at + REACH); }
  const at = net.first + nearestPoint(net, x, z), last = net.first + net.x.length - 1, moved = (i: number) => Math.abs(net.x[i - net.first] - row.x[i]) + Math.abs(net.z[i - net.first] - row.z[i]) > .01;
  const from = at < net.first + MARGIN || moved(net.first + PULLED) ? Math.max(0, net.first - REACH) : net.first;
  const to = at > last - MARGIN || moved(last - PULLED) ? Math.min(row.x.length - 1, last + REACH) : last;
  if (from === net.first && to === last) return net;
  const longer = restingNet(row, index, from, to), skip = net.first - from;
  for (const key of ["x", "z", "vx", "vz", "ax", "az", "holds"] as const) longer[key].set(net[key], skip);
  return longer;
}
/** Further behind an untouched row than this in one step nobody has gone through it (m). */
export const FLOWN = 1;
/** The nets that a racer runs into, and what they do to him. `nets` keeps the stretches that he has pushed. Who flies
 * higher than they stand runs into no other, but who has gone past the line of one is caught in it and takes it along. */
export function holdInNets(nets: PushedNet[], p: Pusher, mass: number, course: Course, h: number, flies = false) {
  const rows = netRows(course), { edge, side } = safetyNet(p.x, p.z, course); let push = 0;
  rows.forEach((row, index) => {
    if (row.side !== side) return;
    const at = nets.findIndex(n => n.row === index);
    // Who comes to stand behind a row, over it or round its end, does not push it.
    if (at < 0 && (flies || edge + p.r < row.out - .3 || edge > row.out + FLOWN || p.z < row.z[0] || p.z > row.z[row.z.length - 1])) return;
    const net = netAround(nets[at], row, index, p.x, p.z); if (at < 0) nets.push(net); else nets[at] = net;
    push += flies && edge <= row.out ? pushNet(net, row, p, 0, h, []) : pushNet(net, row, p, mass, h);
  });
  return push;
}

/** Radius of a racer against a net, how near to it he is reckoned with, how high a net stands, and how deep in it
 * nobody stays on his skis (m). */
export const NET_BODY = .45, NET_NEAR = 2.5, NET_HIGH = 2, NET_TANGLE = 1.5;
/** Width of the lane behind the first net where nothing stands (m). */
export const NET_LANE = 8;
/** How far past the line of the first net a racer can come: the width of the lane, or on that side less of it where a
 * rock face or a ditch lies there. Towards the finish the nets lead to the padded fence, that holds him .7 m before it. */
export function netGive(z: number, course: Course, side = 0) {
  const room = side ? hang(course).room[side < 0 ? 0 : 1] : undefined, at = Math.max(0, Math.min(course.length - 1, z)), i = Math.floor(at);
  return -.7 + ((room ? room[i] + (room[i + 1] - room[i]) * (at - i) : NET_LANE) + .7) * Math.max(0, Math.min(1, (course.length - FUNNEL_M - 5 - z) / 40));
}
/** The end of the lane stops who gets that far, with no more than this (m/s²). */
const LANE_STOPS = 150;
/** What the end of the lane does to a racer with `left` metres before him, (nx, nz) being the way out: he goes no
 * faster toward it than it can stop him, and slides along it as along a net. */
export function stopInLane(p: { vx: number; vz: number }, nx: number, nz: number, left: number) {
  const over = p.vx * nx + p.vz * nz - Math.sqrt(2 * LANE_STOPS * Math.max(0, left));
  if (over <= 0) return 0;
  p.vx -= nx * over; p.vz -= nz * over;
  const along = p.vz * nx - p.vx * nz, less = Math.sign(along) * Math.min(Math.abs(along), CATCHES * over);
  p.vx += nz * less; p.vz -= nx * less;
  return over;
}
