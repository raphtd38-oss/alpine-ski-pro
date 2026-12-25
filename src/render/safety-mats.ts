import * as pc from "playcanvas";
import { courseSite } from "../game/course";
import type { FinishCompound } from "../game/finish-compound";
import type { Course } from "../game/types";
import { EVENT_TITLES, SITE_TITLES } from "./event-titles";
import { rng } from "./geometry";
import type { V3 } from "./mesh-batch";

/**
 * Safety mats along the start ramp and round the finish: blocks of foam in
 * covers of coated fabric, whose folds, seams and straps are made in
 * scripts/start/mats.py. Here they are set end to end on the snow, printed for
 * the event, and the snow is banked up against them.
 */
export const MATS_URL = "assets/start/mats.glb";
/** The mats of the file (m): from one to the next, height and depth of the foam. */
export const MAT = { pitch: 1.997, height: 1.22, depth: .56 } as const;
/** How deep they stand in the snow, and how far they lean where it falls away across the row. */
export const SUNK = .06, LEAN = .12;

/** A mat of the file. Its own axes: x along the row, y up, z toward the racers. */
export interface MatShape {
  positions: ArrayLike<number>; normals: ArrayLike<number>; indices: ArrayLike<number>;
  /** Places on the sheet of folds and seams; places on the panels of the cover. */
  uvs: ArrayLike<number>; panels: ArrayLike<number>;
}
/** Panels of the cover, as `panels` numbers them: fifths of its second coordinate. */
const FRONT = 0, PANELS = 5, MARGIN = .1;

type Ground = (x: number, z: number) => number;
type Line = readonly (readonly [number, number])[];
const plus = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (v: V3): V3 => { const l = Math.hypot(...v) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const mix = (a: V3, b: V3, k: number): V3 => plus(plus([0, 0, 0], a, 1 - k), b, k);

/** A row of mats: its line on the ground, with the racers on its left, and what share of the
 * length that is left over, shorter than a mat, stays free before the first one. */
export interface Row { line: Line; spare?: number }
/** Along the start ramp, in the start frame: from the corners of a house `half` wide on each side, whose
 * front is at `front`, opening down the hill. The mats there are a little smaller. */
export const RAMP_SCALE = .85;
export function rampRows(half: number, front: number): Row[] {
  return [-1, 1].map(s => {
    const line: [number, number][] = [];
    for (let z = front + .2; z <= front + 17.3; z += .9) line.push([s * (half + .35 + Math.pow(Math.max(0, z - front - 2.5) / 15, 1.5) * 5.5), z]);
    return s < 0 ? { line } : { line: line.reverse(), spare: 1 };
  });
}
/** Down one side of the runout, round its end and up the other side. */
export const finishRow = ({ line, barrier }: FinishCompound): Row => ({ line: barrier(1).map(([u, v]) => [line.x + u, line.z + v] as const), spare: .5 });

/** Where two mats meet: the foot of their faces, along the row there, and toward the racers. */
export interface Joint { at: V3; along: V3; out: V3 }
/** A mat in its row: its own axes and its origin, between two joints. */
export interface Placed { x: V3; y: V3; z: V3; at: V3; from: Joint; to: Joint }
/** Mats set end to end on the snow, the foot of their faces on the line of the row. */
export function setMats({ line, spare = 0 }: Row, ground: Ground, scale = 1): Placed[] {
  const step = MAT.pitch * scale, run = [0];
  for (let k = 1; k < line.length; k++) run.push(run[k - 1] + Math.hypot(line[k][0] - line[k - 1][0], line[k][1] - line[k - 1][1]));
  const total = run[run.length - 1];
  const at = (s: number): V3 => {
    let k = 1;
    while (k < run.length - 1 && run[k] < s) k++;
    const f = (s - run[k - 1]) / (run[k] - run[k - 1] || 1), x = line[k - 1][0] + (line[k][0] - line[k - 1][0]) * f, z = line[k - 1][1] + (line[k][1] - line[k - 1][1]) * f;
    return [x, ground(x, z), z];
  };
  /** Joints from `start` on, each a mat's length from the last, and how much of the line is left. */
  const march = (start: number, end: number) => {
    const joints = [at(start)];
    for (let s = start; ;) {
      const last = joints[joints.length - 1], short = (to: number) => Math.hypot(...plus(at(to), last, -1)) < step;
      let far = s + step * .7;
      while (far <= end && short(far)) far += step * .1;
      if (far > end) return { joints, left: total - s };
      let near = far - step * .1;
      for (let k = 0; k < 14; k++) { const half = (near + far) / 2; if (short(half)) near = half; else far = half; }
      joints.push(at(s = far));
    }
  };
  let { joints: feet, left } = march(0, total);
  // Elsewhere on the slope the same mats may need a few more centimetres.
  if (spare > 0) feet = march(left * spare, total + step * .15).joints.slice(0, feet.length);
  const ways = feet.slice(1).map((foot, k) => unit(plus(foot, feet[k], -1)));
  const joints = ways.length ? feet.map((foot, k): Joint => {
    const along = unit(plus(ways[Math.max(0, k - 1)], ways[Math.min(ways.length - 1, k)]));
    return { at: foot, along, out: unit(cross([0, 1, 0], along)) };
  }) : [];
  return ways.map((way, k) => {
    // The racers read a row from left to right against its line.
    const x: V3 = [-way[0], -way[1], -way[2]], level = unit(cross(x, [0, 1, 0])), up = cross(level, x), middle = mix(feet[k], feet[k + 1], .5);
    const deep = MAT.depth * scale, front = ground(middle[0], middle[2]), back = ground(middle[0] - level[0] * deep, middle[2] - level[2] * deep);
    const lean = Math.max(-LEAN, Math.min(LEAN, Math.atan2(front - back, deep))), c = Math.cos(lean), s = Math.sin(lean);
    const y = plus(plus([0, 0, 0], up, c), level, -s), z = plus(plus([0, 0, 0], level, c), up, s), at = plus(plus(middle, z, -deep / 2), y, -SUNK);
    // Where the ground is not flat enough it is dug in, until no corner of its foot shows.
    const corners = [-1, 1].flatMap(a => [-1, 1].map(b => plus(plus(at, x, a * step / 2), z, b * deep / 2)));
    const dug = Math.max(0, .02 + Math.max(...corners.map(p => p[1] - ground(p[0], p[2]))));
    return { x, y, z, at: plus(at, y, -dug), from: joints[k], to: joints[k + 1] };
  });
}

/** Cells of the printed sheet: twelve faces that the racers read one after the other, and the plain cover under them. */
export const PRINT = { width: 2048, height: 1024, columns: 4, rows: 3, cell: [512, 314] as const, plain: [24, 962, 2000, 44] as const };
const cells = PRINT.columns * PRINT.rows;
/** The mats of a row as one mesh. */
export function rowOf(shapes: readonly MatShape[], placed: readonly Placed[], scale = 1) {
  const count = placed.map((_, k) => shapes[k % shapes.length]), total = count.reduce((n, s) => n + s.positions.length / 3, 0);
  const positions = new Float32Array(total * 3), normals = new Float32Array(total * 3), uvs = new Float32Array(total * 2), print = new Float32Array(total * 2), indices: number[] = [];
  const [w, h] = PRINT.cell, [px, py, pw, ph] = PRINT.plain;
  let n = 0;
  placed.forEach((mat, k) => {
    const shape = count[k], cell = (cells - 1 - k % cells), left = cell % PRINT.columns * w, top = Math.floor(cell / PRINT.columns) * h, first = n;
    const way: V3 = [-mat.x[0], -mat.x[1], -mat.x[2]];
    for (let i = 0; i < shape.positions.length / 3; i++, n++) {
      const turn = (v: ArrayLike<number>, size: number) => plus(plus(plus([0, 0, 0], mat.x, v[i * 3] * size), mat.y, v[i * 3 + 1] * size), mat.z, v[i * 3 + 2] * size);
      let p = plus(mat.at, turn(shape.positions, scale));
      // Foam gives way where the next mat is: neither goes past the plane between them.
      const over = .002 - dot(plus(p, mat.from.at, -1), mat.from.along);
      if (over > 0) p = plus(p, way, over / dot(way, mat.from.along));
      const past = dot(plus(p, mat.to.at, -1), mat.to.along) + .002;
      if (past > 0) p = plus(p, way, -past / dot(way, mat.to.along));
      positions.set(p, n * 3); normals.set(turn(shape.normals, 1), n * 3);
      uvs[n * 2] = shape.uvs[i * 2]; uvs[n * 2 + 1] = shape.uvs[i * 2 + 1];
      const u = shape.panels[i * 2], v = shape.panels[i * 2 + 1] * PANELS, panel = Math.min(PANELS - 1, Math.floor(v)), t = 1 - (v - panel - MARGIN) / (1 - 2 * MARGIN);
      print[n * 2] = (panel === FRONT ? left + u * w : px + u * pw) / PRINT.width;
      print[n * 2 + 1] = (panel === FRONT ? top + t * h : py + t * ph) / PRINT.height;
    }
    for (let i = 0; i < shape.indices.length; i++) indices.push(first + shape.indices[i]);
  });
  return { positions, normals, uvs, print, indices };
}

/** Section of the snow against a mat: distance from its face (m), share of the height there, and how lumpy it is. */
const BANK = [[-.07, 1, 0], [.03, .95, .5], [.10, .78, 1], [.18, .53, 1], [.27, .29, .8], [.37, .11, .4], [.50, 0, 0]] as const;
/** Sections along a mat, on the side of the racers and behind. */
const STATIONS = [10, 4] as const;
/** Smooth noise from 0 to 1 along a row. */
const drift = (seed: number) => {
  const r = rng(seed), knots = Array.from({ length: 64 }, r);
  return (s: number) => { const i = Math.floor(s), f = s - i, k = f * f * (3 - 2 * f); return knots[i & 63] * (1 - k) + knots[i + 1 & 63] * k; };
};
/** Snow that skis, wind and shovels left against a row, on both sides of it. `out` turns the normals of its outer edge into those of the ground. */
export function banksOf(placed: readonly Placed[], ground: Ground, scale = 1) {
  const positions: number[] = [], normals: number[] = [], indices: number[] = [], across = BANK.length;
  if (!placed.length) return { positions, normals, indices };
  [1, -1].forEach((side, s) => {
    const high = drift(31 + s), rough = drift(57 + s), wide = drift(83 + s), lumps = BANK.map((_, j) => drift(101 + 7 * j + s)), first = positions.length / 3;
    for (let i = 0; i <= placed.length * STATIONS[s]; i++) {
      const m = i / STATIONS[s], k = Math.min(placed.length - 1, Math.floor(m)), f = m - k, { from, to } = placed[k];
      const out = unit(mix(from.out, to.out, f)), face = plus(mix(from.at, to.at, f), out, side > 0 ? 0 : -MAT.depth * scale);
      // It thins out at both ends of the row.
      const end = Math.min(1, m * 2, (placed.length - m) * 2), deep = (.035 + (side > 0 ? .20 : .13) * high(m * 1.3) ** 1.8 + .05 * rough(m * 3.7)) * scale * end * (2 - end), reach = .55 + 1.1 * wide(m * 1.9);
      BANK.forEach(([d, h, lump], j) => {
        const p = plus(face, out, side * d * (d > 0 ? reach : 1));
        positions.push(p[0], ground(p[0], p[2]) + (h > 0 ? h * deep + lump * (.022 + .40 * deep) * (lumps[j](m * STATIONS[s] * .83 + j * 5.3) - .4) : -.02), p[2]);
      });
      if (i) for (let j = 0; j < across - 1; j++) {
        const a = first + (i - 1) * across + j, b = a + across;
        indices.push(...side > 0 ? [a, b, a + 1, a + 1, b, b + 1] : [a, a + 1, b, a + 1, b + 1, b]);
      }
    }
  });
  normals.push(...pc.calculateNormals(positions, indices));
  // Its edge lies in the snow around it and takes its light.
  for (let v = across - 1; v < positions.length / 3; v += across) {
    const x = positions[v * 3], z = positions[v * 3 + 2], e = .4, slope = unit([ground(x - e, z) - ground(x + e, z), 2 * e, ground(x, z - e) - ground(x, z + e)]);
    normals.splice(v * 3, 3, ...slope);
  }
  return { positions, normals, indices };
}

/** The snow of the piste: its material, and the vertex colour that it wants at a place of the world. */
export interface Snow { material: pc.StandardMaterial; tint(x: number, z: number): readonly [number, number, number, number] }

export class SafetyMats {
  /** Made here, to be destroyed with the scenery. */
  readonly material: pc.StandardMaterial;
  readonly texture: pc.Texture;
  private readonly shapes: MatShape[];
  constructor(private readonly app: pc.AppBase, file: pc.Asset, course: Course, private readonly snow: Snow) {
    const resource = file.resource as pc.ContainerResource & { materials: pc.Asset[] }, parts = resource.instantiateRenderEntity();
    this.shapes = ["mat 0", "mat 1"].map(name => {
      const mesh = (parts.findByName(name) as pc.Entity).render!.meshInstances[0].mesh!;
      const positions: number[] = [], normals: number[] = [], uvs: number[] = [], panels: number[] = [], indices: number[] = [];
      mesh.getPositions(positions); mesh.getNormals(normals); mesh.getUvs(0, uvs); mesh.getUvs(1, panels); mesh.getIndices(indices);
      return { positions, normals, uvs, panels, indices };
    });
    parts.destroy();
    this.texture = printed(app, SITE_TITLES[courseSite(course) ?? ""] ?? "ALPINE SKI PRO", EVENT_TITLES[course.id]);
    // The sheet of the file holds what every cover has: its folds, seams, straps and wear.
    const m = this.material = (resource.materials[0].resource as pc.StandardMaterial).clone();
    m.name = "Safety mats";
    m.diffuseDetailMap = m.diffuseMap; m.diffuseDetailMapUv = 0; m.diffuseDetailMode = pc.DETAILMODE_MUL;
    m.diffuseMap = this.texture; m.diffuseMapUv = 1;
    m.metalnessMap = null; m.metalness = 0;
    m.update();
  }
  /** Rows of mats and the snow at their foot. `world`: from the axes of `parent` to those of the course. */
  lay(parent: pc.Entity, name: string, rows: readonly Row[], ground: Ground, { scale = 1, castShadows = true, world = (x: number, z: number): readonly [number, number] => [x, z] } = {}) {
    const placed = rows.map(row => setMats(row, ground, scale));
    const mats = this.merge(placed.map(row => rowOf(this.shapes, row, scale)).map(({ print, ...row }) => ({ ...row, second: print })));
    this.draw(parent, name, mats, this.material, castShadows);
    const snow = this.merge(placed.map(row => {
      const { positions, normals, indices } = banksOf(row, ground, scale), uvs: number[] = [], colours: number[] = [];
      for (let k = 0; k < positions.length; k += 3) {
        const [x, z] = world(positions[k], positions[k + 2]);
        uvs.push(x / 2, z / 3); colours.push(...this.snow.tint(x, z));
      }
      return { positions, normals, indices, uvs, colours };
    }));
    this.draw(parent, name + ", snow at their foot", snow, this.snow.material, false);
  }
  private merge(parts: { positions: ArrayLike<number>; normals: ArrayLike<number>; uvs: ArrayLike<number>; indices: ArrayLike<number>; second?: ArrayLike<number>; colours?: ArrayLike<number> }[]) {
    const all = { positions: [] as number[], normals: [] as number[], uvs: [] as number[], indices: [] as number[], second: [] as number[], colours: [] as number[] };
    for (const part of parts) {
      const first = all.positions.length / 3, put = (to: number[], from: ArrayLike<number> = [], add = 0) => { for (let k = 0; k < from.length; k++) to.push(from[k] + add); };
      put(all.positions, part.positions); put(all.normals, part.normals); put(all.uvs, part.uvs); put(all.second, part.second); put(all.colours, part.colours); put(all.indices, part.indices, first);
    }
    return all;
  }
  private draw(parent: pc.Entity, name: string, { positions, normals, uvs, indices, second, colours }: ReturnType<SafetyMats["merge"]>, material: pc.Material, castShadows: boolean) {
    if (!indices.length) return;
    const mesh = new pc.Mesh(this.app.graphicsDevice), entity = new pc.Entity(name);
    mesh.setPositions(positions); mesh.setNormals(normals); mesh.setUvs(0, uvs); mesh.setIndices(indices);
    if (second.length) mesh.setUvs(1, second);
    if (colours.length) {
      mesh.setColors(colours);
      mesh.setVertexStream(pc.SEMANTIC_TANGENT, pc.calculateTangents(positions, normals, uvs, indices), 4);
    }
    mesh.update(pc.PRIMITIVE_TRIANGLES);
    entity.addComponent("render", { meshInstances: [new pc.MeshInstance(mesh, material)], castShadows, receiveShadows: true });
    parent.addChild(entity);
  }
}

const NAVY = "#16315f", BLUE = "#1d58a6", LIME = "#a9cb3c", ICE = "#8fc4e6", WHITE = "#eef2f5";
/** What is printed on the faces: the event in white on blue, its place in blue on white. Invented identity, no real sponsor. */
function paint(canvas: HTMLCanvasElement, site: string, event: string) {
  const g = canvas.getContext("2d")!, [w, h] = PRINT.cell;
  canvas.width = PRINT.width; canvas.height = PRINT.height;
  const band = (row: number, from: number, to: number, colour: string, draw: (width: number) => void) => {
    g.save(); g.beginPath(); g.rect(from * w, row * h, (to - from) * w, h); g.clip(); g.translate(from * w, row * h);
    g.fillStyle = colour; g.fillRect(0, 0, (to - from) * w, h); draw((to - from) * w); g.restore();
  };
  const slash = (x: number, width: number, colour: string) => {
    g.fillStyle = colour; g.beginPath(); g.moveTo(x + h * .42, 0); g.lineTo(x + h * .42 + width, 0); g.lineTo(x + width, h); g.lineTo(x, h); g.fill();
  };
  const text = (s: string, x: number, size: number, colour: string, width: number) => {
    g.font = `italic 700 ${size}px "Barlow Condensed", Arial, sans-serif`; g.textAlign = "center"; g.textBaseline = "middle"; g.fillStyle = colour; g.fillText(s, x, h * .54, width);
  };
  g.fillStyle = NAVY; g.fillRect(0, 0, PRINT.width, PRINT.height);
  // Snow dust that the racers' skis threw on the foot of each face.
  const r = rng(77), dust = (row: number) => {
    for (let k = 0; k < 2600; k++) {
      const x = r() * PRINT.width, y = (row + 1) * h - 3 - 62 * r() ** 2.6 * (.35 + .65 * Math.sin(x * .013 + row * 2) ** 2), size = .6 + 2.6 * r() ** 3;
      g.fillStyle = `rgba(236,242,248,${(.25 + .6 * r()).toFixed(2)})`; g.beginPath(); g.ellipse(x, y, size * 1.3, size, 0, 0, 7); g.fill();
    }
  };
  band(0, 0, 3, BLUE, width => { text("ALPINE SKI PRO", width / 2 + 10, 262, WHITE, width - 90); });
  band(0, 3, 4, NAVY, () => { slash(60, 150, LIME); slash(236, 44, ICE); });
  band(1, 0, 4, WHITE, width => { slash(-190, 130, ICE); slash(width - 96, 150, ICE); text(site, width / 2 + 10, 236, NAVY, width - 250); });
  band(2, 0, 2, BLUE, width => { text(event, width / 2 + 6, 262, WHITE, width - 90); });
  band(2, 2, 4, NAVY, width => { slash(70, 150, LIME); slash(246, 44, ICE); text("ALPINE SKI PRO", width * .66, 128, WHITE, 520); });
  for (let row = 0; row < PRINT.rows; row++) dust(row);
}
function printed(app: pc.AppBase, site: string, event: string) {
  const canvas = document.createElement("canvas");
  paint(canvas, site, event);
  const texture = new pc.Texture(app.graphicsDevice, { name: "Safety mats print", mipmaps: true, anisotropy: 8, minFilter: pc.FILTER_LINEAR_MIPMAP_LINEAR, addressU: pc.ADDRESS_CLAMP_TO_EDGE, addressV: pc.ADDRESS_CLAMP_TO_EDGE });
  texture.setSource(canvas);
  // The lettering of the game may still be loading: print it again then.
  void document.fonts?.load(`italic 700 100px "Barlow Condensed"`).then(() => { if (texture.device) { paint(canvas, site, event); texture.setSource(canvas); } }, () => undefined);
  return texture;
}
