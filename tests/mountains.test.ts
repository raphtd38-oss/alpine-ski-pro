// The mountains around the pistes, painted by Blender (docs/MONTAGNES.md): their files, and how the game reads them.
import { readFileSync, statSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { COURSES } from "../src/game/course";
import { activeVenetoTerrain } from "../src/game/veneto-terrain";
import { plantBeyond } from "../src/render/forest/plan";
import { measuredSun } from "../src/render/measured-light";
import { Mountains } from "../src/render/mountains/mountains";
import { readRelief, readTrees, type MountainsFile, type Piece } from "../src/render/mountains/relief";
import { MOUNTAINS_CHUNKS } from "../src/render/mountains/shader";
import { markOf } from "../scripts/mountains/mark.mjs";
import { loadCourse } from "./drawn-run";
import { nullApp } from "./null-app";
import { from, PLACES } from "./summits";

const SITE = { SL: "planai", GS: "adelboden", SG: "cortina", DH: "wengen" } as const, FOLDER = "public/mountains/";
async function mountainsOf(id: keyof typeof SITE) {
  await loadCourse(id);
  return { terrain: activeVenetoTerrain()!, file: JSON.parse(readFileSync(`${FOLDER}${SITE[id]}.json`, "utf8")) as MountainsFile, bytes: new Uint8Array(readFileSync(`${FOLDER}${SITE[id]}.bin`)) };
}
/** Height of the relief at places: the triangle of each is looked for once, among those that pass over it. */
function heightsOf(pieces: Piece[], places: readonly (readonly [x: number, z: number])[]) {
  const CELL = 50, cells = new Map<string, number[]>(), out = new Float64Array(places.length).fill(NaN);
  places.forEach(([x, z], k) => { const key = Math.floor(x / CELL) + ":" + Math.floor(z / CELL); cells.set(key, [...cells.get(key) ?? [], k]); });
  const all = places.map(p => p[0]), deep = places.map(p => p[1]), box = [Math.min(...all), Math.max(...all), Math.min(...deep), Math.max(...deep)];
  for (const { places: P, corners } of pieces) for (let t = 0; t < corners.length; t += 3) {
    const [a, b, c] = [corners[t] * 3, corners[t + 1] * 3, corners[t + 2] * 3], xs = [P[a], P[b], P[c]], zs = [P[a + 2], P[b + 2], P[c + 2]];
    const x0 = Math.max(box[0], Math.min(...xs)), x1 = Math.min(box[1], Math.max(...xs)), z0 = Math.max(box[2], Math.min(...zs)), z1 = Math.min(box[3], Math.max(...zs));
    if (x0 > x1 || z0 > z1) continue;
    const area = (xs[1] - xs[0]) * (zs[2] - zs[0]) - (xs[2] - xs[0]) * (zs[1] - zs[0]);
    for (let i = Math.floor(x0 / CELL); i <= Math.floor(x1 / CELL); i++) for (let j = Math.floor(z0 / CELL); j <= Math.floor(z1 / CELL); j++) for (const k of cells.get(i + ":" + j) ?? []) {
      const [x, z] = places[k], u = ((x - xs[0]) * (zs[2] - zs[0]) - (xs[2] - xs[0]) * (z - zs[0])) / area, v = ((xs[1] - xs[0]) * (z - zs[0]) - (x - xs[0]) * (zs[1] - zs[0])) / area;
      if (u > -1e-6 && v > -1e-6 && u + v < 1 + 1e-6) out[k] = P[a + 1] + u * (P[b + 1] - P[a + 1]) + v * (P[c + 1] - P[a + 1]);
    }
  }
  return out;
}

describe.each(["SL", "GS", "SG", "DH"] as const)("the mountains round the course in %s", id => {
  it("are one skin without a slit, that faces the sky, in the number of triangles told", async () => {
    const { terrain, file, bytes } = await mountainsOf(id);
    expect(file.triangles[0]).toBeLessThanOrEqual(360_000); expect(file.triangles[1]).toBeLessThanOrEqual(110_000);
    for (const [level, fine] of [true, false].entries()) {
      const pieces = readRelief(file, bytes, terrain, fine), heights = new Map<number, number>(), edges: number[] = [];
      let triangles = 0, turned = 0, torn = 0;
      for (const { places: P, corners } of pieces) {
        const node = Array.from({ length: P.length / 3 }, (_, v) => {
          const [e, n] = terrain.unproject(P[3 * v], P[3 * v + 2]), key = Math.round((file.north - n) / file.step) * file.nodes + Math.round((e - file.east) / file.step), known = heights.get(key);
          if (known === undefined) heights.set(key, P[3 * v + 1]); else if (known !== P[3 * v + 1]) torn++;
          return key;
        });
        for (let t = 0; t < corners.length; t += 3) {
          const [a, b, c] = [corners[t] * 3, corners[t + 1] * 3, corners[t + 2] * 3];
          triangles++;
          if (!((P[b + 2] - P[a + 2]) * (P[c] - P[a]) - (P[b] - P[a]) * (P[c + 2] - P[a + 2]) > 0)) turned++;
          for (const [p, q] of [[0, 1], [1, 2], [2, 0]]) edges.push(node[corners[t + p]], node[corners[t + q]]);
        }
      }
      // A corner in the middle of the side of a neighbour would let the sky show through.
      let slits = 0;
      for (let k = 0; k < edges.length; k += 2) {
        const [i, j, p, q] = [edges[k] % file.nodes, Math.floor(edges[k] / file.nodes), edges[k + 1] % file.nodes, Math.floor(edges[k + 1] / file.nodes)];
        if (!(i + p & 1) && !(j + q & 1) && heights.has((j + q) / 2 * file.nodes + (i + p) / 2)) slits++;
      }
      expect([triangles, turned, torn, slits]).toEqual([file.triangles[level], 0, 0, 0]);
    }
  }, 60_000);

  it("join the ground of the race under its edge, and carry their summits at their height", async () => {
    const { terrain, file, bytes } = await mountainsOf(id), pieces = readRelief(file, bytes, terrain, true), m = terrain.meta, [c0, r0, c1, r1] = m.nativeWindow!;
    const west = m.east + 5 * c0, north = m.north - 5 * r0, east = m.east + 5 * c1, south = m.north - 5 * r1, rim: [number, number][] = [], under: [number, number][] = [];
    for (const [list, d] of [[rim, 0], [under, 45]] as const) {
      for (let e = west + d; e <= east - d; e += 24) list.push(terrain.project(e, north - d), terrain.project(e, south + d));
      for (let n = south + d; n <= north - d; n += 24) list.push(terrain.project(west + d, n), terrain.project(east - d, n));
    }
    // Places that nobody can see from the course are left out: elsewhere, the ground of the race ends on the relief.
    const step = heightsOf(pieces, rim).map((h, k) => Math.abs(h - terrain.height(...rim[k]))).filter(d => !Number.isNaN(d)).sort();
    expect(step.length).toBeGreaterThan(.5 * rim.length);
    expect(step.reduce((a, b) => a + b, 0) / step.length).toBeLessThan(.8); expect(step[Math.floor(.95 * step.length)]).toBeLessThan(2); expect(step.at(-1)).toBeLessThan(8);
    expect(heightsOf(pieces, under).filter(h => !Number.isNaN(h)).length).toBeGreaterThan(.5 * under.length);
    const { start, finish, left, right } = PLACES[id], [fe, fn] = from(start, finish), long = Math.hypot(fe, fn);
    for (const [name, la, lo, height] of [...left, ...right]) {
      const [e, n] = from(start, [la, lo]), z = (e * fe + n * fn) / long, x = (n * fe - e * fn) / long;
      let top = 0;
      for (const { places: P } of pieces) for (let v = 0; v < P.length; v += 3) if (Math.hypot(P[v] - x, P[v + 2] - z) < 700) top = Math.max(top, P[v + 1] + file.base);
      if (!top) {
        // Left out, so nobody on the course may see it: from everywhere on the way, a nearer ground stands before it.
        for (let s = 0; s <= terrain.finishZ; s += 100) {
          const from = terrain.center(s), eye = terrain.height(from, s) + 3, far = Math.hypot(x - from, z - s), way = Array.from({ length: Math.floor(far / 30) - 5 }, (_, k) => 30 * (k + 1));
          const seen = heightsOf(pieces, way.map(d => [from + (x - from) * d / far, s + (z - s) * d / far] as const)).reduce((most, h, k) => Math.max(most, Number.isNaN(h) ? -1 : (h - eye) / way[k]), -1);
          expect(seen, `${name} from ${s} m`).toBeGreaterThan((height - file.base - eye) / far);
        }
        continue;
      }
      expect(top, name).toBeGreaterThan(height - 20); expect(top, name).toBeLessThan(height + 5);
    }
  }, 60_000);

  it("carry trees that stand on them", async () => {
    const { terrain, file, bytes } = await mountainsOf(id), pieces = readRelief(file, bytes, terrain, true), trees = readTrees(file, bytes, 1);
    const ground = heightsOf(pieces, trees.map(t => [t.x, t.z] as const));
    expect(trees.length).toBe(file.trees); expect(trees.every(t => t.height > 2.5 && t.height < 51 && t.seed > 0 && t.seed < 1)).toBe(true);
    // Milliradians under the ground, seen from the nearest point of the course: a pixel is about one.
    const sunk = trees.map((t, k) => { const z = Math.max(0, Math.min(terrain.finishZ, t.z)); return (ground[k] - t.y) / Math.hypot(t.x - terrain.center(z), t.z - z) * 1000; }).filter(d => !Number.isNaN(d)).sort((a, b) => a - b);
    // The foot of some is hidden for good behind a ridge that they pass.
    expect(sunk.length).toBeGreaterThan(.95 * trees.length);
    expect(sunk[Math.floor(.001 * sunk.length)]).toBeGreaterThan(-2); expect(sunk[Math.floor(.999 * sunk.length)]).toBeLessThan(3.5);
    // Drawn in less number, they are still spread everywhere.
    const few = readTrees(file, bytes, .31), middle = (list: typeof trees) => [list.reduce((a, t) => a + t.x, 0) / list.length, list.reduce((a, t) => a + t.z, 0) / list.length];
    expect(few.length).toBe(Math.round(.31 * trees.length)); expect(few).toEqual(trees.slice(0, few.length));
    expect(Math.hypot(...middle(few).map((v, k) => v - middle(trees)[k]))).toBeLessThan(60);
  }, 60_000);

  it("were painted all that is seen of them, with the shadows of the trees and under the sun of the game", async () => {
    const { terrain, file, bytes } = await mountainsOf(id), beyond = plantBeyond(COURSES[id], "ultra");
    // Another plan of the forest needs another picture (scripts/mountains/make.sh).
    expect({ trees: beyond.length, mark: markOf(beyond) }).toEqual(file.woods);
    const [px, pz] = terrain.project(file.painter[0], file.painter[1]), py = file.painter[2] - file.base;
    let low = 90, high = -90;
    for (const { places: P } of readRelief(file, bytes, terrain, true)) for (let v = 0; v < P.length; v += 3) {
      const up = Math.atan2(P[v + 1] - py, Math.hypot(P[v] - px, P[v + 2] - pz)) * 180 / Math.PI;
      low = Math.min(low, up); high = Math.max(high, up);
    }
    expect(low).toBeGreaterThan(file.low); expect(high).toBeLessThan(file.high);
    const sun = measuredSun("daylight"), [east, north] = terrain.compass(sun.x, sun.z), told = readFileSync("scripts/mountains/place.py", "utf8").match(new RegExp(`"${file.site}": \\(([\\d.]+), ([\\d.]+)\\)`))!;
    expect((Math.atan2(east, north) * 180 / Math.PI + 360) % 360).toBeCloseTo(Number(told[1]), 6);
    expect(Math.atan(sun.rise) * 180 / Math.PI).toBeCloseTo(Number(told[2]), 6);
    // A race downloads the relief and one picture.
    for (const kind of ["sun", "clouds"]) expect(statSync(`${FOLDER}${file.site}.bin`).size + statSync(`${FOLDER}${file.site}-${kind}.webp`).size).toBeLessThan(3_200_000);
  }, 60_000);
});

describe("the picture of the mountains", () => {
  afterEach(() => { vi.unstubAllGlobals(); });

  it("is that of the weather, small enough for the machine, and there is none in a snowfall", async () => {
    await loadCourse("SG");
    const asked: string[] = [], made: unknown[] = [];
    vi.stubGlobal("fetch", async (url: string) => {
      const name = url.split("/").pop()!, bytes = readFileSync(FOLDER + name); asked.push(name);
      return { ok: true, url, json: async () => JSON.parse(bytes.toString()), arrayBuffer: async () => new Uint8Array(bytes).buffer, blob: async () => name };
    });
    vi.stubGlobal("createImageBitmap", async (_: unknown, options: ImageBitmapOptions) => { made.push(options.resizeWidth ?? "whole"); return { width: options.resizeWidth ?? 8192, height: 1 }; });
    const app = nullApp(), terrain = activeVenetoTerrain()!, mountains = (await Mountains.load(app, terrain, "clear", "high"))!;
    expect(asked.sort()).toEqual(["cortina-sun.webp", "cortina.bin", "cortina.json"]);
    await mountains.paint("snow", "high"); expect(asked.length).toBe(3);
    await mountains.paint("overcast", "high"); await mountains.paint("clear", "low"); await mountains.paint("clear", "low");
    expect(asked.slice(3)).toEqual(["cortina-clouds.webp"]);
    // The device of the tests takes 4096 texels on a side: no picture is sent to it whole.
    expect(new Set(made)).toEqual(new Set([app.graphicsDevice.maxTextureSize >= 8192 ? "whole" : 4096, 4096]));
    mountains.destroy();
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.stubGlobal("fetch", async (url: string) => ({ ok: false, status: 404, url }));
    expect(await Mountains.load(app, terrain, "clear", "high")).toBeNull();
    app.destroy();
  });

  it("is looked up with the points of the compass, in the same way by WebGL and by WebGPU", async () => {
    await loadCourse("DH");
    const terrain = activeVenetoTerrain()!, [de, dn] = terrain.meta.direction, { light, far, near } = MOUNTAINS_CHUNKS;
    const sum = light.glsl.match(/vec3 mountainsCompass\(vec3 d\) \{\s*return vec3\(([^;]+)\);/)![1], compass = new Function("d", "mountainsView", `return [${sum}];`) as (d: object, view: object) => number[];
    for (const [x, z] of [[1, 0], [0, 1], [-.6, .8]]) {
      const [e, up, n] = compass({ x, y: 7, z }, { x: de, y: dn });
      expect([e, n].map(v => +v.toFixed(9))).toEqual(terrain.compass(x, z).map(v => +v.toFixed(9))); expect(up).toBe(7);
    }
    const parts = (s: string) => new Set(s.replace(/\w+Sampler\b/g, "").match(/\b\d+\.\d+|mountains\w+|tPainted/g));
    for (const { glsl, wgsl } of [light, far, near]) expect(parts(wgsl)).toEqual(parts(glsl));
  });
});
