// The smooth piste (docs/VITESSE_REELLE.md): groomed snow without creases, on
// the measured ground, the same on the screen and under the skis.
import { describe, expect, it } from "vitest";
import { courseEdgeDistance, measuredTerrain } from "../src/game/course";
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
      const slopes = line.map(p => {
        const [gx, gz] = ground.slope(p.x, p.z);
        return gx * Math.sin(p.heading) + gz * Math.cos(p.heading);
      });
      return slopes.slice(1).map((s, i) => Math.abs(s - slopes[i])).sort((a, b) => a - b);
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

  it("joins the measured ground without a step, and leaves the rock as it was measured", async () => {
    const course = await loadCourse(id), ground = measuredTerrain(course)!, raster = creased(ground), m = ground.meta, next = dice(7);
    let step = 0, apart = 0, wall = 0;
    for (let z = 1; z < course.length + 140; z += 1.9) {
      const x = ground.center(z) + 100 * (next() - .5), [e, n] = ground.unproject(x, z);
      // Both sides of an edge of the raster, and of an edge of the fine cells.
      for (const cell of [5, 1.25]) for (const across of [0, 1]) {
        const at = across ? [Math.round((e - m.east) / cell) * cell, m.north - n] : [e - m.east, Math.round((m.north - n) / cell) * cell];
        const side = (d: number) => ground.height(...ground.project(m.east + at[0] + (across ? d : 0), m.north - at[1] + (across ? 0 : d)));
        step = Math.max(step, Math.abs(side(1e-6) - side(-1e-6)));
      }
      const change = Math.abs(ground.height(x, z) - raster.height(x, z));
      if (courseEdgeDistance(x, z, course) < 0) apart = Math.max(apart, change);
      if (Math.hypot(...raster.slope(x, z)) > 1.7) wall = Math.max(wall, change);
    }
    // Metres: heights are kept to .12 mm (32-bit numbers near 2,000 m).
    expect(step).toBeLessThan(2.5e-4);
    // A crest or a bank is rounded over 5 m, never moved.
    expect(apart).toBeLessThan(.9);
    expect(wall).toBeLessThan(1e-9);
  }, 60000);
});
