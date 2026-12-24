import * as pc from "playcanvas";
import { sectionHeight, sectionRoll, skiWidth, type RaceEquipment } from "../game/athlete/ski";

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

/** A race ski: base, steel edges, sidewalls and top sheet in one mesh, bent
 * and twisted about the boot plate as the physics bends it. */
export class RaceSki {
  readonly entity: pc.Entity;
  private readonly positions: Float32Array;
  private readonly normals: Float32Array;
  private readonly mesh: pc.Mesh;
  private lastBend = Infinity;
  private lastTwist = Infinity;
  constructor(app: pc.AppBase, mount: pc.Entity, material: pc.Material, private readonly equipment: RaceEquipment) {
    const count = STATIONS.length * SECTION.length, uvs: number[] = [], indices: number[] = [];
    this.positions = new Float32Array(3 * count); this.normals = new Float32Array(3 * count);
    STATIONS.forEach((t, k) => {
      for (const c of SECTION) uvs.push(.5 * (t + 1), c.v);
      if (k) for (let j = 0; j < SECTION.length; j += 2) {
        const a = (k - 1) * SECTION.length + j, b = a + SECTION.length;
        indices.push(a, a + 1, b, b, a + 1, b + 1);
      }
    });
    for (const [k, way] of [[0, 1], [STATIONS.length - 1, -1]]) {
      const a = k * SECTION.length;
      for (const [p, q, r] of [[0, 1, 5], [0, 5, 7], [1, 3, 5], [0, 7, 9]]) indices.push(a + p, a + (way > 0 ? r : q), a + (way > 0 ? q : r));
    }
    this.mesh = new pc.Mesh(app.graphicsDevice);
    this.mesh.clear(true, false);
    this.mesh.setUvs(0, uvs); this.mesh.setIndices(indices);
    this.deform(0, 0);
    this.entity = new pc.Entity("Race ski");
    this.entity.addComponent("render", { meshInstances: [new pc.MeshInstance(this.mesh, material)], castShadows: true, receiveShadows: true });
    mount.addChild(this.entity);
  }
  deform(bend: number, twist: number) {
    if (Math.abs(this.lastBend - bend) < .00015 && Math.abs(this.lastTwist - twist) < .003) return;
    this.lastBend = bend; this.lastTwist = twist;
    const e = this.equipment, half = .5 * e.length;
    let o = 0;
    for (const t of STATIONS) {
      const z = t * half, w = drawnHalfWidth(t, e), thick = .005 + .010 * Math.cos(t * Math.PI / 2) ** 2;
      const turn = sectionRoll(z, e.length, 0, twist), c = Math.cos(turn), s = Math.sin(turn), h = sectionHeight(z, e.length, bend);
      const slope = (sectionHeight(z + .01, e.length, bend) - sectionHeight(z - .01, e.length, bend)) / .02;
      for (const q of SECTION) {
        const x = q.x * w, y = q.y * thick + h, nz = -slope * q.n[1], size = 1 / Math.hypot(q.n[0], q.n[1], nz);
        this.positions[o] = x * c + y * s; this.positions[o + 1] = y * c - x * s; this.positions[o + 2] = z;
        this.normals[o] = (q.n[0] * c + q.n[1] * s) * size; this.normals[o + 1] = (q.n[1] * c - q.n[0] * s) * size; this.normals[o + 2] = nz * size;
        o += 3;
      }
    }
    this.mesh.setPositions(this.positions); this.mesh.setNormals(this.normals);
    this.mesh.update(pc.PRIMITIVE_TRIANGLES);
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
