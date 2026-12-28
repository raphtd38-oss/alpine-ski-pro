/* A gate pole as it is struck: a tube on a sprung joint at the level of the
 * snow. It whips when something hits it, lies down on the piste under the racer
 * and rises behind him (docs/PIQUETS.md).
 *
 * It is worked out from what is drawn, picture after picture: a pole cannot go
 * through the racer that is seen, in a race as in its replay. Frame of the pair
 * of poles: x along the gate, y up, z down the course, in metres. No engine type
 * here, so that whole runs can be checked in Node. */

/** Length over the snow (m), radius (m) and mass (kg/m) of the poles: 1.80 m at
 * least, 29 to 32 mm across, 300 g/m at most (FIS Specifications for Flex
 * Poles, 2020, 4.3). */
export const POLE_LENGTH = 1.8, POLE_RADIUS = .0155;
const LINEAR_MASS = .3;
/** Length that bends at the snow (m): 300 mm at most (4.3.5). */
export const JOINT = .2;
/** From the middle of the joint, about which the shaft turns, to its tip (m). */
export const ARM = POLE_LENGTH - JOINT / 2;
/** What the joint does, by our own reckoning, as no measured value was found
 * (N·m, rad, N·m/rad): it holds the pole upright in the wind, then yields, so
 * that a hand lays it down. The pole goes down freely and is held back when it
 * rises (N·m·s/rad): a brake that patent EP 0 077 313 gives it, because poles
 * that sprang back at once threw racers off balance. */
const HOLD = 10, YIELD = .1, SPRING = 5, FALLING = .5, RISING = 3.5;
/** Bending stiffness of the tube (N·m²): polycarbonate, 31 mm across, 3 mm
 * thick. Published models of such poles take 20 to 80. */
const RIGIDITY = 55;

const INERTIA = LINEAR_MASS * ARM ** 3 / 3, WEIGHT = LINEAR_MASS * ARM * 9.81 * ARM / 2;
/** First bend of a tube hinged at one end and free at the other: its shape for a
 * share u of the arm, its mass, and how fast it beats (rad/s). */
const BETA = 3.926602, TAIL = Math.sin(BETA) / Math.sinh(BETA);
export const bowShape = (u: number) => u <= 0 ? 0 : Math.sin(BETA * u) + TAIL * Math.sinh(BETA * u);
const BOW_MASS = LINEAR_MASS * ARM * Array.from({ length: 200 }, (_, k) => bowShape((k + .5) / 200) ** 2 / 200).reduce((a, b) => a + b);
const BOW_RATE = BETA ** 2 * Math.sqrt(RIGIDITY / (LINEAR_MASS * ARM ** 4)), BOW_DAMPING = .08;
/** A tube bent this far (m) is twice as hard to bend: it does not get longer. */
const BOW_LIMIT = .25;
/** Slope of that bend at the joint (1/m): the spring bends the tube it lifts. */
const BOW_SLOPE = BETA * (1 + TAIL) / ARM;

/** Nothing pushes the shaft lower than this (m along it): there it is the joint. */
const LOWEST = JOINT * .75;
/** Push that runs along the shaft more than this does not turn it (sine²). */
const ALONG = .04;
/** Most that one contact turns the shaft out of what it meets (rad). */
const FARTHEST = .3;

export type Snow = (x: number, z: number) => number;

export class HingedPole {
  /** Where the shaft points over its joint, and how fast that turns (1/s). */
  readonly way = [0, 1, 0];
  readonly turn = [0, 0, 0];
  /** Bow of the shaft, across it (m), and its speed (m/s). */
  readonly bow = [0, 0, 0];
  readonly whip = [0, 0, 0];
  /** End of the joint, where the straight part of the shaft begins. */
  private readonly end = [0, 0, 0];
  private angle = 0;
  private blow = 0;
  /** How high along the shaft the last thing met it (m). */
  touched = 0;
  /** What the racer has given it since it was last cleared (N·s). */
  readonly given = [0, 0, 0];

  constructor(readonly foot: readonly [number, number, number], private readonly snow: Snow) { this.settle(); }

  /** Angle from the upright (rad). */
  get tilt() { return this.angle; }
  get still() {
    const { turn: t, bow: b, whip: w } = this;
    return this.angle < .0015 && Math.hypot(t[0], t[1], t[2]) < .01 && Math.hypot(b[0], b[1], b[2]) < .0005 && Math.hypot(w[0], w[1], w[2]) < .02;
  }
  reset() {
    for (const v of [this.way, this.turn, this.bow, this.whip, this.given]) v.fill(0);
    this.way[1] = 1; this.settle();
  }

  /** Point of the shaft `a` metres from the snow along it. */
  at(a: number, out: number[] = [0, 0, 0]) {
    const { way: d, bow: b, foot: f, angle } = this, s = Math.hypot(d[0], d[2]), bend = bowShape((a - JOINT / 2) / ARM);
    const bent = Math.min(a, JOINT), rest = Math.max(0, a - JOINT), share = angle * bent / JOINT;
    const side = angle < 1e-4 ? bent * share / 2 : JOINT / angle * (1 - Math.cos(share)), high = angle < 1e-4 ? bent : JOINT / angle * Math.sin(share), k = s > 1e-9 ? side / s : 0;
    out[0] = f[0] + d[0] * (k + rest) + b[0] * bend; out[1] = f[1] + high + d[1] * rest + b[1] * bend; out[2] = f[2] + d[2] * (k + rest) + b[2] * bend;
    return out;
  }
  /** Direction of the shaft there. */
  along(a: number, out: number[] = [0, 0, 0]) {
    const { way: d, bow: b, angle } = this;
    if (a < JOINT) {
      const s = Math.hypot(d[0], d[2]), share = angle * a / JOINT, k = s > 1e-9 ? Math.sin(share) / s : 0;
      out[0] = d[0] * k; out[1] = Math.cos(share); out[2] = d[2] * k; return out;
    }
    const u = (a - JOINT / 2) / ARM, slope = BETA / ARM * (Math.cos(BETA * u) + TAIL * Math.cosh(BETA * u));
    const x = d[0] + b[0] * slope, y = d[1] + b[1] * slope, z = d[2] + b[2] * slope, n = Math.hypot(x, y, z);
    out[0] = x / n; out[1] = y / n; out[2] = z / n; return out;
  }

  /** `h` seconds of free swing. */
  step(h: number) {
    const { way: d, turn: t, bow: b, whip: w, angle } = this, s = Math.hypot(d[0], d[2]);
    const pull = s > 1e-6 ? (HOLD * Math.tanh(angle / YIELD) + SPRING * angle) / s : HOLD / YIELD + SPRING, lift = (pull - WEIGHT) / INERTIA, bend = BOW_SLOPE * pull / BOW_MASS;
    const loss = (t[1] > 0 ? RISING : FALLING) / INERTIA;
    const back = BOW_RATE ** 2 * (1 + (b[0] * b[0] + b[1] * b[1] + b[2] * b[2]) / BOW_LIMIT ** 2);
    for (let k = 0; k < 3; k++) {
      // Towards the upright, across the shaft: as long as the sine of the angle.
      const up = (k === 1 ? 1 : 0) - d[k] * d[1];
      t[k] += h * (lift * up - loss * t[k]);
      w[k] += h * (bend * up - back * b[k] - 2 * BOW_DAMPING * BOW_RATE * w[k]);
    }
    for (let k = 0; k < 3; k++) { d[k] += h * t[k]; b[k] += h * w[k]; }
    this.settle();
  }

  /** A part of the body, the segment p-q as thick as `ra` at p and `rb` at q
   * whose ends move at vp and vq: it cannot go through the shaft. `s` holds p
   * then q, `v` vp then vq, from `i` on. Speed (m/s) at which they met, 0 when
   * they did not. */
  meet(s: ArrayLike<number>, v: ArrayLike<number>, i: number, ra: number, rb: number, bounce: number) {
    const { way: d, bow: b, end: e } = this, long = POLE_LENGTH - JOINT;
    const qx = s[i + 3] - s[i], qy = s[i + 4] - s[i + 1], qz = s[i + 5] - s[i + 2], qq = qx * qx + qy * qy + qz * qz, dq = d[0] * qx + d[1] * qy + d[2] * qz;
    let a = 0, u = 0, x = 0, y = 0, z = 0;
    // The bow moves the shaft aside: looked for once straight, then bent.
    for (let look = 0, bend = 0; look < 2; look++) {
      const rx = e[0] + b[0] * bend - s[i], ry = e[1] + b[1] * bend - s[i + 1], rz = e[2] + b[2] * bend - s[i + 2];
      const c = d[0] * rx + d[1] * ry + d[2] * rz, f = qx * rx + qy * ry + qz * rz, den = qq - dq * dq;
      a = den > 1e-9 ? clip((dq * f - c * qq) / den, long) : 0;
      if (qq > 1e-9) { u = (dq * a + f) / qq; if (u < 0) { u = 0; a = clip(-c, long); } else if (u > 1) { u = 1; a = clip(dq - c, long); } } else a = clip(-c, long);
      x = rx + d[0] * a - qx * u; y = ry + d[1] * a - qy * u; z = rz + d[2] * a - qz * u;
      if (look === 0) { bend = bowShape((a + JOINT / 2) / ARM); if (Math.abs(bend) * (Math.abs(b[0]) + Math.abs(b[1]) + Math.abs(b[2])) < 1e-4) break; }
    }
    const gap = Math.hypot(x, y, z), deep = POLE_RADIUS + ra + (rb - ra) * u - gap;
    if (deep <= 0 || a + JOINT < LOWEST) return 0;
    const vx = v[i] + (v[i + 3] - v[i]) * u, vy = v[i + 1] + (v[i + 4] - v[i + 1]) * u, vz = v[i + 2] + (v[i + 5] - v[i + 2]) * u;
    if (gap > 1e-5) { x /= gap; y /= gap; z /= gap; } else { const n = Math.hypot(vx, vy, vz) || 1; x = vx / n; y = vy / n; z = vz / n; }
    this.touched = a + JOINT; this.blow = 0;
    const met = this.push(x, y, z, a + JOINT / 2, deep, vx * x + vy * y + vz * z, bounce);
    this.given[0] += this.blow * x; this.given[1] += this.blow * y; this.given[2] += this.blow * z;
    return met;
  }

  /** The snow stops the shaft, at its tip and half-way down. Speed at which it
   * came down on it (m/s). */
  land(bounce: number) {
    let hard = 0;
    for (const a of [POLE_LENGTH, POLE_LENGTH * .6]) {
      const p = this.at(a, probe), deep = this.snow(p[0], p[2]) + POLE_RADIUS - p[1];
      if (deep > 0) hard = Math.max(hard, this.push(0, 1, 0, a - JOINT / 2, deep, 0, bounce));
    }
    return hard;
  }

  /** Speed of the shaft along n, `a` metres from the middle of its joint. */
  speed(nx: number, ny: number, nz: number, a: number) {
    const { turn: t, whip: w } = this, bend = bowShape(a / ARM);
    return (t[0] * nx + t[1] * ny + t[2] * nz) * a + (w[0] * nx + w[1] * ny + w[2] * nz) * bend;
  }
  /** What one newton-second along n changes there (m/s): how light the pole is. */
  yields(nx: number, ny: number, nz: number, a: number) {
    const d = this.way, n = nx * d[0] + ny * d[1] + nz * d[2];
    return (1 - n * n) * (a * a / INERTIA + bowShape(a / ARM) ** 2 / BOW_MASS);
  }
  /** Gives it J (N·s) along n there. */
  strike(nx: number, ny: number, nz: number, a: number, J: number) {
    const { way: d, turn: t, whip: w } = this, n = nx * d[0] + ny * d[1] + nz * d[2], swing = J * a / INERTIA, whip = J * bowShape(a / ARM) / BOW_MASS;
    const x = nx - n * d[0], y = ny - n * d[1], z = nz - n * d[2];
    t[0] += swing * x; t[1] += swing * y; t[2] += swing * z; w[0] += whip * x; w[1] += whip * y; w[2] += whip * z;
  }
  /** Moves the shaft by `far` (m) along n there. */
  shift(nx: number, ny: number, nz: number, a: number, far: number) {
    const d = this.way, n = nx * d[0] + ny * d[1] + nz * d[2], across = 1 - n * n;
    if (across < ALONG) return;
    const k = Math.max(-FARTHEST, Math.min(FARTHEST, far / (a * across)));
    const x = nx - n * d[0], y = ny - n * d[1], z = nz - n * d[2];
    d[0] += k * x; d[1] += k * y; d[2] += k * z; this.settle();
  }

  private push(nx: number, ny: number, nz: number, a: number, deep: number, away: number, bounce: number) {
    const d = this.way, n = nx * d[0] + ny * d[1] + nz * d[2];
    if (1 - n * n < ALONG) return 0;
    const met = away - this.speed(nx, ny, nz, a);
    if (met > 0) this.strike(nx, ny, nz, a, this.blow = (1 + bounce) * met / this.yields(nx, ny, nz, a));
    this.shift(nx, ny, nz, a, deep);
    return Math.max(met, 1e-6);
  }

  /** The shaft keeps its length, and all that moves it stays across it. */
  private settle() {
    const { way: d, end: e, foot: f } = this, n = Math.hypot(d[0], d[1], d[2]);
    d[0] /= n; d[1] /= n; d[2] /= n;
    for (const v of [this.turn, this.bow, this.whip]) { const k = v[0] * d[0] + v[1] * d[1] + v[2] * d[2]; v[0] -= k * d[0]; v[1] -= k * d[1]; v[2] -= k * d[2]; }
    const s = Math.hypot(d[0], d[2]), angle = this.angle = Math.atan2(s, d[1]);
    const side = angle < 1e-4 ? JOINT * angle / 2 : JOINT / angle * (1 - Math.cos(angle)), high = angle < 1e-4 ? JOINT : JOINT / angle * Math.sin(angle), k = s > 1e-9 ? side / s : 0;
    e[0] = f[0] + d[0] * k; e[1] = f[1] + high; e[2] = f[2] + d[2] * k;
  }
}
const probe = [0, 0, 0];
const clip = (v: number, most: number) => v < 0 ? 0 : v > most ? most : v;
