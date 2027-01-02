import * as pc from "playcanvas";
import { courseCenterX, courseEdgeDistance } from "../game/course";
import { finishCompound } from "../game/finish-compound";
import type { Course, Quality } from "../game/types";
import type { Tree } from "./forest/plan";
import type { House } from "./mountains/relief";
import sheet from "./village-houses.json";

/** The houses beside the course (docs/MONTAGNES.md): where they stand comes from the map, what they look like from eight houses modelled in
 * Blender (scripts/village). Each is a simple shape, walls, gables, roof and balconies, that wears the pictures Cycles took of its model. */

/** Under public/, made by scripts/village/build.py. */
export const VILLAGE_URL = "assets/village/houses.webp";

type Rect = readonly number[];
interface Model { long: number; wide: number; eaves: number; rise: number; out: number; foot: number; floor: number; balconies: number[][]; chimneys: number; pictures: Record<string, Rect> }
const MODELS = Object.entries(sheet.models).filter(([name]) => name !== "plain").map(([name, m]) => ({ name, ...m as unknown as Model })), PLAIN = (sheet.models as unknown as Record<string, Model>).plain.pictures;

/** Room (m) between a house and the nets of the piste, and around the finish. */
const BESIDE_NETS = 14, AROUND_FINISH = 70;
/** Beyond that distance (m) from the axis, a house is drawn without its edges, balconies and chimneys. */
const PLAIN_FROM = { low: 0, medium: 450, high: 900, ultra: 1500 };
const HALL_WIDTH = 18;

/** Those that leave room for the race: the map also has the buildings of the resort, where the game sets its own finish. */
export function housesOf(course: Course, all: readonly House[]): House[] {
  const compound = finishCompound(course), end = course.length;
  return all.filter(h => {
    const half = Math.hypot(h.long, h.wide) / 2;
    if (h.z > end - 40 && h.z < end + compound.end + AROUND_FINISH + half && Math.abs(h.x - courseCenterX(end, course)) < AROUND_FINISH + half) return false;
    if (h.z < -60 - half || h.z > end + half) return true;
    return Math.min(...[-1, 0, 1].map(k => courseEdgeDistance(h.x, Math.max(0, Math.min(end, h.z + k * half)), course))) > BESIDE_NETS + half;
  });
}

/** The trees that no house covers. */
export function clearOfHouses(trees: readonly Tree[], houses: readonly House[]): Tree[] {
  const CELL = 40, cells = new Map<string, House[]>(), key = (x: number, z: number) => Math.floor(x / CELL) + ":" + Math.floor(z / CELL);
  for (const h of houses) for (const i of [-1, 0, 1]) for (const j of [-1, 0, 1]) { const k = key(h.x + i * CELL, h.z + j * CELL); cells.set(k, [...cells.get(k) ?? [], h]); }
  return trees.filter(t => !cells.get(key(t.x, t.z))?.some(h => {
    const dx = t.x - h.x, dz = t.z - h.z, along = dx * Math.sin(h.way) + dz * Math.cos(h.way), across = dx * Math.cos(h.way) - dz * Math.sin(h.way), crown = .08 * t.height;
    return Math.abs(along) < h.long / 2 + crown && Math.abs(across) < h.wide / 2 + crown;
  }));
}

/** Eaves and rise of the roof (m), as in the paintings of the houses further off. */
export function roofOf(h: Pick<House, "wide" | "tall">) {
  const rise = (h.wide > HALL_WIDTH ? .08 : .3) * h.wide;
  return { rise, eaves: Math.max(2.2, h.tall - rise) };
}
const chance = (h: House, k: number) => { const s = Math.sin(h.x * 12.9898 + h.z * 78.233 + k * 37.719) * 43758.5453; return s - Math.floor(s); };
/** The model nearest to a house in size, or one almost as near. */
export function modelOf(h: House) {
  const { eaves } = roofOf(h), off = (m: Model & { name: string }) => Math.abs(Math.log(h.long / m.long)) + Math.abs(Math.log(h.wide / m.wide)) + Math.abs(Math.log(eaves / m.eaves));
  const list = MODELS.filter(m => (m.name === "hall") === h.wide > HALL_WIDTH);
  return list.map((m, k) => ({ m, off: off(m) + .3 * chance(h, k) })).sort((a, b) => a.off - b.off)[0].m;
}

export interface Shape { positions: number[]; normals: number[]; uvs: number[]; colors: number[]; indices: number[] }
/** The shape of a house. `full`: with the thickness of its roof, its balconies and its chimneys. */
export function buildHouse(h: House, full: boolean, out: Shape) {
  const m = modelOf(h), { eaves, rise } = roofOf(h), A = [Math.sin(h.way), Math.cos(h.way)], L = h.long / 2, W = h.wide / 2, grow = eaves / m.eaves;
  const warm = chance(h, 9), dim = .82 + .18 * chance(h, 10), tint = [dim, dim * (1 - .05 * warm), dim * (1 - .14 * warm)], none = [1, 1, 1];
  type P = readonly [along: number, across: number, up: number];
  const place = ([a, b, up]: P) => [h.x + a * A[0] + b * A[1], h.y + up, h.z + a * A[1] - b * A[0]];
  /** A flat face, its corners counter-clockwise for who looks at it; `at`: where each of them is in the picture, from its left and from its foot (0 to 1). */
  const face = (corners: readonly P[], rect: Rect, at: readonly (readonly [number, number])[], colour: readonly number[]) => {
    const p = corners.map(place), u = [0, 1, 2].map(k => p[1][k] - p[0][k]), v = [0, 1, 2].map(k => p[2][k] - p[0][k]);
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], long = Math.hypot(...n) || 1, first = out.positions.length / 3;
    p.forEach((q, k) => {
      out.positions.push(...q); out.normals.push(n[0] / long, n[1] / long, n[2] / long); out.colors.push(...colour.map(c => Math.round(255 * c)), 255);
      out.uvs.push((rect[0] + at[k][0] * rect[2]) / sheet.width, (rect[1] + (1 - at[k][1]) * rect[3]) / sheet.height);
    });
    for (let k = 1; k + 1 < p.length; k++) out.indices.push(first, first + k, first + k + 1);
  };
  const flat = (corners: readonly P[], matter: "snow" | "beam" | "plaster", colour: readonly number[] = none) => face(corners, PLAIN[matter], corners.map(() => [.5, .5] as const), colour);
  // The four walls: `s` the end or the side, `i` from the left of the picture to its right.
  const FOOT = -2.5, whole = m.eaves + m.rise;
  for (const s of [-1, 1]) {
    const end = (i: number, up: number, more = 0): P => [s * (L + more), s * (i - .5) * h.wide, up], side = (i: number, up: number, more = 0): P => [-s * (i - .5) * h.long, s * (W + more), up];
    const ends = m.pictures[s < 0 ? "end-" : "end+"], sides = m.pictures[s < 0 ? "side-" : "side+"], g = m.eaves / whole;
    face([end(0, 0), end(1, 0), end(1, eaves), end(.5, eaves + rise), end(0, eaves)], ends, [[0, 0], [1, 0], [1, g], [.5, 1], [0, g]], tint);
    face([side(0, 0), side(1, 0), side(1, eaves), side(0, eaves)], sides, [[0, 0], [1, 0], [1, 1], [0, 1]], tint);
    for (const [wall, rect] of [[end, ends], [side, sides]] as const) face([wall(0, FOOT), wall(1, FOOT), wall(1, 0), wall(0, 0)], rect, [[0, 0], [1, 0], [1, .01], [0, .01]], tint);
    if (full) for (const [wall, rect, floors, width, tall] of [[end, ends, m.balconies[0], h.wide, whole], [side, sides, m.balconies[1], h.long, m.eaves]] as const) for (const k of floors) {
      const DEEP = 1.15, low = m.foot + k * m.floor - .18, high = Math.min(tall, low + 1.32), e = .25 / width, a = low * grow, b = high * grow;
      face([wall(e, a, DEEP), wall(1 - e, a, DEEP), wall(1 - e, b, DEEP), wall(e, b, DEEP)], rect, [[e, low / tall], [1 - e, low / tall], [1 - e, high / tall], [e, high / tall]], tint);
      flat([wall(e, a), wall(1 - e, a), wall(1 - e, a, DEEP), wall(e, a, DEEP)], "beam"); flat([wall(e, a), wall(e, a, DEEP), wall(e, b, DEEP), wall(e, b)], "beam"); flat([wall(1 - e, a, DEEP), wall(1 - e, a), wall(1 - e, b), wall(1 - e, b, DEEP)], "beam");
    }
  }
  // The roof: two slopes under the snow.
  const slope = rise / W, far = W + m.out, along = L + m.out, BOARDS = .24, SNOW = .42, roof = m.pictures.roof;
  for (const s of [-1, 1]) {
    // `t` from the edge of the roof to the ridge, `i` from the left of who looks up the slope, `up` over the boards.
    const at = (i: number, t: number, up: number): P => [-s * (i - .5) * 2 * along, s * far * (1 - t), eaves - slope * m.out + t * (rise + slope * m.out) + up], top = BOARDS + SNOW;
    face([at(0, 0, top), at(1, 0, top), at(1, 1, top), at(0, 1, top)], roof, [[0, 0], [1, 0], [1, 1], [0, 1]], none);
    flat([at(0, 0, full ? BOARDS : 0), at(1, 0, full ? BOARDS : 0), at(1, 0, top), at(0, 0, top)], "snow");
    for (const [i, turn] of [[0, 1], [1, 0]] as const) {
      const strip = (a: number, b: number) => { const q = [at(i, 0, a), at(i, 0, b), at(i, 1, b), at(i, 1, a)]; return turn ? q : q.reverse(); };
      flat(strip(full ? BOARDS : 0, top), "snow"); if (full) flat(strip(0, BOARDS), "beam");
    }
    if (!full) continue;
    flat([at(0, 0, 0), at(1, 0, 0), at(1, 0, BOARDS), at(0, 0, BOARDS)], "beam"); flat([at(0, 0, 0), at(0, 1, 0), at(1, 1, 0), at(1, 0, 0)], "beam");
    for (let k = 0; k < m.chimneys; k += 2) {
      const a = -s * (-.5 + .62 * k) * L, b = s * .28 * W, foot = eaves + rise * .72, head = foot + 1.75, q = (x: number, y: number, up: number): P => [a + x * .38, b + y * .38, up];
      for (const [x, y] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) flat([q(x + y, y - x, foot), q(x - y, y + x, foot), q(x - y, y + x, head), q(x + y, y - x, head)], "plaster", tint);
      flat([q(-1, -1, head), q(1, -1, head), q(1, 1, head), q(-1, 1, head)], "snow");
    }
  }
}

/** Houses drawn at once: a village is a few hundred metres wide, and the camera sees only a part of the valley. */
const BLOCK = 600;
export class Village {
  private texture: pc.Texture;
  private constructor(private app: pc.AppBase, picture: ImageBitmap) {
    this.texture = new pc.Texture(app.graphicsDevice, { name: "Houses lit by Blender", width: picture.width, height: picture.height, format: pc.PIXELFORMAT_SRGBA8, mipmaps: true, anisotropy: 8,
      minFilter: pc.FILTER_LINEAR_MIPMAP_LINEAR, magFilter: pc.FILTER_LINEAR, addressU: pc.ADDRESS_CLAMP_TO_EDGE, addressV: pc.ADDRESS_CLAMP_TO_EDGE });
    this.texture.setSource(picture);
  }
  static async load(app: pc.AppBase, url: string) {
    const answer = await fetch(url);
    if (!answer.ok) throw new Error(`${url}: ${answer.status}`);
    return new Village(app, await createImageBitmap(await answer.blob(), { colorSpaceConversion: "none" }));
  }
  build(parent: pc.Entity, houses: readonly House[], course: Course, quality: Quality, layer: number) {
    const material = new pc.StandardMaterial(), blocks = new Map<string, House[]>();
    material.name = "Houses of the valley"; material.diffuseMap = this.texture; material.diffuseVertexColor = true;
    material.gloss = .12; material.specular = new pc.Color(.02, .02, .02); material.update();
    for (const h of houses) { const key = Math.floor(h.x / BLOCK) + ":" + Math.floor(h.z / BLOCK); blocks.set(key, [...blocks.get(key) ?? [], h]); }
    const meshInstances = [...blocks.values()].map(block => {
      const shape: Shape = { positions: [], normals: [], uvs: [], colors: [], indices: [] };
      for (const h of block) buildHouse(h, Math.hypot(h.x - courseCenterX(Math.max(0, Math.min(course.length, h.z)), course), h.z - Math.max(0, Math.min(course.length, h.z))) < PLAIN_FROM[quality], shape);
      const mesh = new pc.Mesh(this.app.graphicsDevice);
      mesh.setPositions(shape.positions); mesh.setNormals(shape.normals); mesh.setUvs(0, shape.uvs); mesh.setColors32(shape.colors); mesh.setIndices(shape.indices); mesh.update(pc.PRIMITIVE_TRIANGLES);
      return new pc.MeshInstance(mesh, material);
    });
    // Far from the camera their shade on the snow is that of forest/shade.ts, or that of the painting.
    const entity = new pc.Entity("Houses of the valley"), near = layer === pc.LAYERID_WORLD;
    entity.addComponent("render", { meshInstances, layers: [layer], castShadows: near && quality !== "low", receiveShadows: near });
    parent.addChild(entity);
    return { entity, material };
  }
  destroy() { this.texture.destroy(); }
}
