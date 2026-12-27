// The houses beside the courses (docs/MONTAGNES.md): where they stand and what they are made of.
import { readFileSync, statSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { COURSES, courseEdgeDistance } from "../src/game/course";
import { activeVenetoTerrain } from "../src/game/veneto-terrain";
import { plantBeyond, plantForest } from "../src/render/forest/plan";
import { shadeOnGround } from "../src/render/forest/shade";
import { measuredSun } from "../src/render/measured-light";
import { readHouses, type MountainsFile } from "../src/render/mountains/relief";
import sheet from "../src/render/village-houses.json";
import { buildHouse, clearOfHouses, housesOf, modelOf, roofOf, type Shape } from "../src/render/village";
import { loadCourse } from "./drawn-run";

const SITE = { SL: "planai", GS: "adelboden", SG: "cortina", DH: "wengen" } as const;
const all = (id: keyof typeof SITE) => { const at = `public/mountains/${SITE[id]}`; return readHouses(JSON.parse(readFileSync(`${at}.json`, "utf8")) as MountainsFile, new Uint8Array(readFileSync(`${at}.bin`))); };

describe.each([["SL", 1000], ["GS", 800], ["SG", 100], ["DH", 200]] as const)("the houses round the course in %s", (id, least) => {
  it("are as big as houses, off the piste and off the finish, on the ground", async () => {
    await loadCourse(id);
    const course = COURSES[id], terrain = activeVenetoTerrain()!, map = all(id), houses = housesOf(course, map);
    expect(houses.length).toBeGreaterThan(least); expect(houses.length).toBeGreaterThan(.8 * map.length);
    for (const h of houses) {
      expect(h.wide).toBeGreaterThan(2); expect(h.long).toBeGreaterThanOrEqual(h.wide - .4); expect(h.tall).toBeGreaterThan(1.9); expect(h.tall).toBeLessThan(17);
      if (h.z > 0 && h.z < course.length) expect(courseEdgeDistance(h.x, h.z, course)).toBeGreaterThan(Math.hypot(h.long, h.wide) / 2);
      if (terrain.contains(h.x, h.z)) expect(Math.abs(h.y - terrain.height(h.x, h.z))).toBeLessThan(2.4);
    }
  }, 60_000);

  it("have no tree in them, and take none away elsewhere", async () => {
    await loadCourse(id);
    const course = COURSES[id], houses = housesOf(course, all(id)), trees = [...plantForest(course, "ultra"), ...plantBeyond(course, "ultra")], left = clearOfHouses(trees, houses);
    expect(left.length).toBeGreaterThan(.97 * trees.length);
    for (const h of houses.slice(0, 200)) expect(left.some(t => Math.hypot(t.x - h.x, t.z - h.z) < h.wide / 2)).toBe(false);
  }, 60_000);

  it("shade the snow on the side away from the sun", async () => {
    await loadCourse(id);
    const terrain = activeVenetoTerrain()!, sun = measuredSun("daylight"), way = [sun.x, sun.rise, sun.z] as const, m = terrain.meta, w = m.nativeWindow!;
    const houses = housesOf(COURSES[id], all(id)).filter(h => { const [e, n] = terrain.unproject(h.x, h.z), i = (e - m.east) / m.spacing, j = (m.north - n) / m.spacing; return i > w[0] + 8 && i < w[2] - 8 && j > w[1] + 8 && j < w[3] - 8; });
    if (!houses.length) return;
    const map = shadeOnGround(terrain, [], way, houses), step = (w[2] - w[0]) * m.spacing / map.width;
    const light = (x: number, z: number) => { const [e, n] = terrain.unproject(x, z); return map.data[4 * (Math.floor((m.north - m.spacing * w[1] - n) / step) * map.width + Math.floor((e - m.east - m.spacing * w[0]) / step))]; };
    const alone = houses.filter(h => houses.every(o => o === h || Math.hypot(o.x - h.x, o.z - h.z) > 45));
    let shaded = 0, lit = 0;
    for (const h of houses) { const d = Math.hypot(h.long, h.wide) / 2; if (light(h.x - sun.x * (h.wide / 2 + 2), h.z - sun.z * (h.wide / 2 + 2)) < 90) shaded++; if (alone.includes(h) && light(h.x + sun.x * (d + 6), h.z + sun.z * (d + 6)) > 230) lit++; }
    expect(shaded).toBeGreaterThan(.9 * houses.length); expect(lit).toBeGreaterThanOrEqual(.9 * alone.length);
  }, 60_000);
});

describe("a house", () => {
  const house = { x: 100, y: 20, z: -40, way: .7, long: 14, wide: 10.5, tall: 11 };
  it("is closed: walls that face outwards under a roof that covers them", () => {
    for (const full of [false, true]) {
      const s: Shape = { positions: [], normals: [], uvs: [], colors: [], indices: [] };
      buildHouse(house, full, s);
      expect(s.indices.length / 3).toBeLessThan(full ? 190 : 40); expect(Math.max(...s.indices)).toBe(s.positions.length / 3 - 1);
      expect(Math.min(...s.uvs)).toBeGreaterThan(0); expect(Math.max(...s.uvs)).toBeLessThan(1);
      const { eaves, rise } = roofOf(house), tops = s.positions.filter((_, k) => k % 3 === 1);
      expect(Math.max(...tops)).toBeGreaterThan(house.y + eaves + rise); expect(Math.max(...tops)).toBeLessThan(house.y + eaves + rise + 2);
      for (let k = 0; k < 4 * 2; k++) {                                    // walls first: their normals leave the house
        const v = s.indices[3 * k], out = [0, 2].reduce((a, q) => a + s.normals[3 * v + q] * (s.positions[3 * v + q] - (q ? house.z : house.x)), 0);
        expect(out).toBeGreaterThan(0);
      }
    }
  });
  it("looks like the model of its size", () => {
    expect(modelOf(house).name).toMatch(/farm|chalet|house|lodge/); expect(modelOf({ ...house, long: 6, wide: 4.5, tall: 4 }).name).toMatch(/hut|garage/);
    expect(modelOf({ ...house, long: 50, wide: 30, tall: 9 }).name).toBe("hall"); expect(modelOf({ ...house, long: 25, wide: 15, tall: 15 }).name).toBe("hotel");
  });
  it("wears pictures that are all on the sheet, which stays small", () => {
    for (const m of Object.values(sheet.models)) for (const [x, y, w, h] of Object.values(m.pictures)) { expect(x + w).toBeLessThan(sheet.width); expect(y + h).toBeLessThan(sheet.height); }
    expect(statSync("public/assets/village/houses.webp").size).toBeLessThan(200_000);
  });
});
