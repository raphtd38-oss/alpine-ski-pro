import type { VenetoTerrain } from "../../game/veneto-terrain";
import type { ConiferKind } from "../forest/looks";
import type { Tree } from "../forest/plan";

/** The mountains of a site, made by scripts/mountains (docs/MONTAGNES.md): what goes with their relief and their picture. */
export interface MountainsFile {
  version: 1; site: string; crs: string;
  /** Node 0,0 of the grid, in the north-west corner; metres between two nodes; nodes on a side. */
  east: number; north: number; step: number; nodes: number;
  /** Altitude of the zero of the game, and step of the heights in the file (m). */
  base: number; unit: number;
  /** Triangles met on the way down the tree of cuts; houses and trees at the end of the file. */
  marks: number; trees: number; houses: number;
  /** Trees of plan.ts whose shadows are in the picture, and the mark of their plan (scripts/mountains/mark.mjs). */
  woods: { trees: number; mark: number };
  /** Triangles drawn in the best qualities, then in the others. */
  triangles: [number, number]; milliradians: [number, number];
  /** Where Blender saw the mountains from: east, north, altitude. */
  painter: [number, number, number];
  /** Degrees over the horizon of the first and the last row of the picture; under -`fold` its rows are twice as high. */
  high: number; low: number; fold: number;
  width: number; height: number;
  /** Light of a white texel, by clear weather and under the clouds. */
  sun: number; clouds: number;
}
/** A part of the relief that is drawn at once. */
export interface Piece { places: Float32Array; corners: Uint16Array }

const PIECE = 8000;
/** Bytes that a tree takes in the file; their kinds, by number. */
const TREE = 8, KINDS: ConiferKind[] = ["spruce", "snowySpruce", "larch", "pine"];

/** Trees that stand on the painted ground further than those of plan.ts, where the race sees them from another side than the painter:
 * `share` of them, spread everywhere. Their shadows are in the picture. */
export function readTrees(file: MountainsFile, bytes: Uint8Array, share: number): Tree[] {
  const list = new DataView(bytes.buffer, bytes.byteOffset + bytes.length - TREE * file.trees);
  return Array.from({ length: Math.round(file.trees * share) }, (_, k) => {
    const at = k * TREE, look = list.getUint8(at + 7);
    return { x: list.getInt16(at, true) / 4, y: list.getInt16(at + 2, true) * file.unit, z: list.getInt16(at + 4, true) / 4,
      height: list.getUint8(at + 6) * .2, kind: KINDS[look & 3], seed: ((look >> 2) + .5) / 64 };
  });
}

/** A house beside the course: its place, the way of its ridge (rad, from +z towards +x), its length along it, its width, the height of its ridge (m). */
export interface House { x: number; y: number; z: number; way: number; long: number; wide: number; tall: number }
const HOUSE = 12;

/** Houses that the game builds itself, because the race sees them from another side than the painter (scripts/mountains/standing.py). */
export function readHouses(file: MountainsFile, bytes: Uint8Array): House[] {
  const list = new DataView(bytes.buffer, bytes.byteOffset + bytes.length - TREE * file.trees - HOUSE * file.houses);
  return Array.from({ length: file.houses }, (_, k) => {
    const at = k * HOUSE;
    return { x: list.getInt16(at, true) / 4, y: list.getInt16(at + 2, true) * file.unit, z: list.getInt16(at + 4, true) / 4, way: list.getUint8(at + 6) * Math.PI / 128,
      long: list.getUint8(at + 7) / 3, wide: list.getUint8(at + 8) / 3, tall: list.getUint8(at + 9) / 15 };
  });
}

/** Triangles of the relief, read down the tree of cuts: a right-angled triangle is cut in two from the middle of its long side, where a
 * measured node stands. `fine`: with the cuts that only the best qualities draw. Places are those of the game: metres from the start. */
export function readRelief(file: MountainsFile, bytes: Uint8Array, terrain: Pick<VenetoTerrain, "project">, fine: boolean): Piece[] {
  const n = file.nodes, side = n - 1, heights = bytes.subarray(Math.ceil(file.marks / 4), bytes.length - TREE * file.trees - HOUSE * file.houses), known = new Map<number, number>();
  const column: number[] = [], row: number[] = [], level: number[] = [], drawn: number[] = [];
  let met = 0, used = 0;
  const node = (i: number, j: number, h: number) => { known.set(j * n + i, column.length); column.push(i); row.push(j); level.push(h); return column.length - 1; };
  // The four corners of the region are rounded like the others: their heights open the file.
  const corner = () => { const h = (heights[used] | heights[used + 1] << 8) << 16 >> 16; used += 2; return h; };
  const nw = node(0, 0, corner()), ne = node(side, 0, corner()), sw = node(0, side, corner()), se = node(side, side, corner());
  const walk = (a: number, b: number, c: number, show: boolean) => {
    const mark = bytes[met >> 2] >> 2 * (met & 3) & 3;
    met++;
    if (mark < 2) { if (mark && show) drawn.push(a, b, c); return; }
    const i = column[a] + column[b] >> 1, j = row[a] + row[b] >> 1;
    let m = known.get(j * n + i);
    if (m === undefined) {
      let d = heights[used++];
      if (d === 128) { d = (heights[used] | heights[used + 1] << 8) << 16 >> 16; used += 2; } else d = d << 24 >> 24;
      m = node(i, j, (level[a] + level[b] >> 1) + d);
    }
    if (mark === 3 && !fine && show) { drawn.push(a, b, c); show = false; }
    walk(c, a, m, show);
    walk(b, c, m, show);
  };
  walk(nw, se, ne, true);
  walk(se, nw, sw, true);
  if (met !== file.marks || used !== heights.length) throw new Error(`Relief of ${file.site}: ${met} marks and ${used} heights read, ${file.marks} and ${heights.length} written`);
  const pieces: Piece[] = [], local = new Int32Array(column.length).fill(-1);
  for (let from = 0; from < drawn.length; from += PIECE * 3) {
    const to = Math.min(drawn.length, from + PIECE * 3), corners = new Uint16Array(to - from), mine: number[] = [];
    for (let k = from; k < to; k++) {
      const v = drawn[k];
      if (local[v] < 0) { local[v] = mine.length; mine.push(v); }
      corners[k - from] = local[v];
    }
    const places = new Float32Array(mine.length * 3);
    mine.forEach((v, k) => {
      const [x, z] = terrain.project(file.east + column[v] * file.step, file.north - row[v] * file.step);
      places[k * 3] = x; places[k * 3 + 1] = level[v] * file.unit; places[k * 3 + 2] = z;
      local[v] = -1;
    });
    pieces.push({ places, corners });
  }
  return pieces;
}
