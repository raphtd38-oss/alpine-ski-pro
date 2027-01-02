import type { HingedPole } from "./pole";

/* The cloth of a gate panel, held by its two poles: it stretches by nothing and
 * folds as it likes, the wind and the racer push it. It opens on the side of the
 * turning pole when he goes through it, as release panels do, and then hangs
 * from the other pole (docs/PIQUETS.md). Frame of the pair of poles. */

/** Edges of the panel along the poles (m from the snow). */
export const PANEL_BOTTOM = 1.13, PANEL_TOP = 1.76;
/** Mass of the cloth (kg/m²), and what the air does to it: density of the air
 * in the mountains times drag over twice the mass (1/m). Estimates. */
const CLOTH_MASS = .46, AIR = 1.05 * 1.2 / (2 * CLOTH_MASS), GRAVITY = 9.81;
/** Wind down the piste (m/s): a breeze, and gusts that run along the cloth. */
const BREEZE = 1.6, GUST = 2.2, RIPPLE = .9;
/** Cloth between the poles against their distance: it hangs a little loose. */
const LOOSE = 1.012;
/** Half the thickness of cloth and suit (m). */
const SKIN = .012;

export class Panel {
  readonly stride: number;
  readonly place: Float32Array;
  readonly normals: Float32Array;
  private readonly before: Float32Array;
  private readonly speed: Float32Array;
  private readonly restH: number;
  private readonly restV: number;
  /** The racer went through: it is open along the turning pole. */
  open = false;
  /** Share of each corner of the cloth that moves: none on the poles. */
  private readonly loose: Float32Array;

  constructor(readonly cols: number, readonly rows: number, private readonly inner: HingedPole, private readonly outer: HingedPole) {
    this.stride = cols + 1; this.loose = new Float32Array(this.stride * (rows + 1)).fill(1);
    const n = this.stride * (rows + 1) * 3, [a, b] = [inner.foot, outer.foot];
    this.place = new Float32Array(n); this.normals = new Float32Array(n); this.before = new Float32Array(n); this.speed = new Float32Array(n);
    this.restH = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) * LOOSE / cols;
    this.restV = (PANEL_TOP - PANEL_BOTTOM) * LOOSE / rows;
    this.reset();
  }
  reset() {
    const { place: p, cols, rows } = this;
    this.open = false; this.speed.fill(0);
    for (let r = 0; r <= rows; r++) this.loose[r * this.stride] = this.loose[r * this.stride + cols] = 0;
    for (let r = 0; r <= rows; r++) {
      const a = this.hem(this.inner, r, one), b = this.hem(this.outer, r, two);
      for (let c = 0; c <= cols; c++) {
        const i = (r * this.stride + c) * 3, u = c / cols, sag = Math.sin(Math.PI * u);
        p[i] = a[0] + (b[0] - a[0]) * u; p[i + 1] = a[1] + (b[1] - a[1]) * u - .02 * sag; p[i + 2] = a[2] + (b[2] - a[2]) * u + .02 * sag * Math.sin(Math.PI * r / rows);
      }
    }
    this.facing();
  }
  /** Lets go of the turning pole. */
  release() { this.open = true; for (let r = 0; r <= this.rows; r++) this.loose[r * this.stride] = 1; }
  private hem(pole: HingedPole, row: number, out: number[]) { return pole.at(PANEL_BOTTOM + (PANEL_TOP - PANEL_BOTTOM) * row / this.rows, out); }

  /** `h` seconds, at `time` for the gusts. `body`: segments of the racer there
   * now, and how thick they are (see Strikers). */
  step(h: number, time: number, rounds: number, body?: { at: ArrayLike<number>; radii: ArrayLike<number>; parts: readonly number[] }) {
    const { place: p, before: q, speed: v, normals: n, cols, rows, stride, open } = this;
    for (let r = 0; r <= rows; r++) for (let c = open ? 0 : 1; c < cols; c++) {
      const i = (r * stride + c) * 3, u = c / cols, w = r / rows;
      const wind = BREEZE + GUST * Math.sin(time * 7.1 + u * 8.6 + w * 5.2) + RIPPLE * Math.sin(time * 4.1 + u * 5.9 - w * 3.7);
      const x = -v[i], y = -v[i + 1], z = wind - v[i + 2], fast = Math.hypot(x, y, z), face = x * n[i] + y * n[i + 1] + z * n[i + 2];
      // Flat to the wind it takes all of it, along it a tenth.
      const push = Math.min(AIR * fast, .5 / h);
      q[i] = p[i]; q[i + 1] = p[i + 1]; q[i + 2] = p[i + 2];
      v[i] += h * push * (.9 * face * n[i] + .1 * x);
      v[i + 1] += h * (push * (.9 * face * n[i + 1] + .1 * y) - GRAVITY);
      v[i + 2] += h * push * (.9 * face * n[i + 2] + .1 * z);
      p[i] += h * v[i]; p[i + 1] += h * v[i + 1]; p[i + 2] += h * v[i + 2];
    }
    this.pin();
    for (let k = 0; k < rounds; k++) this.hold();
    if (body) { this.clear(body); this.hold(); }
    for (let r = 0; r <= rows; r++) for (let c = open ? 0 : 1; c < cols; c++) {
      const i = (r * stride + c) * 3;
      for (let k = i; k < i + 3; k++) v[k] = (p[k] - q[k]) / h;
    }
    this.facing();
  }

  private pin() {
    const { place: p, before: q, speed: v, cols, rows, stride } = this;
    for (let r = 0; r <= rows; r++) for (const c of this.open ? [cols] : [0, cols]) {
      const i = (r * stride + c) * 3, at = this.hem(c ? this.outer : this.inner, r, one);
      for (let k = 0; k < 3; k++) { p[i + k] = q[i + k] = at[k]; v[i + k] = 0; }
    }
  }
  /** Takes back what the cloth is too long by; it folds when it is too short. */
  private hold() {
    const { cols, rows, stride, restH, restV } = this, across = Math.hypot(restH, restV) * 1.01;
    for (let r = 0, a = 0; r <= rows; r++) for (let c = 0; c <= cols; c++, a++) {
      if (c < cols) this.tie(a, a + 1, restH, 1);
      if (r === rows) continue;
      this.tie(a, a + stride, restV, 1);
      if (c < cols) { this.tie(a, a + stride + 1, across, .25); this.tie(a + 1, a + stride, across, .25); }
    }
  }
  private tie(a: number, b: number, rest: number, firm: number) {
    const p = this.place, i = a * 3, j = b * 3, x = p[j] - p[i], y = p[j + 1] - p[i + 1], z = p[j + 2] - p[i + 2], far = x * x + y * y + z * z;
    if (far <= rest * rest) return;
    const one = this.loose[a], other = this.loose[b], all = one + other;
    if (all === 0) return;
    const k = (1 - rest / Math.sqrt(far)) * firm / all, wa = one * k, wb = other * k;
    p[i] += x * wa; p[i + 1] += y * wa; p[i + 2] += z * wa; p[j] -= x * wb; p[j + 1] -= y * wb; p[j + 2] -= z * wb;
  }
  /** The cloth goes round the racer, not through him. */
  private clear({ at: s, radii, parts }: { at: ArrayLike<number>; radii: ArrayLike<number>; parts: readonly number[] }) {
    const p = this.place;
    for (const part of parts) {
      const o = part * 6, qx = s[o + 3] - s[o], qy = s[o + 4] - s[o + 1], qz = s[o + 5] - s[o + 2], qq = qx * qx + qy * qy + qz * qz, ra = radii[part * 2], rb = radii[part * 2 + 1];
      for (let a = 0, i = 0; i < p.length; a++, i += 3) {
        if (!this.loose[a]) continue;
        let x = p[i] - s[o], y = p[i + 1] - s[o + 1], z = p[i + 2] - s[o + 2];
        const u = qq > 1e-9 ? Math.max(0, Math.min(1, (x * qx + y * qy + z * qz) / qq)) : 0, r = ra + (rb - ra) * u + SKIN;
        x -= qx * u; y -= qy * u; z -= qz * u;
        const far = x * x + y * y + z * z; if (far >= r * r || far < 1e-9) continue;
        const k = r / Math.sqrt(far) - 1; p[i] += x * k; p[i + 1] += y * k; p[i + 2] += z * k;
      }
    }
  }
  private facing() {
    const { place: p, normals: n, cols, rows, stride } = this;
    for (let r = 0; r <= rows; r++) for (let c = 0; c <= cols; c++) {
      const l = (r * stride + Math.max(0, c - 1)) * 3, m = (r * stride + Math.min(cols, c + 1)) * 3, d = (Math.max(0, r - 1) * stride + c) * 3, t = (Math.min(rows, r + 1) * stride + c) * 3, i = (r * stride + c) * 3;
      const ux = p[m] - p[l], uy = p[m + 1] - p[l + 1], uz = p[m + 2] - p[l + 2], vx = p[t] - p[d], vy = p[t + 1] - p[d + 1], vz = p[t + 2] - p[d + 2];
      const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, k = Math.max(1e-7, Math.hypot(x, y, z));
      n[i] = x / k; n[i + 1] = y / k; n[i + 2] = z / k;
    }
  }
}
const one = [0, 0, 0], two = [0, 0, 0];
