import * as pc from "playcanvas";
import { drawMesh, type MeshData, type Rect, type V3 } from "./mesh-batch";
import type { Snow } from "./safety-mats";
import type { Stand } from "./start-objects";

/**
 * The things of the finish, modelled and painted in scripts/finish
 * (docs/ARRIVEE.md): each part is in the file once. Here they are set where the
 * finish needs them, and everything of one material becomes one mesh.
 * Metres; each thing has its front toward +z, y up.
 */
export const ARENA_URL = "assets/finish/arena.glb";
/** What a part is made of: its own painted sheet, a print of the event over it, a membrane that lets
 * light through, clear plastic or glass, a picture made of lamps, or snow. */
export type Cover = "kit" | "print" | "skin" | "clear" | "led" | "snow";
export interface Part {
  name: string; group: string; cover: Cover;
  positions: Float32Array; normals: Float32Array; uvs: Float32Array; indices: ArrayLike<number>;
  /** Places on what is printed on it, or shown by it. */
  prints: Float32Array | null;
  /** Where it stands in its group, as many times as it is there: turned round the vertical (radians), moved, and how far its print has moved along the sheet. */
  ways: (readonly [number, number, number, number, number])[];
}
export interface PartNode { name: string; extras?: { group: string; mat: Cover; copies: Part["ways"] } }

/** The parts of the file. Its numbers are whole ones: `scale` and `at` of each node turn them into metres. */
export function readPart({ name, extras }: PartNode, raw: { positions: ArrayLike<number>; normals: ArrayLike<number>; uvs: ArrayLike<number>; prints?: ArrayLike<number>; indices: ArrayLike<number> },
  scale: V3, at: V3): Part {
  if (!extras) throw new Error("A part of the finish belongs to no group: " + name);
  const share = (from: ArrayLike<number>, by: number) => Float32Array.from(from, v => v / by);
  return { name: name.slice(name.indexOf(": ") + 2), group: extras.group, cover: extras.mat, ways: [[0, 0, 0, 0, 0], ...extras.copies],
    positions: Float32Array.from(raw.positions, (v, k) => v / 65535 * scale[k % 3] + at[k % 3]), normals: share(raw.normals, 127), uvs: share(raw.uvs, 65535),
    prints: raw.prints?.length ? share(raw.prints, 65535) : null, indices: raw.indices };
}

const unit = (v: V3): V3 => { const l = Math.hypot(...v) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const minus = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const times = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
/** Standing upright at a place, its front turned to `yaw`. */
export const upright = (at: V3, yaw = 0): Stand => ({ x: [Math.cos(yaw), 0, -Math.sin(yaw)], y: [0, 1, 0], z: [Math.sin(yaw), 0, Math.cos(yaw)], at });
/** What stands at a place of something that stands: `x`, `y`, `z` and `yaw` in its own axes. */
export function within(s: Stand, x: number, y: number, z: number, yaw = 0): Stand {
  const c = Math.cos(yaw), n = Math.sin(yaw), mix = (a: number, b: number): V3 => [s.x[0] * a + s.z[0] * b, s.x[1] * a + s.z[1] * b, s.x[2] * a + s.z[2] * b];
  return { x: mix(c, -n), y: s.y, z: mix(n, c), at: [0, 1, 2].map(k => s.at[k] + s.x[k] * x + s.y[k] * y + s.z[k] * z) as unknown as V3 };
}
/** Axes along a line from `a` to `b`; the first of them is level. */
function along(a: V3, b: V3) {
  const way = minus(b, a), length = Math.hypot(...way), run = unit(way), level = Math.abs(run[1]) > .999 ? [1, 0, 0] as V3 : unit(cross([0, 1, 0], run));
  return { length, run, level, third: cross(level, run) };
}

/** Parts that share a material, in one mesh. */
export class Pile {
  readonly positions: number[] = []; readonly normals: number[] = []; readonly uvs: number[] = []; readonly second: number[] = []; readonly indices: number[] = [];
  /** `face`: the place of its print on the printed sheet. `back`: that of blank fabric, for the back of a cloth. */
  add(part: Part, s: Stand, face?: Rect, back?: Rect) {
    const nx = unit(s.x), ny = unit(s.y), nz = unit(s.z), count = part.positions.length / 3, { positions: p, normals: n, uvs, prints } = part;
    for (const [yaw, dx, dy, dz, moved] of part.ways) {
      const c = Math.cos(yaw), w = Math.sin(yaw);
      for (const side of back ? [1, -1] : [1]) {
        const first = this.positions.length / 3, sheet = side > 0 ? face : back;
        for (let k = 0; k < count; k++) {
          const x = p[3 * k], z = p[3 * k + 2], a = c * x + w * z + dx, b = p[3 * k + 1] + dy, d = c * z - w * x + dz;
          const u = n[3 * k], v = n[3 * k + 2], e = side * (c * u + w * v), f = side * n[3 * k + 1], g = side * (c * v - w * u);
          for (let q = 0; q < 3; q++) this.positions.push(s.at[q] + s.x[q] * a + s.y[q] * b + s.z[q] * d);
          for (let q = 0; q < 3; q++) this.normals.push(nx[q] * e + ny[q] * f + nz[q] * g);
          this.uvs.push(uvs[2 * k], uvs[2 * k + 1]);
          if (sheet) {
            const i = prints ? prints[2 * k] + moved : .5, j = prints ? prints[2 * k + 1] : .5;
            this.second.push(sheet[0] + (sheet[2] - sheet[0]) * i, sheet[1] + (sheet[3] - sheet[1]) * j);
          }
        }
        for (let k = 0; k < part.indices.length; k += 3) this.indices.push(first + part.indices[k], first + part.indices[k + (side > 0 ? 1 : 2)], first + part.indices[k + (side > 0 ? 2 : 1)]);
      }
    }
  }
  /** A mesh that was made on the spot. */
  pour({ positions, normals, uvs, indices }: MeshData) {
    const first = this.positions.length / 3;
    for (let k = 0; k < positions.length; k++) { this.positions.push(positions[k]); this.normals.push(normals[k]); }
    for (let k = 0; k < uvs.length; k++) this.uvs.push(uvs[k]);
    for (let k = 0; k < indices.length; k++) this.indices.push(first + indices[k]);
  }
}

/** Radii that the file gives to its lengths of tube and of cable (m): they are stretched to fit. */
const TUBE_R = .0242, CABLE_R = .0085;
/** Printed all over: they have no blank back. */
const CLOSED = new Set(["tower pad", "cabin sign"]);

/** Sets the parts of the file, and gathers what shares a material. Nothing is drawn: the tests read the piles. */
export class Kit {
  readonly piles = new Map<string, Pile>();
  private readonly groups = new Map<string, Part[]>();

  /** `faces`, `blank`: the places of the prints on their sheet, by part, and of plain fabric. */
  constructor(parts: readonly Part[], private readonly faces: Readonly<Record<string, Rect>>, private readonly blank: Rect) {
    for (const part of parts) this.groups.set(part.group, [...this.groups.get(part.group) ?? [], part]);
  }
  get names() { return [...this.groups.keys()]; }
  pile(cover: Cover, detail = false) {
    const key = cover + (detail ? " detail" : "");
    let pile = this.piles.get(key);
    if (!pile) this.piles.set(key, pile = new Pile());
    return pile;
  }
  /** Sets a group of the file. `detail`: only seen from near. `faces`: places of prints for this one alone. */
  put(group: string, stand: Stand, { detail = false, faces }: { detail?: boolean; faces?: Readonly<Record<string, Rect>> } = {}) {
    const parts = this.groups.get(group);
    if (!parts) throw new Error("The file of the finish has no " + group);
    for (const part of parts) {
      const print = part.cover === "print", face = print ? faces?.[part.name] ?? this.faces[part.name] : part.cover === "led" ? [0, 0, 1, 1] as const : undefined;
      if (print && !face) throw new Error("Nothing is printed on " + part.name);
      this.pile(part.cover, detail).add(part, stand, face, print && !CLOSED.has(part.name) ? this.blank : undefined);
    }
  }
  /** A tube of scaffolding of radius `r` between two points. */
  tube(a: V3, b: V3, r = TUBE_R, detail = false) { this.stretch("pipe", a, b, r / TUBE_R, detail); }
  /** A black cable that follows points. */
  cable(points: readonly V3[], r = CABLE_R) { for (let k = 1; k < points.length; k++) this.stretch("cable", points[k - 1], points[k], r / CABLE_R, true); }
  private stretch(group: string, a: V3, b: V3, thick: number, detail: boolean) {
    const { length, run, level, third } = along(a, b);
    if (length > 1e-3) this.put(group, { x: times(level, thick), y: times(run, length), z: times(third, thick), at: a }, { detail });
  }
  /** Lattice girder from `a` to `b`, in lengths of about a metre. */
  girder(a: V3, b: V3) {
    const { length, run, level } = along(a, b), n = Math.max(1, Math.round(length)), step = length / n, up = cross(run, level);
    for (let k = 0; k < n; k++) this.put("girder", { x: times(run, step), y: up, z: cross(run, up), at: [0, 1, 2].map(q => a[q] + run[q] * step * (k + .5)) as unknown as V3 });
  }
}

/** Farther from the camera than this, nobody sees what is on the tables (m). */
const DETAIL_M = 330;

/** The same, with the materials of the file, on the screen. */
export class FinishKit extends Kit {
  /** Made here, to be destroyed with the scenery. */
  readonly materials: pc.StandardMaterial[] = [];
  private readonly near: pc.Entity[] = [];
  private readonly covers: Partial<Record<Cover, pc.StandardMaterial>>;

  /** `sheet`: what is printed for the event. */
  constructor(private readonly app: pc.AppBase, file: pc.Asset, sheet: pc.Texture, faces: Readonly<Record<string, Rect>>, blank: Rect, private readonly snow: Snow) {
    const resource = file.resource as pc.ContainerResource & { materials: pc.Asset[]; data: { gltf: { nodes: PartNode[] } } }, drawn = resource.instantiateRenderEntity();
    super(resource.data.gltf.nodes.filter(node => node.extras).map(node => {
      const entity = drawn.findByName(node.name) as pc.Entity, mesh = entity.render!.meshInstances[0].mesh!, scale = entity.getLocalScale(), at = entity.getLocalPosition();
      const raw = { positions: [] as number[], normals: [] as number[], uvs: [] as number[], prints: [] as number[], indices: [] as number[] };
      mesh.getPositions(raw.positions); mesh.getNormals(raw.normals); mesh.getUvs(0, raw.uvs); mesh.getUvs(1, raw.prints); mesh.getIndices(raw.indices);
      return readPart(node, raw, [scale.x, scale.y, scale.z], [at.x, at.y, at.z]);
    }), faces, blank);
    drawn.destroy();
    const painted = (name: Cover) => resource.materials.map(a => a.resource as pc.StandardMaterial).find(m => m.name === name)!;
    const own = (name: string, m: pc.StandardMaterial, set: (m: pc.StandardMaterial) => void) => { m.name = name; set(m); m.update(); this.materials.push(m); return m; };
    this.covers = {
      kit: painted("kit"),
      // The sheet of the file holds what every cloth has: its folds, hems, eyelets and wear.
      print: own("Finish printed fabric", painted("print").clone(), m => {
        m.diffuseDetailMap = m.diffuseMap; m.diffuseDetailMapUv = 0; m.diffuseDetailMode = pc.DETAILMODE_MUL;
        m.diffuseMap = sheet; m.diffuseMapUv = 1; m.metalnessMap = null; m.metalness = 0; m.cull = pc.CULLFACE_BACK; m.twoSidedLighting = false;
      }),
      // Daylight comes through a white membrane.
      skin: own("Finish tent membrane", painted("skin").clone(), m => { m.emissiveMap = m.diffuseMap; m.emissive.set(.12, .125, .135); }),
      clear: own("Finish clear plastic", new pc.StandardMaterial(), m => {
        m.diffuse.set(.62, .68, .73); m.useMetalness = true; m.metalness = 0; m.gloss = .9; m.opacity = .2; m.blendType = pc.BLEND_NORMAL; m.depthWrite = false;
        m.cull = pc.CULLFACE_NONE; m.twoSidedLighting = true;
      }),
      snow: snow.material,
    };
  }
  /** Draws what was set, one mesh to a material. `led`: the material of the pictures; `near`: gets what is only seen from near. */
  build(parent: pc.Entity, led: pc.Material | null, castShadows: boolean, near = this.near) {
    for (const [key, { positions, normals, uvs, second, indices }] of this.piles) {
      const cover = key.split(" ")[0] as Cover, lit = cover === "led", colours: number[] = [];
      if (cover === "snow") for (let k = 0; k < positions.length; k += 3) { const x = positions[k], z = positions[k + 2]; uvs[k / 3 * 2] = x / 2; uvs[k / 3 * 2 + 1] = z / 3; colours.push(...this.snow.tint(x, z)); }
      const entity = drawMesh(this.app, parent, "Finish " + key, { positions, normals, indices, uvs: lit ? second : uvs, second: lit ? [] : second, colours },
        lit ? led! : this.covers[cover]!, castShadows && cover !== "clear" && !lit);
      if (key.endsWith("detail")) near.push(entity);
    }
    this.piles.clear();
  }
  /** `metres`: how far the camera is from the finish line. */
  sight(metres: number) { for (const entity of this.near) entity.enabled = metres < DETAIL_M; }
}
