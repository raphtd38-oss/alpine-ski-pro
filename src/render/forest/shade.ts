import type { House } from "../mountains/relief";
import { roofOf } from "../village";
import type { VenetoTerrain } from "../../game/veneto-terrain";
import { LOOKS, lookOf, type ConiferKind } from "./looks";
import type { Tree } from "./plan";

/** Way to the sun, 1 long on the ground, and how much it rises meanwhile. */
export type SunWay = readonly [x: number, rise: number, z: number];
/** Light passes between the branches, all the more near their tips: a crown stops as much as a full cone this wide at its foot,
 * against the longest branch (measured on the pictures of the trees). */
const SOLID: Record<ConiferKind, number> = { spruce: .54, snowySpruce: .56, larch: .26, pine: .68 };
/** Metres between two points of the map of the shade. */
export const SHADE_STEP = 2;

const crown = (tree: Tree) => { const look = LOOKS[lookOf(tree.kind, tree.seed).look]; return SOLID[tree.kind] * look.radius * tree.height / look.height; };

/** For each tree, the part of its height, from the foot, that the trees in front of it keep from the sun: beyond
 * the reach of the shadow maps, it is what tells a forest from a carpet. `mountains`: altitude of the top of their shade. */
export function shadeOfTrees(trees: readonly Tree[], [sx, rise, sz]: SunWay, mountains: (x: number, z: number) => number = () => -Infinity): Float32Array {
  const n = trees.length, along = new Float32Array(n), across = new Float32Array(n), wide = new Float32Array(n), out = new Float32Array(n);
  if (!n) return out;
  let low = Infinity, left = Infinity, high = -Infinity, right = -Infinity, tallest = 0;
  trees.forEach((t, i) => {
    along[i] = t.x * sx + t.z * sz; across[i] = t.x * sz - t.z * sx; wide[i] = crown(t);
    low = Math.min(low, along[i]); high = Math.max(high, along[i]); left = Math.min(left, across[i]); right = Math.max(right, across[i]);
    tallest = Math.max(tallest, t.height);
  });
  // Cells of 8 m, their rows towards the sun.
  const CELL = 8, rows = Math.floor((high - low) / CELL) + 1, columns = Math.floor((right - left) / CELL) + 1;
  const first = new Int32Array(rows * columns).fill(-1), next = new Int32Array(n);
  for (let i = 0; i < n; i++) { const k = Math.floor((across[i] - left) / CELL) * rows + Math.floor((along[i] - low) / CELL); next[i] = first[k]; first[k] = i; }
  // On a slope that faces away from the sun, a shadow goes further than on the level.
  const reach = Math.min(90, 1.6 * tallest / rise);
  for (let i = 0; i < n; i++) {
    const a = along[i], b = across[i], foot = trees[i].y;
    let top = Math.max(foot, mountains(trees[i].x, trees[i].z));
    const c0 = Math.max(0, Math.floor((b - 5 - left) / CELL)), c1 = Math.min(columns - 1, Math.floor((b + 5 - left) / CELL));
    const r0 = Math.floor((a - low) / CELL), r1 = Math.min(rows - 1, Math.floor((a + reach - low) / CELL));
    for (let c = c0; c <= c1; c++) for (let r = r0; r <= r1; r++) for (let j = first[c * rows + r]; j >= 0; j = next[j]) {
      const d = along[j] - a, off = Math.abs(across[j] - b);
      if (d <= .5 || off >= wide[j]) continue;
      const h = trees[j].y + trees[j].height * (1 - off / wide[j]) - d * rise;
      if (h > top) top = h;
    }
    out[i] = Math.min(1.2, (top - foot) / trees[i].height);
  }
  return out;
}

/** The shadows of the trees and of the houses on the ground that the camera of the race draws, seen from above: a map of its window
 * (north at the top), 255 where the sun comes. The second number of each point is the light of the sky under the crowns. */
export function shadeOnGround(terrain: VenetoTerrain, trees: readonly Tree[], [sx, rise, sz]: SunWay, houses: readonly House[] = []) {
  const m = terrain.meta, w = m.nativeWindow ?? [0, 0, m.columns - 1, m.rows - 1];
  const west = m.east + m.spacing * w[0], north = m.north - m.spacing * w[1];
  const width = Math.round((w[2] - w[0]) * m.spacing / SHADE_STEP), height = Math.round((w[3] - w[1]) * m.spacing / SHADE_STEP);
  const sun = new Float32Array(width * height), sky = new Float32Array(width * height), ground = new Float32Array(width * height);
  for (let j = 0; j < height; j++) for (let i = 0; i < width; i++) ground[j * width + i] = terrain.height(...terrain.project(west + SHADE_STEP * (i + .5), north - SHADE_STEP * (j + .5)));
  const [e0, n0] = terrain.unproject(0, 0), [ex, nx] = terrain.unproject(1, 0).map((v, k) => v - [e0, n0][k]), [ez, nz] = terrain.unproject(0, 1).map((v, k) => v - [e0, n0][k]);
  // One metre away from the sun, and one metre across, on the map.
  const du = -(sx * ex + sz * ez) / SHADE_STEP, dv = (sx * nx + sz * nz) / SHADE_STEP;
  const point = (u: number, v: number) => u >= 0 && v >= 0 && u < width && v < height ? Math.floor(v) * width + Math.floor(u) : -1;
  const put = (map: Float32Array, u: number, v: number, much: number) => { const k = point(u, v); if (k >= 0 && map[k] < much) map[k] = much; };
  const STRIDE = 1.5;
  for (const tree of trees) {
    const radius = crown(tree), u = (e0 + tree.x * ex + tree.z * ez - west) / SHADE_STEP, v = (north - n0 - tree.x * nx - tree.z * nz) / SHADE_STEP;
    if (u < -60 || v < -60 || u > width + 60 || v > height + 60) continue;
    for (let d = 0; d < 90; d += STRIDE) {
      const k = point(u + du * d, v + dv * d);
      if (k < 0) continue;
      // The light that grazes the tree at this height comes down here.
      const up = (ground[k] - tree.y + d * rise) / tree.height;
      if (up >= 1) break;
      const half = radius * (1 - Math.max(0, up)), much = Math.min(1, 2 * half / SHADE_STEP);
      for (let l = STRIDE / 2 - Math.max(half, STRIDE / 2); l < half; l += STRIDE) put(sun, u + du * d + dv * l, v + dv * d - du * l, much);
    }
    const under = 2.7 * radius;
    for (let a = -under; a <= under; a += STRIDE) for (let b = -under; b <= under; b += STRIDE) put(sky, u + a / SHADE_STEP, v + b / SHADE_STEP, 1 - .6 * Math.hypot(a, b) / under);
  }
  for (const h of houses) {
    const { eaves, rise: ridge } = roofOf(h), L = h.long / 2 + .8, W = h.wide / 2 + .8, sin = Math.sin(h.way), cos = Math.cos(h.way), reach = Math.hypot(L, W) + (eaves + ridge) / rise;
    const u = (e0 + h.x * ex + h.z * ez - west) / SHADE_STEP, v = (north - n0 - h.x * nx - h.z * nz) / SHADE_STEP, far = Math.ceil(reach / SHADE_STEP);
    for (let j = Math.max(0, Math.floor(v) - far); j < Math.min(height, v + far); j++) for (let i = Math.max(0, Math.floor(u) - far); i < Math.min(width, u + far); i++) {
      const [x, z] = terrain.project(west + SHADE_STEP * (i + .5), north - SHADE_STEP * (j + .5)), k = j * width + i;
      const along = (dx: number, dz: number) => dx * sin + dz * cos, across = (dx: number, dz: number) => dx * cos - dz * sin;
      const gap = Math.hypot(Math.max(0, Math.abs(along(x - h.x, z - h.z)) - L), Math.max(0, Math.abs(across(x - h.x, z - h.z)) - W));
      sky[k] = Math.max(sky[k], .6 * Math.exp(-gap / 2.5));
      // On the way to the sun, the first metres are those that the house can hide.
      for (let d = 0; d < reach; d++) {
        const dx = x + d * sx - h.x, dz = z + d * sz - h.z, b = Math.abs(across(dx, dz));
        if (Math.abs(along(dx, dz)) < L && b < W && ground[k] - h.y + d * rise < eaves + ridge * (1 - b / W) + .6) { sun[k] = 1; break; }
      }
    }
  }
  const data = new Uint8Array(width * height * 4);
  // The edge of a shadow is not that of a point of the map: each takes a little from those around.
  [sun, sky].forEach((map, k) => {
    for (let j = 0; j < height; j++) for (let i = 0; i < width; i++) {
      let sum = 0;
      for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
        const p = Math.max(0, Math.min(width - 1, i + a)), q = Math.max(0, Math.min(height - 1, j + b));
        sum += map[q * width + p] * (a ? 1 : 4) * (b ? 1 : 4);
      }
      data[(j * width + i) * 4 + k] = Math.round(255 * (1 - sum / 36));
    }
  });
  for (let k = 3; k < data.length; k += 4) data[k] = 255;
  return { width, height, data };
}
