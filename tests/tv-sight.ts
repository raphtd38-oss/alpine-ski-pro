import { readFileSync } from "node:fs";
import { terrainHeight } from "../src/game/course";
import { netRows } from "../src/game/soft-net";
import type { Course } from "../src/game/types";
import { floodlightPlaces } from "../src/render/cortina-atmosphere";
import { LOOKS, lookOf } from "../src/render/forest/looks";
import { plantForest } from "../src/render/forest/plan";
import { readHouses, type MountainsFile } from "../src/render/mountains/relief";
import { pistePeople } from "../src/render/people/places";
import { clearOfHouses, housesOf } from "../src/render/village";

/* What stands between a lens and the racer (docs/TELEVISION.md): the snow, and everything that the game sets beside the piste. */

export type V3 = readonly [number, number, number];
export type Hider = "snow" | "tree" | "house" | "person" | "pylon";
/** Something upright: round, `r` at its foot and, if it is a cone, nothing at its top; or a box, half sizes `long` along `way` and `wide`. */
interface Solid { kind: Hider; x: number; z: number; y: number; high: number; r: number; cone: boolean; box?: { sin: number; cos: number; long: number; wide: number } }

const CELL = 6, STEP = 1.5;
/** A tree is this much narrower near its top than a straight cone. */
const TAPER = .8;
const NET_HIGH = 2;
/** Nets farther than this from the lens are not looked at (m). */
const FAR = 270;

export class Sight {
  private readonly solids: Solid[] = [];
  private readonly cells = new Map<number, number[]>();
  private readonly seen: Int32Array;
  private turn = 0;
  private readonly net = { x: [] as number[], z: [] as number[], joined: [] as boolean[] };
  private readonly x0: number; private readonly z0 = -80; private readonly nx: number; private readonly nz: number; private readonly high: Float32Array;

  constructor(readonly course: Course, trees: boolean | "low" = true) {
    const axis = course.gates.map(g => g.x), low = Math.min(...axis) - 260, wide = Math.max(...axis) + 260 - low;
    this.x0 = low; this.nx = Math.ceil(wide); this.nz = Math.ceil(course.length + 260); this.high = new Float32Array(this.nx * this.nz);
    for (let j = 0; j < this.nz; j++) for (let i = 0; i < this.nx; i++) this.high[j * this.nx + i] = terrainHeight(low + i, this.z0 + j, course);
    for (const row of netRows(course)) for (let i = 0; i < row.x.length; i++) { this.net.x.push(row.x[i]); this.net.z.push(row.z[i]); this.net.joined.push(i + 1 < row.x.length); }
    const site = JSON.parse(readFileSync(`public/mountains/${{ SL: "planai", GS: "adelboden", SG: "cortina", DH: "wengen" }[course.id]}.json`, "utf8")) as MountainsFile;
    const bytes = readFileSync(`public/mountains/${{ SL: "planai", GS: "adelboden", SG: "cortina", DH: "wengen" }[course.id]}.bin`), houses = housesOf(course, readHouses(site, new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength)));
    for (const h of houses) this.solids.push({ kind: "house", x: h.x, z: h.z, y: h.y, high: h.tall, r: Math.hypot(h.long, h.wide) / 2, cone: false, box: { sin: Math.sin(h.way), cos: Math.cos(h.way), long: h.long / 2, wide: h.wide / 2 } });
    const people = pistePeople(course);
    for (const { place } of people) this.solids.push({ kind: "person", x: place.x, z: place.z, y: place.y, high: 1.85, r: .3, cone: false });
    for (const { x, z } of floodlightPlaces(course)) this.solids.push({ kind: "pylon", x, z, y: terrainHeight(x, z, course), high: 16, r: .5, cone: false });
    if (trees) for (const t of clearOfHouses(plantForest(course, trees === "low" ? "low" : "ultra", people.map(p => p.place)), houses)) {
      const look = LOOKS[lookOf(t.kind, t.seed).look];
      this.solids.push({ kind: "tree", x: t.x, z: t.z, y: t.y, high: t.height, r: look.radius * t.height / look.height, cone: true });
    }
    this.solids.forEach((s, k) => {
      for (let i = Math.floor((s.x - s.r) / CELL); i <= Math.floor((s.x + s.r) / CELL); i++) for (let j = Math.floor((s.z - s.r) / CELL); j <= Math.floor((s.z + s.r) / CELL); j++) {
        const key = i * 65536 + j, list = this.cells.get(key);
        if (list) list.push(k); else this.cells.set(key, [k]);
      }
    });
    this.seen = new Int32Array(this.solids.length);
  }

  /** Height of the snow, from a grid of a metre. */
  ground(x: number, z: number) {
    const u = x - this.x0, v = z - this.z0, i = Math.floor(u), j = Math.floor(v);
    if (i < 0 || j < 0 || i >= this.nx - 1 || j >= this.nz - 1) return -1e9;
    const a = u - i, b = v - j, k = j * this.nx + i, h = this.high;
    return (h[k] * (1 - a) + h[k + 1] * a) * (1 - b) + (h[k + this.nx] * (1 - a) + h[k + this.nx + 1] * a) * b;
  }

  /** What hides the point `at` from `eye`, if anything does. */
  hides(eye: V3, at: V3): Hider | undefined {
    const dx = at[0] - eye[0], dy = at[1] - eye[1], dz = at[2] - eye[2], flat = Math.hypot(dx, dz), n = Math.ceil(flat / STEP);
    this.turn++;
    for (let k = 1; k <= n; k++) {
      const u = k / n, x = eye[0] + dx * u, y = eye[1] + dy * u, z = eye[2] + dz * u;
      if (flat * (1 - u) > 1 && y < this.ground(x, z) + .03) return "snow";
      const list = this.cells.get(Math.floor(x / CELL) * 65536 + Math.floor(z / CELL));
      if (list) for (const q of list) {
        if (this.seen[q] === this.turn) continue;
        this.seen[q] = this.turn;
        if (this.stops(this.solids[q], eye, dx, dy, dz, flat)) return this.solids[q].kind;
      }
    }
    return undefined;
  }
  private stops(s: Solid, eye: V3, dx: number, dy: number, dz: number, flat: number) {
    const near = Math.max(0, Math.min(1, ((s.x - eye[0]) * dx + (s.z - eye[2]) * dz) / flat / flat));
    if (flat * (1 - near) < .6) return false;
    const h = (eye[1] + dy * near - s.y) / s.high;
    if (h > 1 || h < -.2) return false;
    if (!s.box) return Math.hypot(eye[0] + dx * near - s.x, eye[2] + dz * near - s.z) < (s.cone ? s.r * (1 - Math.max(0, h)) ** TAPER : s.r);
    // Through the box, from one of its faces to the other.
    const { sin, cos, long, wide } = s.box, ox = eye[0] - s.x, oz = eye[2] - s.z;
    let from = 0, to = 1;
    for (const [o, d, half] of [[ox * sin + oz * cos, dx * sin + dz * cos, long], [ox * cos - oz * sin, dx * cos - dz * sin, wide]]) {
      if (Math.abs(d) < 1e-9) { if (Math.abs(o) > half) return false; continue; }
      const a = (-half - o) / d, b = (half - o) / d;
      from = Math.max(from, Math.min(a, b)); to = Math.min(to, Math.max(a, b));
    }
    return from < to && Math.min(eye[1] + dy * from, eye[1] + dy * to) < s.y + s.high;
  }
  /** How far beyond `at` the picture ends, seen from `eye`: on the snow, or nowhere within `most` metres. */
  behind(eye: V3, at: V3, most = 400) {
    const dx = at[0] - eye[0], dy = at[1] - eye[1], dz = at[2] - eye[2], flat = Math.hypot(dx, dz);
    for (let d = 8; d < most; d += 8) if (at[1] + dy / flat * d < this.ground(at[0] + dx / flat * d, at[2] + dz / flat * d)) return d;
    return most;
  }
  /** Pieces of net round `eye`, by degree. */
  nets(eye: V3): number[][] {
    const round: number[][] = Array.from({ length: 360 }, () => []), { x, z, joined } = this.net;
    for (let i = 0; i + 1 < x.length; i++) {
      if (!joined[i]) continue;
      const ax = x[i] - eye[0], az = z[i] - eye[2], bx = x[i + 1] - eye[0], bz = z[i + 1] - eye[2];
      if (Math.hypot(ax, az) > FAR) continue;
      let a = Math.atan2(ax, az) * 180 / Math.PI, turn = Math.atan2(bx, bz) * 180 / Math.PI - a;
      if (turn > 180) turn -= 360; else if (turn < -180) turn += 360;
      if (turn < 0) { a += turn; turn = -turn; }
      for (let d = Math.floor(a); d <= Math.floor(a + turn); d++) round[(d % 360 + 360) % 360].push(i);
    }
    return round;
  }
  /** Whether the line from `eye` to `at` goes through a net rather than over it. */
  throughNet(eye: V3, at: V3, nets: number[][]) {
    const dx = at[0] - eye[0], dz = at[2] - eye[2], { x, z } = this.net;
    for (const i of nets[(Math.floor(Math.atan2(dx, dz) * 180 / Math.PI) % 360 + 360) % 360]) {
      // Where the two lines meet: `u` along the line of sight, `w` along the piece of net.
      const ex = x[i + 1] - x[i], ez = z[i + 1] - z[i], fx = x[i] - eye[0], fz = z[i] - eye[2], cross = dx * ez - dz * ex;
      if (Math.abs(cross) < 1e-9) continue;
      const u = (fx * ez - fz * ex) / cross, w = (fx * dz - fz * dx) / cross;
      if (u > 0 && u < 1 && w >= 0 && w <= 1 && eye[1] + (at[1] - eye[1]) * u < this.ground(eye[0] + dx * u, eye[2] + dz * u) + NET_HIGH) return true;
    }
    return false;
  }
}
