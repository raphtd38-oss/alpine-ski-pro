/** Small vector algebra of the racer: points and axes are [x, y, z] in the
 * heading frame (x to his left, y up, z ahead), a turn is its three axes. No
 * engine type here, so that a whole run can be drawn and measured in Node. */
export type V3 = readonly [number, number, number];
/** A turn, or the axes of a part: images of x, y and z. */
export type Turn = readonly [V3, V3, V3];
/** A part of the racer: where its joint is and how it is turned. */
export interface Place { at: V3; turn: Turn }

export const ZERO: V3 = [0, 0, 0], X: V3 = [1, 0, 0], Y: V3 = [0, 1, 0], Z: V3 = [0, 0, 1];
export const STILL: Turn = [X, Y, Z];
export const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
/** a + b k */
export const along = (a: V3, b: V3, k: number): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const size = (a: V3) => Math.hypot(a[0], a[1], a[2]);
export const distance = (a: V3, b: V3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
export const unit = (a: V3): V3 => { const n = size(a) || 1; return [a[0] / n, a[1] / n, a[2] / n]; };
export const mix = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
/** Part of a square to the unit vector n. */
export const square = (a: V3, n: V3): V3 => along(a, n, -dot(a, n));
/** Mirror image: the right side of the body from the left one. */
export const mirror = (a: V3): V3 => [-a[0], a[1], a[2]];

/** Image of a vector by a turn, and by its inverse. */
export const turned = (t: Turn, a: V3): V3 => [
  t[0][0] * a[0] + t[1][0] * a[1] + t[2][0] * a[2],
  t[0][1] * a[0] + t[1][1] * a[1] + t[2][1] * a[2],
  t[0][2] * a[0] + t[1][2] * a[1] + t[2][2] * a[2]];
export const unturned = (t: Turn, a: V3): V3 => [dot(t[0], a), dot(t[1], a), dot(t[2], a)];
/** a after b. */
export const after = (a: Turn, b: Turn): Turn => [turned(a, b[0]), turned(a, b[1]), turned(a, b[2])];
export const inverse = (t: Turn): Turn => [[t[0][0], t[1][0], t[2][0]], [t[0][1], t[1][1], t[2][1]], [t[0][2], t[1][2], t[2][2]]];
/** Turn by `angle` (rad, right-handed) about a unit axis. */
export function about(k: V3, angle: number): Turn {
  const c = Math.cos(angle), s = Math.sin(angle), v = 1 - c, [x, y, z] = k;
  return [[c + x * x * v, x * y * v + z * s, x * z * v - y * s],
    [x * y * v - z * s, c + y * y * v, y * z * v + x * s],
    [x * z * v + y * s, y * z * v - x * s, c + z * z * v]];
}
export const pitch = (a: number): Turn => about(X, a), yaw = (a: number): Turn => about(Y, a), roll = (a: number): Turn => about(Z, a);
/** Turn vector (axis times angle) of a turn. */
export function vector(t: Turn): V3 {
  const c = Math.max(-1, Math.min(1, (t[0][0] + t[1][1] + t[2][2] - 1) / 2)), a = Math.acos(c);
  const w: V3 = [t[1][2] - t[2][1], t[2][0] - t[0][2], t[0][1] - t[1][0]], n = size(w);
  if (n > 1e-6) return mul(w, a / n);
  if (c > 0) return ZERO;
  // Half a turn: the axis is the longest column of (turn + identity).
  const m: V3[] = [[t[0][0] + 1, t[0][1], t[0][2]], [t[1][0], t[1][1] + 1, t[1][2]], [t[2][0], t[2][1], t[2][2] + 1]];
  return mul(unit(m.reduce((p, q) => (size(q) > size(p) ? q : p))), Math.PI);
}
export const byVector = (v: V3): Turn => { const a = size(v); return a < 1e-9 ? STILL : about(mul(v, 1 / a), a); };
/** Share t of the way from a turn to another. */
export const between = (a: Turn, b: Turn, t: number): Turn => after(a, byVector(mul(vector(after(inverse(a), b)), t)));
/** Shortest turn that takes the unit vector a onto b. */
export function shortest(a: V3, b: V3): Turn {
  const k = cross(a, b), s = size(k), c = dot(a, b);
  if (s > 1e-9) return about(mul(k, 1 / s), Math.atan2(s, c));
  return c > 0 ? STILL : about(unit(square(Math.abs(a[0]) < .9 ? X : Y, a)), Math.PI);
}
/** Axes with y along `main` and x as close to `side` as it can be. */
export function axes(main: V3, side: V3): Turn {
  const y = unit(main), x = unit(square(side, y));
  return [x, y, cross(x, y)];
}
/** Turn that takes one pair of directions (main one exactly) onto another. */
export const onto = (main: V3, side: V3, main2: V3, side2: V3): Turn => after(axes(main2, side2), inverse(axes(main, side)));

/** Closest distance between two segments, and where on each (0 to 1). */
export function gapBetween(p: V3, q: V3, r: V3, s: V3): [number, number, number] {
  const d1 = sub(q, p), d2 = sub(s, r), w = sub(p, r), a = dot(d1, d1), e = dot(d2, d2), f = dot(d2, w);
  const clip = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
  let t1 = 0, t2 = 0;
  if (a < 1e-12) t2 = e < 1e-12 ? 0 : clip(f / e);
  else {
    const c = dot(d1, w);
    if (e < 1e-12) t1 = clip(-c / a);
    else {
      const b = dot(d1, d2), den = a * e - b * b;
      t1 = den > 1e-12 ? clip((b * f - c * e) / den) : 0;
      t2 = (b * t1 + f) / e;
      if (t2 < 0) { t2 = 0; t1 = clip(-c / a); } else if (t2 > 1) { t2 = 1; t1 = clip((b - c) / a); }
    }
  }
  return [distance(along(p, d1, t1), along(r, d2, t2)), t1, t2];
}
/** Quaternion [x, y, z, w] of a turn. */
export function quaternion(t: Turn): [number, number, number, number] {
  const [[a, b, c], [d, e, f], [g, h, i]] = t, s = a + e + i;
  if (s > 0) { const k = .5 / Math.sqrt(s + 1); return [(f - h) * k, (g - c) * k, (b - d) * k, .25 / k]; }
  if (a > e && a > i) { const k = .5 / Math.sqrt(1 + a - e - i); return [.25 / k, (b + d) * k, (g + c) * k, (f - h) * k]; }
  if (e > i) { const k = .5 / Math.sqrt(1 + e - a - i); return [(b + d) * k, .25 / k, (f + h) * k, (g - c) * k]; }
  const k = .5 / Math.sqrt(1 + i - a - e); return [(g + c) * k, (f + h) * k, .25 / k, (b - d) * k];
}
/** Solves a small symmetric system. */
export function solveSmall(A: readonly (readonly number[])[], b: readonly number[]) {
  const n = b.length, m = A.map((r, i) => [...r, b[i]]), x = new Array<number>(n).fill(0);
  for (let c = 0; c < n; c++) for (let r = c + 1; r < n; r++) { const f = m[r][c] / m[c][c]; for (let k = c; k <= n; k++) m[r][k] -= f * m[c][k]; }
  for (let r = n - 1; r >= 0; r--) { let v = m[r][n]; for (let k = r + 1; k < n; k++) v -= m[r][k] * x[k]; x[r] = v / m[r][r]; }
  return x;
}
/** A critically damped pull of `at`, moving at `pace`, toward a goal, exact
 * whatever the time between two pictures. */
export function follow(at: number[], pace: number[], goal: readonly number[], rate: number, dt: number) {
  const e = Math.exp(-rate * dt);
  for (let k = 0; k < at.length; k++) { const y = at[k] - goal[k], j = pace[k] + rate * y; at[k] = goal[k] + (y + j * dt) * e; pace[k] = (pace[k] - rate * j * dt) * e; }
}
