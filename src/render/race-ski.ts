import * as pc from "playcanvas";
import { beatAt } from "./racer/flutter";
import { sectionHeight, sectionRoll, skiThickness, skiWidth, type RaceEquipment } from "../game/athlete/ski";

/** Places along the ski (-1 tail, 1 tip), closer to one another at the ends. */
const STATIONS = [-1, -.996, -.985, ...Array.from({ length: 41 }, (_, k) => -.96 + k * .046), .9, .925, .945, .96, .972, .982, .99, .995, .998, 1];
/** The section: half widths, height (share of the thickness), row of the sheet
 * (scripts/racer/skipaint.py) and normal of each corner, face by face. The
 * sheet reads from the tail to the tip, its upper rows on the left of the ski
 * seen from above, and on its right seen from below. */
export const SECTION: readonly { x: number; y: number; v: number; n: readonly [number, number] }[] = [
  { x: -1, y: 0, v: .628, n: [0, -1] }, { x: 1, y: 0, v: .997, n: [0, -1] },
  { x: 1, y: 0, v: .502, n: [1, 0] }, { x: 1, y: .62, v: .606, n: [1, 0] },
  { x: 1, y: .62, v: .606, n: [.83, .56] }, { x: .9, y: 1, v: .618, n: [.4, .92] },
  { x: .9, y: 1, v: .006, n: [.1, 1] }, { x: -.9, y: 1, v: .494, n: [-.1, 1] },
  { x: -.9, y: 1, v: .618, n: [-.4, .92] }, { x: -1, y: .62, v: .606, n: [-.83, .56] },
  { x: -1, y: .62, v: .606, n: [-1, 0] }, { x: -1, y: 0, v: .502, n: [-1, 0] },
];
/** Drawn half width: the sidecut of the physics, with a round tip and a square
 * tail with round corners. */
export function drawnHalfWidth(t: number, e: RaceEquipment) {
  const end = t > 0 ? Math.max(0, (t - .945) / .055) : Math.max(0, (-t - .982) / .018);
  const body = Math.min(Math.abs(t), t > 0 ? .945 : .94);
  return .5 * skiWidth(Math.sign(t) * body * e.length / 2, e) * Math.sqrt(Math.max(t > 0 ? .012 : .3, 1 - end * end));
}

/** Places on the sheet and faces of a ski, the same for all. */
export const SKI_UVS: readonly number[] = STATIONS.flatMap(t => SECTION.flatMap(c => [.5 * (t + 1), c.v]));
export const SKI_FACES: readonly number[] = [
  ...STATIONS.slice(1).flatMap((_, k) => Array.from({ length: SECTION.length / 2 }, (_, j) => {
    const a = k * SECTION.length + 2 * j, b = a + SECTION.length;
    return [a, a + 1, b, b, a + 1, b + 1];
  }).flat()),
  ...[[0, 1], [STATIONS.length - 1, -1]].flatMap(([k, way]) => [[0, 1, 5], [0, 5, 7], [1, 3, 5], [0, 7, 9]]
    .flatMap(([p, q, r]) => [p, way > 0 ? r : q, way > 0 ? q : r].map(corner => k * SECTION.length + corner))),
];
export const SKI_CORNERS = STATIONS.length * SECTION.length;
const STILL = [0, 0] as const;
/** Rows of the tail, of the boot and of the shovel, where it begins to rise. */
const SHAPED = [-.94, 0, .88].map(t => STATIONS.reduce((best, s, k) => Math.abs(s - t) < Math.abs(STATIONS[best] - t) ? k : best, 0));
/** Surface of a ski bent and twisted about the boot plate as the physics does,
 * its tail and its shovel beating: base at y = 0 under the boot, tip towards
 * +z. */
export function skiSurface(e: RaceEquipment, bend: number, twist: number, positions: Float32Array, normals: Float32Array, flap: readonly number[] = STILL) {
  const half = .5 * e.length, high = (z: number) => sectionHeight(z, e.length, bend) + beatAt(z / half, flap);
  let o = 0;
  for (const t of STATIONS) {
    const z = t * half, w = drawnHalfWidth(t, e), thick = skiThickness(t);
    const turn = sectionRoll(z, e.length, 0, twist), c = Math.cos(turn), s = Math.sin(turn), h = high(z);
    const slope = (high(z + .01) - high(z - .01)) / .02;
    for (const q of SECTION) {
      const x = q.x * w, y = q.y * thick + h, nz = -slope * q.n[1], size = 1 / Math.hypot(q.n[0], q.n[1], nz);
      positions[o] = x * c + y * s; positions[o + 1] = y * c - x * s; positions[o + 2] = z;
      normals[o] = (q.n[0] * c + q.n[1] * s) * size; normals[o + 1] = (q.n[1] * c - q.n[0] * s) * size; normals[o + 2] = nz * size;
      o += 3;
    }
  }
}

/** A race ski: base, steel edges, sidewalls and top sheet in one mesh, bent
 * and twisted about the boot plate as the physics bends it, its ends beating on
 * the snow. */
export class RaceSki {
  readonly entity: pc.Entity;
  private readonly positions = new Float32Array(3 * SKI_CORNERS);
  private readonly normals = new Float32Array(3 * SKI_CORNERS);
  private readonly mesh: pc.Mesh;
  private lastBend = Infinity;
  private lastTwist = Infinity;
  private lastFlap: readonly number[] = STILL;
  constructor(app: pc.AppBase, mount: pc.Entity, material: pc.Material, private readonly equipment: RaceEquipment) {
    this.mesh = new pc.Mesh(app.graphicsDevice);
    this.mesh.clear(true, false);
    this.mesh.setUvs(0, [...SKI_UVS]); this.mesh.setIndices([...SKI_FACES]);
    this.deform(0, 0);
    this.entity = new pc.Entity("Race ski");
    this.entity.addComponent("render", { meshInstances: [new pc.MeshInstance(this.mesh, material)], castShadows: true, receiveShadows: true });
    mount.addChild(this.entity);
  }
  deform(bend: number, twist: number, flap: readonly number[] = STILL) {
    if (Math.abs(this.lastBend - bend) < .00015 && Math.abs(this.lastTwist - twist) < .003 && flap.every((x, i) => Math.abs(this.lastFlap[i] - x) < .0003)) return;
    this.lastBend = bend; this.lastTwist = twist; this.lastFlap = [...flap];
    skiSurface(this.equipment, bend, twist, this.positions, this.normals, flap);
    this.mesh.setPositions(this.positions); this.mesh.setNormals(this.normals);
    this.mesh.update(pc.PRIMITIVE_TRIANGLES);
  }
  /** Its shape in short, in the world: the middle of its section is at middle + u half + u² bend, u from -1 at the tail to 1 at the tip.
   * Its half width under the boot, which grows by the share `grows` of u², and half its thickness. */
  shape() {
    const [tail, foot, front] = SHAPED, m = this.entity.getWorldTransform(), corner = (k: number, c: number) => m.transformPoint(new pc.Vec3(this.positions[3 * (k * SECTION.length + c)], this.positions[3 * (k * SECTION.length + c) + 1], this.positions[3 * (k * SECTION.length + c) + 2]));
    const row = (k: number) => { const [a, b, c, d] = [0, 1, 6, 7].map(c => corner(k, c)); return { mid: a.clone().add(b).add(c).add(d).mulScalar(.25), wide: b.clone().sub(a).mulScalar(.5), high: c.add(d).sub(a).sub(b).length() / 4 }; };
    const [t, o, f] = [tail, foot, front].map(row), a = STATIONS[tail] - STATIONS[foot], b = STATIONS[front] - STATIONS[foot], along = t.mid.sub(o.mid), before = f.mid.sub(o.mid);
    const bend = before.clone().mulScalar(1 / b).sub(along.clone().mulScalar(1 / a)).mulScalar(1 / (b - a)), half = along.mulScalar(1 / a).sub(bend.clone().mulScalar(a)), broad = o.wide.length();
    const list = (v: pc.Vec3) => [v.x, v.y, v.z] as const;
    return { middle: list(o.mid), half: list(half), bend: list(bend), wide: list(o.wide), grows: (t.wide.length() / broad + f.wide.length() / broad - 2) / (a * a + b * b), thick: o.high };
  }
  /** Lowest height (m) of the base over the snow, `floor` giving its height. */
  minimumClearance(floor: (x: number, z: number) => number) {
    const transform = this.entity.getWorldTransform(), point = new pc.Vec3();
    let least = Infinity;
    for (let row = 0; row < this.positions.length; row += 3 * SECTION.length) for (const i of [row, row + 3]) {
      point.set(this.positions[i], this.positions[i + 1], this.positions[i + 2]);
      transform.transformPoint(point, point);
      least = Math.min(least, point.y - floor(point.x, point.z));
    }
    return least;
  }
  destroy() { this.entity.destroy(); }
}
