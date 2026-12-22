import * as pc from "playcanvas";
import { meshEntity } from "./geometry";

export type V3 = readonly [number, number, number];
/** A rectangle of a canvas texture: u0, v0 (top), u1, v1 (bottom), from the top left,
 * where the engine puts the origin of textures made from a canvas. */
export type Rect = readonly [number, number, number, number];

/** Collects simple parts that share a material into one mesh (one draw call). */
export class MeshBatch {
  readonly p: number[] = []; readonly uv: number[] = []; readonly i: number[] = [];

  /** Quad a b c d, counter-clockwise from its bottom left as seen from outside. */
  quad(a: V3, b: V3, c: V3, d: V3, rect: Rect = [0, 0, 1, 1]) {
    const n = this.p.length / 3;
    this.p.push(...a, ...b, ...c, ...d);
    this.uv.push(rect[0], rect[3], rect[2], rect[3], rect[2], rect[1], rect[0], rect[1]);
    this.i.push(n, n + 1, n + 2, n, n + 2, n + 3);
  }
  /** Box centred on c, turned by yaw (radians) around the vertical. */
  box(c: V3, size: V3, yaw = 0, rect?: Rect) {
    const [w, h, d] = size.map(s => s / 2), cos = Math.cos(yaw), sin = Math.sin(yaw);
    const at = (x: number, y: number, z: number): V3 =>
      [c[0] + x * cos + z * sin, c[1] + y, c[2] - x * sin + z * cos];
    this.quad(at(-w, -h, d), at(w, -h, d), at(w, h, d), at(-w, h, d), rect);
    this.quad(at(w, -h, -d), at(-w, -h, -d), at(-w, h, -d), at(w, h, -d), rect);
    this.quad(at(w, -h, d), at(w, -h, -d), at(w, h, -d), at(w, h, d), rect);
    this.quad(at(-w, -h, -d), at(-w, -h, d), at(-w, h, d), at(-w, h, -d), rect);
    this.quad(at(-w, h, d), at(w, h, d), at(w, h, -d), at(-w, h, -d), rect);
    this.quad(at(-w, -h, -d), at(w, -h, -d), at(w, -h, d), at(-w, -h, d), rect);
  }
  /** Round bar between two points. */
  tube(a: V3, b: V3, r: number, sides = 6) {
    const dir = new pc.Vec3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    if (dir.length() < 1e-4) return;
    dir.normalize();
    const side = new pc.Vec3().cross(dir, Math.abs(dir.y) > .9 ? pc.Vec3.RIGHT : pc.Vec3.UP).normalize();
    const up = new pc.Vec3().cross(side, dir), n = this.p.length / 3;
    for (const end of [a, b]) for (let k = 0; k < sides; k++) {
      const t = k * Math.PI * 2 / sides, c = Math.cos(t) * r, s = Math.sin(t) * r;
      this.p.push(end[0] + side.x * c + up.x * s, end[1] + side.y * c + up.y * s, end[2] + side.z * c + up.z * s);
      this.uv.push(k / sides, end === a ? 0 : 1);
    }
    for (let k = 0; k < sides; k++) {
      const m = (k + 1) % sides;
      this.i.push(n + k, n + m, n + sides + k, n + m, n + sides + m, n + sides + k);
    }
  }
  /** Square lattice beam (event truss) between two points. */
  truss(a: V3, b: V3, width: number, chord = .032, lace = .016) {
    const dir = new pc.Vec3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), length = dir.length();
    dir.normalize();
    const side = new pc.Vec3().cross(dir, Math.abs(dir.y) > .9 ? pc.Vec3.RIGHT : pc.Vec3.UP).normalize();
    const up = new pc.Vec3().cross(side, dir), h = width / 2;
    const corner = (k: number, t: number): V3 => {
      const s = k === 0 || k === 3 ? -h : h, u = k < 2 ? -h : h;
      return [a[0] + dir.x * t + side.x * s + up.x * u, a[1] + dir.y * t + side.y * s + up.y * u,
        a[2] + dir.z * t + side.z * s + up.z * u];
    };
    const bays = Math.max(1, Math.round(length / (width * 1.25))), step = length / bays;
    for (let k = 0; k < 4; k++) this.tube(corner(k, 0), corner(k, length), chord, 5);
    for (let bay = 0; bay < bays; bay++)
      for (let k = 0; k < 4; k++) {
        const m = (k + 1) % 4, flip = (bay + k) % 2 === 0;
        this.tube(corner(flip ? k : m, bay * step), corner(flip ? m : k, (bay + 1) * step), lace, 3);
      }
  }
  /** Regular grid of points sharing their normals, for curved fabric. */
  grid(nx: number, ny: number, at: (u: number, v: number) => V3, rect: Rect = [0, 0, 1, 1]) {
    const n = this.p.length / 3;
    for (let y = 0; y <= ny; y++) for (let x = 0; x <= nx; x++) {
      const u = x / nx, v = y / ny;
      this.p.push(...at(u, v));
      this.uv.push(rect[0] + (rect[2] - rect[0]) * u, rect[3] + (rect[1] - rect[3]) * v);
    }
    for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) {
      const a = n + y * (nx + 1) + x, b = a + nx + 1;
      this.i.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }
  /** Rounded block (superellipsoid), for cushions, bags and moulded parts. */
  pad(c: V3, size: V3, rect: Rect = [0, 0, 1, 1], yaw = 0, round = .38, lean = 0) {
    const cos = Math.cos(yaw), sin = Math.sin(yaw), e = (x: number, k: number) => Math.sign(x) * Math.pow(Math.abs(x), k);
    this.grid(14, 8, (a, t) => {
      const th = a * Math.PI * 2, ph = (t - .5) * Math.PI, y = e(Math.sin(ph), round);
      const r = Math.pow(Math.abs(Math.cos(ph)), round);
      const x = -e(Math.cos(th), round) * r * size[0] / 2, z = e(Math.sin(th), round) * r * size[2] / 2 - lean * (y + 1) * size[1] / 2;
      return [c[0] + x * cos + z * sin, c[1] + y * size[1] / 2, c[2] - x * sin + z * cos];
    }, rect);
  }
  /**
   * Inflated safety fence along a line, one cushion every two points. The
   * protected side is on the left of the line. `print` is a strip repeated
   * every 16 cushions: the upper half is the back, the lower half the face.
   */
  cushions(path: readonly (readonly [number, number])[], ground: (x: number, z: number) => number, print: Rect, scale = 1) {
    // Section of a cushion: outwards from the piste, and height.
    const profile = [[0, 0], [-.03, .3], [-.03, .78], [.03, 1.08], [.18, 1.22], [.40, 1.22], [.55, 1.05], [.58, .5], [.55, 0]]
      .map(([d, h]) => [d * scale, h * scale]);
    const cell = 2, width = print[2] - print[0];
    for (let i = 0; i + cell < path.length; i += cell) {
      const k = i / cell % 16;
      this.grid(4, profile.length - 1, (a, t) => {
        const s = i + a * cell, j = Math.min(path.length - 2, Math.floor(s)), f = s - j;
        const x = path[j][0] + (path[j + 1][0] - path[j][0]) * f, z = path[j][1] + (path[j + 1][1] - path[j][1]) * f;
        const tx = path[j + 1][0] - path[j][0], tz = path[j + 1][1] - path[j][1], l = Math.hypot(tx, tz) || 1;
        const [d, h] = profile[Math.round(t * (profile.length - 1))];
        const swell = .07 * scale * Math.pow(Math.sin(Math.PI * Math.min(.995, Math.max(.005, a))), .4) * (h > 0 ? 1 : 0);
        const out = d < .2 * scale ? d - swell : d + swell;
        return [x - tz / l * out, ground(x, z) - .06 + h + (h > scale ? swell : 0), z + tx / l * out];
      }, [print[2] - width * k / 16, print[1], print[2] - width * (k + 1) / 16, print[3]]);
    }
  }
  get empty() { return this.i.length === 0; }
  build(app: pc.Application, parent: pc.Entity, name: string, material: pc.Material, castShadows = true) {
    const e = meshEntity(app.graphicsDevice, parent, name, this.p, this.i, material, undefined, this.uv);
    e.render!.castShadows = castShadows;
    return e;
  }
}
