// The smooth piste (docs/VITESSE_REELLE.md): groomed snow without creases, on
// the measured ground, the same on the screen and under the skis.
import { describe, expect, it } from "vitest";
import { courseEdgeDistance, measuredTerrain, terrainHeight } from "../src/game/course";
import { safetyNet } from "../src/game/finish-compound";
import { finishGeometry } from "../src/game/finish-timing";
import { measuredRacingLine } from "../src/game/race-spline";
import type { VenetoTerrain } from "../src/game/veneto-terrain";
import { dice, loadCourse } from "./drawn-run";

/** The same ground with the flat triangles of the 5 m raster only. */
const creased = (t: VenetoTerrain): VenetoTerrain =>
  Object.assign(Object.create(Object.getPrototypeOf(t)), t, { piste: undefined });

describe.each(["SL", "GS", "SG", "DH"] as const)("smooth piste of the %s", id => {
  it("turns its slope evenly under the racer", async () => {
    const course = await loadCourse(id), smooth = measuredTerrain(course)!;
    const line = measuredRacingLine(course.gates, course.length).samples.filter(p => p.z > 12);
    const creases = (ground: VenetoTerrain) => {
      const slopes = line.map(p => ground.slope(p.x, p.z));
      // Along his way at that place: in a tight turn the slope under him changes
      // with his way too, on the evenest snow.
      return slopes.slice(1).map(([gx, gz], i) => {
        const [x, z] = slopes[i], way = line[i].heading;
        return Math.abs((gx - x) * Math.sin(way) + (gz - z) * Math.cos(way));
      }).sort((a, b) => a - b);
    };
    const now = creases(smooth), before = creases(creased(smooth)), rare = Math.floor(now.length * .99);
    expect(now[rare]).toBeLessThan(.5 * before[rare]);
    // Radians: 4.5 degrees at the hardest place, where a triangle edge had 15.
    expect(now.at(-1)!).toBeLessThan(.08);
  }, 60000);

  it("is drawn as it is skied", async () => {
    const ground = measuredTerrain(await loadCourse(id))!;
    let fine = 0, off = 0, tilted = 0;
    for (const { positions: p, indices, reach } of ground.chunks(64)) {
      if (!reach) continue;
      for (let i = 0; i < indices.length; i += 3 * 41) {
        const [a, b, c] = [0, 1, 2].map(k => p.slice(3 * indices[i + k], 3 * indices[i + k] + 3));
        const x = (a[0] + b[0] + c[0]) / 3, z = (a[2] + b[2] + c[2]) / 3;
        off = Math.max(off, Math.abs(ground.height(x, z) - (a[1] + b[1] + c[1]) / 3));
        const [gx, gz] = ground.slope(x, z), rise = (q: number[]) => gx * (q[0] - a[0]) + gz * (q[2] - a[2]) - (q[1] - a[1]);
        tilted = Math.max(tilted, Math.abs(rise(b)), Math.abs(rise(c)));
        if (Math.hypot(b[0] - a[0], b[2] - a[2]) < 2) fine++;
      }
    }
    expect(fine).toBeGreaterThan(500);
    expect(off).toBeLessThan(1e-6);
    expect(tilted).toBeLessThan(1e-6);
  }, 60000);

  it("leaves no gap between its triangles, for the sky to show through", async () => {
    const ground = measuredTerrain(await loadCourse(id))!, m = ground.meta, w = m.nativeWindow!;
    // Every side of a triangle is that of another one, taken the other way: a corner of the finer snow that the
    // edge of a larger cell runs past leaves two lines that the screen does not round alike.
    const nodes = new Map<string, number>(), sides = new Set<number>(), MANY = 2 ** 22, border: boolean[] = [];
    const node = (p: number[], k: number) => {
      const key = [0, 1, 2].map(c => Math.fround(p[3 * k + c]) + 0).join(), known = nodes.get(key);
      if (known !== undefined) return known;
      const [e, n] = ground.unproject(p[3 * k], p[3 * k + 2]), u = (e - m.east) / 5, v = (m.north - n) / 5;
      border.push(Math.min(Math.abs(u - w[0]), Math.abs(u - w[2]), Math.abs(v - w[1]), Math.abs(v - w[3])) < 1e-3);
      nodes.set(key, nodes.size);
      return nodes.size - 1;
    };
    let twice = 0;
    for (const { positions, indices, native } of ground.chunks(64)) {
      if (!native) continue;
      const mine = Array.from({ length: positions.length / 3 }, (_, k) => node(positions, k));
      for (let i = 0; i < indices.length; i += 3) for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) {
        const side = mine[indices[i + a]] * MANY + mine[indices[i + b]];
        if (sides.has(side)) twice++;
        sides.add(side);
      }
    }
    let open = 0;
    for (const side of sides) {
      const a = Math.floor(side / MANY), b = side % MANY;
      if (!sides.has(b * MANY + a) && !(border[a] && border[b])) open++;
    }
    expect(sides.size).toBeGreaterThan(500000);
    expect([open, twice]).toEqual([0, 0]);
  }, 60000);

  it("has no step, neither inside nor where it joins the measured ground", async () => {
    const course = await loadCourse(id), ground = measuredTerrain(course)!, m = ground.meta;
    let step = 0, edges = 0;
    for (let j = 1; j < m.rows - 1; j++) for (let i = 1; i < m.columns - 1; i++) {
      const [x, z] = ground.project(m.east + 5 * i, m.north - 5 * j);
      if (z < 1 || z > course.length + 140 || Math.abs(x - ground.center(z)) > 55) continue;
      // Both sides of two edges of each cell of the raster, and of the fine
      // cells in the middle of it.
      for (const at of [0, .5]) for (const along of [.05, .35, .6, .95]) for (const across of [true, false]) {
        const side = (d: number) => {
          const u = i + (across ? at : along) + (across ? d : 0), v = j + (across ? along : at) + (across ? 0 : d);
          return ground.height(...ground.project(m.east + 5 * u, m.north - 5 * v));
        };
        step = Math.max(step, Math.abs(side(1e-7) - side(-1e-7)));
        edges++;
      }
    }
    expect(edges).toBeGreaterThan(30000);
    // Metres: heights are kept to .12 mm (32-bit numbers near 2,000 m).
    expect(step).toBeLessThan(2.5e-4);
  }, 60000);

  it("follows the measured ground, and leaves the rock as it was measured", async () => {
    const course = await loadCourse(id), ground = measuredTerrain(course)!, raster = creased(ground), next = dice(7);
    let apart = 0, arena = 0, wall = 0;
    for (let z = 1; z < course.length + 140; z += .4) {
      const x = ground.center(z) + 100 * (next() - .5), change = Math.abs(ground.height(x, z) - raster.height(x, z));
      if (z < course.length + 5 && courseEdgeDistance(x, z, course) < 0) apart = Math.max(apart, change);
      if (Math.hypot(...raster.slope(x, z)) > 1.7) wall = Math.max(wall, change);
    }
    // A crest or a bank is rounded over 5 m, never moved.
    expect(apart).toBeLessThan(.9);
    // The snowcats prepare the arena behind the line, all of it up to its fence:
    // 2.2 m of snow moved in downhill, 1.6 in super-G, 1 or less elsewhere.
    const { x: middle } = finishGeometry(course);
    for (let z = course.length + 5; z < course.length + 100; z += .5) for (let x = middle - 50; x <= middle + 50; x += .5)
      if (safetyNet(x, z, course).edge < 0) arena = Math.max(arena, Math.abs(ground.height(x, z) - raster.height(x, z)));
    expect(arena).toBeLessThan(2.3);
    expect(wall).toBeLessThan(1e-9);
  }, 60000);
  it("the arena behind the line has no bend that a racer who arrives fast would hit", async () => {
    const course = await loadCourse(id), line = finishGeometry(course), h = (u: number, v: number) => terrainHeight(line.x + u, line.z + v, course);
    let bend = 0;
    for (let v = 5; v < 90; v += .5) for (let u = -10; u <= 10; u += 5) bend = Math.max(bend, Math.abs(h(u, v + 3) - 2 * h(u, v) + h(u, v - 3)) / 9);
    expect(1 / bend).toBeGreaterThan(35);
  }, 60000);
});
