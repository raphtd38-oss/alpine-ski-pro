import * as pc from "playcanvas";
import type { CortinaSurroundings } from "../game/cortina-surroundings";
import type { VenetoTerrain } from "../game/veneto-terrain";
import type { Quality } from "../game/types";
import { terrainLightTint, type measuredSun } from "./measured-light";

/**
 * The measured Dolomites around the Cortina LiDAR: Tofane, Pomagagnon,
 * Cristallo, Sorapiss, Antelao, Croda da Lago, Nuvolau... built from the
 * regional 50 m relief (Terrain Tiles) and ESA WorldCover fractions.
 *
 * No invented landform: every vertex is a measured node. Cells inside the
 * rendered LiDAR rectangle are skipped; the border nodes ARE LiDAR nodes.
 * Level of detail depends on the distance to the course; each chunk hangs a
 * skirt from its edges, as deep as the largest height change hidden by its
 * decimation, so that neighbouring chunks never show a crack.
 */
export interface ReliefColourInput {
  slope: number;      // tangent of the steepest slope
  tree: number;       // WorldCover tree share (0..1)
  rock: number;       // WorldCover bare/snow-ice/moss share (0..1)
  elevation: number;  // metres above sea level
  noise: number;      // 0..1, stable per node
}

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const smooth = (a: number, b: number, v: number) => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/** Winter colour of a measured node (linear-ish sRGB albedo, before light).
 * Dolomite walls steeper than ~40 degrees hold no snow; WorldCover bare
 * ground lowers that threshold (couloirs and scree under the walls).
 * Forest seen from kilometres away is dark spruce with snow between crowns. */
export function reliefBareness(slope: number, rock: number) {
  const threshold = .95 - .25 * clamp01(rock);     // tan 43.5 deg .. tan 35 deg
  // A wide transition: on 25-50 m cells a narrow one draws saw teeth.
  return smooth(threshold - .32, threshold + .36, slope);
}
export function reliefAlbedo(p: ReliefColourInput): [number, number, number] {
  // The 25-50 m regional relief smooths the walls; WorldCover bare ground
  // above the tree line marks them (scree under them stays snow-covered).
  const walls = clamp01(p.rock) * .75 * smooth(.38, .8, p.slope) * smooth(2050, 2400, p.elevation);
  const bare = Math.max(reliefBareness(p.slope, p.rock), walls);
  const forest = clamp01(p.tree) * (1 - bare) * smooth(2350, 2150, p.elevation);
  const snow: [number, number, number] = [.90 + .03 * p.noise, .925 + .025 * p.noise, .96 + .02 * p.noise];
  // Pale Dolomia Principale with warm ochre bands and grey shadows.
  const warm = .5 + .5 * Math.sin(p.elevation * .021 + p.noise * 3.1);
  const stone: [number, number, number] = [.66 + .08 * warm, .62 + .06 * warm, .56 + .03 * warm];
  const spruce: [number, number, number] = [.055, .085, .065];
  const crowns = forest * .88;                     // snow still shows between trees
  return [0, 1, 2].map(c => {
    const ground = snow[c] * (1 - bare) + stone[c] * bare;
    return ground * (1 - crowns) + spruce[c] * crowns;
  }) as [number, number, number];
}

interface ReliefChunk { i0: number; j0: number; i1: number; j1: number; step: number }

/** Distance from a game-space point to the race axis (start to finish). */
function axisDistance(x: number, z: number, length: number) {
  const t = Math.max(0, Math.min(length, z));
  return Math.hypot(x, z - t);
}

export function reliefChunks(env: CortinaSurroundings, terrain: VenetoTerrain, quality: Quality): ReliefChunk[] {
  const m = env.meta, size = 48, [li0, lj0, li1, lj1] = m.lidarInner;
  const scale = quality === "low" ? 2 : 1;
  const chunks: ReliefChunk[] = [];
  for (let j0 = 0; j0 < m.rows - 1; j0 += size) for (let i0 = 0; i0 < m.columns - 1; i0 += size) {
    const i1 = Math.min(m.columns - 1, i0 + size), j1 = Math.min(m.rows - 1, j0 + size);
    if (i0 >= li0 && i1 <= li1 && j0 >= lj0 && j1 <= lj1) continue; // fully LiDAR
    const ring = i1 >= li0 - 12 && i0 <= li1 + 12 && j1 >= lj0 - 12 && j0 <= lj1 + 12;
    const centre = env.node((i0 + i1) >> 1, (j0 + j1) >> 1);
    const [x, z] = terrain.project(centre.e, centre.n);
    const d = axisDistance(x, z, terrain.finishZ);
    let step = ring ? 1 : d < 4500 ? 1 : d < 8500 ? 2 : d < 14000 ? 4 : 8;
    if (!ring) step = Math.min(8, step * scale);
    chunks.push({ i0, j0, i1, j1, step });
  }
  return chunks;
}

const inside = (i: number, j: number, inner: readonly number[]) =>
  i >= inner[0] && i <= inner[2] && j >= inner[1] && j <= inner[3];

export function buildCortinaRelief(app: pc.Application, parent: pc.Entity, layer: pc.Layer,
  terrain: VenetoTerrain, env: CortinaSurroundings, quality: Quality,
  sun: ReturnType<typeof measuredSun>) {
  const m = env.meta, inner = m.lidarInner, base = terrain.meta.startElevation;
  const [de, dn] = terrain.meta.direction;
  // Sun direction in east/north.
  const se = sun.x * dn + sun.z * de, sn = -sun.x * de + sun.z * dn;
  const height = (i: number, j: number) => env.node(
    Math.max(0, Math.min(m.columns - 1, i)), Math.max(0, Math.min(m.rows - 1, j))).h;
  const visibility = (e: number, n: number, h: number) => {
    let horizon = -Infinity;
    for (const d of [70, 140, 260, 450, 750, 1150, 1700, 2500, 3600, 5200, 7500, 10500]) {
      horizon = Math.max(horizon, (env.elevation(e + se * d, n + sn * d) - h - 2) / d);
    }
    const t = clamp01((sun.rise - horizon + .06) / .12);
    return t * t * (3 - 2 * t);
  };
  const cache = new Map<number, { colour: [number, number, number]; normal: [number, number, number] }>();
  const shade = (i: number, j: number) => {
    const key = j * m.columns + i;
    let v = cache.get(key);
    if (v) return v;
    const p = env.node(i, j);
    const ge = (height(i + 1, j) - height(i - 1, j)) / (2 * m.spacing);
    const gn = (height(i, j - 1) - height(i, j + 1)) / (2 * m.spacing);
    // Game-frame gradient (x = east-ish lateral, z = along the course).
    const gx = ge * dn - gn * de, gz = ge * de + gn * dn;
    const length = Math.hypot(gx, 1, gz);
    const hash = Math.sin(i * 12.9898 + j * 78.233) * 43758.5453;
    const albedo = reliefAlbedo({ slope: Math.hypot(ge, gn), tree: p.tree, rock: p.rock,
      elevation: p.h, noise: hash - Math.floor(hash) });
    const tint = terrainLightTint(visibility(p.e, p.n, p.h));
    v = { colour: [albedo[0] * tint[0], albedo[1] * tint[1], albedo[2] * tint[2]],
      normal: [-gx / length, 1 / length, -gz / length] };
    cache.set(key, v);
    return v;
  };

  const material = new pc.StandardMaterial();
  material.name = "Measured Dolomites winter relief";
  material.diffuse = new pc.Color(1, 1, 1);
  material.diffuseVertexColor = true;
  material.useMetalness = true;
  material.metalness = 0;
  material.gloss = .22;
  material.useSkybox = quality !== "low";
  material.cull = pc.CULLFACE_NONE; // skirts are seen from both sides
  material.update();

  const entity = new pc.Entity("Measured Dolomites relief");
  parent.addChild(entity);
  const meshInstances: pc.MeshInstance[] = [];
  let triangles = 0;
  for (const c of reliefChunks(env, terrain, quality)) {
    const s = c.step;
    const is: number[] = [], js: number[] = [];
    for (let i = c.i0; i < c.i1; i += s) is.push(i);
    is.push(c.i1);
    for (let j = c.j0; j < c.j1; j += s) js.push(j);
    js.push(c.j1);
    const positions: number[] = [], normals: number[] = [], colours: number[] = [], indices: number[] = [];
    const index = new Map<number, number>();
    const vertex = (i: number, j: number, drop = 0) => {
      const key = (j * m.columns + i) * 2 + (drop ? 1 : 0);
      const known = index.get(key);
      if (known !== undefined && !drop) return known;
      const p = env.node(i, j), [x, z] = terrain.project(p.e, p.n), v = shade(i, j);
      positions.push(x, p.h - base - drop, z);
      normals.push(...v.normal);
      colours.push(...v.colour, 1);
      const k = positions.length / 3 - 1;
      if (!drop) index.set(key, k);
      return k;
    };
    for (let b = 0; b < js.length - 1; b++) for (let a = 0; a < is.length - 1; a++) {
      const i0 = is[a], i1 = is[a + 1], j0 = js[b], j1 = js[b + 1];
      // A cell is drawn unless all of it lies in the LiDAR rectangle.
      if (inside(i0, j0, inner) && inside(i1, j1, inner)) continue;
      const p = vertex(i0, j0), q = vertex(i1, j0), r = vertex(i0, j1), t = vertex(i1, j1);
      indices.push(p, r, q, q, r, t);
    }
    // Skirts: along every chunk edge and along the LiDAR border, hanging by
    // the largest height change between the coarse edge and the fine nodes.
    const skirt = (path: [number, number][]) => {
      for (let k = 0; k < path.length - 1; k++) {
        const [ia, ja] = path[k], [ib, jb] = path[k + 1];
        if (inside(ia, ja, inner) && inside(ib, jb, inner) &&
          !(ia === ib && (ia === inner[0] || ia === inner[2])) && !(ja === jb && (ja === inner[1] || ja === inner[3])))
          continue;
        const n = Math.max(Math.abs(ib - ia), Math.abs(jb - ja));
        const ha = height(ia, ja), hb = height(ib, jb);
        let deviation = 0;
        for (let f = 1; f < n; f++) {
          const i = ia + (ib - ia) * f / n, j = ja + (jb - ja) * f / n;
          deviation = Math.max(deviation, Math.abs(height(i, j) - (ha + (hb - ha) * f / n)));
        }
        // LiDAR border: the 5 m edge between two 50 m nodes (sampled at 10 m).
        if (ia === ib && (ia === inner[0] || ia === inner[2]) || ja === jb && (ja === inner[1] || ja === inner[3]))
          deviation = Math.max(deviation, lidarDeviation(terrain, env, ia, ja, ib, jb));
        const drop = deviation + 3 + s * 2;
        const a = vertex(ia, ja), b = vertex(ib, jb), a2 = vertex(ia, ja, drop), b2 = vertex(ib, jb, drop);
        indices.push(a, a2, b, b, a2, b2);
      }
    };
    const top = is.map(i => [i, c.j0] as [number, number]), bottom = is.map(i => [i, c.j1] as [number, number]);
    const left = js.map(j => [c.i0, j] as [number, number]), right = js.map(j => [c.i1, j] as [number, number]);
    for (const edge of [top, bottom, left, right]) skirt(edge);
    // Inner LiDAR border crossing this chunk.
    for (const ib of [inner[0], inner[2]]) if (ib > c.i0 && ib < c.i1)
      skirt(js.filter(j => j >= inner[1] && j <= inner[3]).map(j => [ib, j] as [number, number]));
    for (const jb of [inner[1], inner[3]]) if (jb > c.j0 && jb < c.j1)
      skirt(is.filter(i => i >= inner[0] && i <= inner[2]).map(i => [i, jb] as [number, number]));
    if (!indices.length) continue;
    const mesh = new pc.Mesh(app.graphicsDevice);
    mesh.setPositions(positions);
    mesh.setNormals(normals);
    mesh.setColors(colours);
    mesh.setIndices(indices);
    mesh.update(pc.PRIMITIVE_TRIANGLES);
    const instance = new pc.MeshInstance(mesh, material);
    meshInstances.push(instance);
    triangles += indices.length / 3;
  }
  entity.addComponent("render", { meshInstances, layers: [layer.id], castShadows: false, receiveShadows: false });
  return { entity, material, triangles, chunks: meshInstances.length };
}

/** Largest gap between the straight regional edge and the LiDAR edge. */
function lidarDeviation(terrain: VenetoTerrain, env: CortinaSurroundings,
  ia: number, ja: number, ib: number, jb: number) {
  const a = env.node(ia, ja), b = env.node(ib, jb), base = terrain.meta.startElevation;
  let worst = 0;
  for (let f = 1; f < 10 * Math.max(Math.abs(ib - ia), Math.abs(jb - ja)); f++) {
    const t = f / (10 * Math.max(Math.abs(ib - ia), Math.abs(jb - ja)));
    const e = a.e + (b.e - a.e) * t, n = a.n + (b.n - a.n) * t;
    const [x, z] = terrain.project(e, n);
    worst = Math.max(worst, Math.abs(terrain.height(x, z) + base - (a.h + (b.h - a.h) * t)));
  }
  return worst;
}
