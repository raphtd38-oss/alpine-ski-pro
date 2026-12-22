// Blue dye (ICR 2026 614.1.2.2 and 614.1.2.4), rebuilt from the final pole
// coordinates after the PR 97 review: the earlier test asserted two
// longitudinal guides 5 m either side of the centre line, independent of the
// poles, which is the design the review asked to replace. These checks read
// the poles from gate-geometry.ts (the coordinates the gates are drawn,
// collided and judged with) and the ground from the physics terrain.
import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { courseDye, dyeMesh, blueDyeAlpha, finishDye, FINISH_LINE_WIDTH_M, LIP_RAD } from "../src/render/fis-blue-dye";
import { finishGeometry } from "../src/game/finish-timing";
import { COURSES, configureMeasuredCourse, courseEdgeDistance, terrainHeight } from "../src/game/course";
import { activeVenetoTerrain } from "../src/game/veneto-terrain";
import { gatePoles } from "../src/game/gate-geometry";
import { measuredRacingLine } from "../src/game/race-spline";
import { indexAtZ, nearestSample } from "../src/game/racing-line";
import type { Course, Discipline } from "../src/game/types";

globalThis.fetch = (async (url: URL) => {
  const bytes = readFileSync("public/terrain/" + String(url).split("/").pop());
  return { ok: true, json: async () => JSON.parse(bytes.toString()),
    arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) };
}) as unknown as typeof fetch;

async function dye(d: Discipline) {
  await configureMeasuredCourse(new URL("http://localhost/terrain/"), d);
  const c = COURSES[d], ground = (x: number, z: number) => terrainHeight(x, z, c);
  return { c, ground, strokes: courseDye(c, ground, (x, z) => courseEdgeDistance(x, z, c)) };
}
const turningPoleOf = (c: Course, id: number) =>
  gatePoles(c.gates.find(g => g.id === id)!).find(p => p.role === "turning" && p.panel === "inner")!;

describe.each(["SG", "DH"] as const)("%s speed marking", { timeout: 60000 }, d => {
  it("draws an inside line through the foot of the turning pole of every direction change", async () => {
    const { c, strokes } = await dye(d);
    const turns = c.gates.filter(g => g.turning !== false);
    // DH: 18 direction changes since its start moved to 1814 m (docs/DEPART_DESCENTE.md).
    expect(turns.length).toBeGreaterThan(d === "DH" ? 15 : 20);
    for (const g of turns) {
      const tp = turningPoleOf(c, g.id);
      const inside = strokes.filter(s => s.kind === "inside" && s.gate === g.id);
      expect(inside, `gate ${g.id}`).toHaveLength(1);
      const miss = Math.min(...inside[0].points.map(p => Math.hypot(p.x - tp.x, p.z - tp.z)));
      expect(miss, `gate ${g.id}`).toBeLessThan(.005);
      // Before and after the gate, not a dot.
      const s = inside[0].points, length = Math.hypot(s[0].x - s.at(-1)!.x, s[0].z - s.at(-1)!.z);
      expect(length, `gate ${g.id}`).toBeGreaterThan(8);
    }
  });
  it("links gliding gates pole to pole and never paints the racer's line", async () => {
    const { c, strokes } = await dye(d);
    for (const s of strokes.filter(s => s.kind === "link")) {
      const i = c.gates.findIndex(g => g.id === s.gate), a = turningPoleOf(c, s.gate!), b = turningPoleOf(c, c.gates[i + 1].id);
      const first = s.points[0], last = s.points.at(-1)!;
      expect(Math.hypot(first.x - a.x, first.z - a.z)).toBeLessThan(.005);
      expect(Math.hypot(last.x - b.x, last.z - b.z)).toBeLessThan(.005);
    }
    // The marking delimits the passage: it stays off the racing line the
    // gates define (the same line the HUD and the race spline use).
    const line = measuredRacingLine(c.gates, c.length);
    for (const s of strokes.filter(s => s.kind === "inside" || s.kind === "link")) for (const p of s.points) {
      const k = nearestSample(line, p.x, p.z, indexAtZ(line, p.z - 30), indexAtZ(line, p.z + 30));
      expect(Math.hypot(p.x - line.samples[k].x, p.z - line.samples[k].z), `gate ${s.gate}`).toBeGreaterThan(1.2);
    }
  });
  it("crosses the piste from net to net before breaks of slope", async () => {
    const { c, strokes } = await dye(d);
    const across = strokes.filter(s => s.kind === "transverse");
    expect(across.length).toBeGreaterThanOrEqual(2);
    for (const s of across) for (const p of [s.points[0], s.points.at(-1)!]) {
      const edge = courseEdgeDistance(p.x, p.z, c);
      expect(edge).toBeLessThanOrEqual(-1.4);
      expect(edge).toBeGreaterThan(-2.6);
    }
  });
});

describe.each(["SL", "GS"] as const)("%s marking", d => {
  it("marks only the holes of the standing poles, no speed lines", async () => {
    const { c, strokes } = await dye(d);
    expect(strokes.every(s => s.kind === "pole")).toBe(true);
    // Two holes per gate, one on a Single Pole Slalom gate (ICR 804.2: the
    // SL keeps its outside pole only at the first and last gates, delayed
    // gates and combinations). Until the owner's review of PR 97 the SL was
    // set with two poles everywhere and this test expected 2 per gate.
    const outside = (i: number) => d === "GS" || i === 0 || i === c.gates.length - 1 || !!c.gates[i].combination || !!c.gates[i].vertical;
    expect(strokes).toHaveLength(c.gates.reduce((n, _, i) => n + (outside(i) ? 2 : 1), 0));
    for (const s of strokes) {
      const centre = s.points[Math.floor(s.points.length / 2)];
      const hole = gatePoles(c.gates.find(g => g.id === s.gate)!).filter(p => p.panel === "inner")
        .some(p => Math.hypot(p.x - centre.x, p.z - centre.z) < .001);
      expect(hole).toBe(true);
    }
  });
});

describe("paint on the snow", () => {
  it.each(["SL", "GS", "SG", "DH"] as const)("%s: every painted triangle lies 8 mm above the physics terrain", async d => {
    const { strokes, ground } = await dye(d);
    const m = dyeMesh(strokes, ground, activeVenetoTerrain()!.creaseFields()), P = m.positions;
    expect(m.indices.length).toBeGreaterThan(0);
    let lo = Infinity, hi = -Infinity;
    for (let k = 0; k < m.indices.length; k += 3) {
      const v = [0, 1, 2].map(i => m.indices[k + i] * 3);
      // Vertices, edge midpoints and centroid: a triangle that crossed an
      // edge of the terrain triangles would sink or float in between.
      for (const w of [[1, 0, 0], [0, 1, 0], [0, 0, 1], [.5, .5, 0], [0, .5, .5], [.5, 0, .5], [1 / 3, 1 / 3, 1 / 3]]) {
        const at = (o: number) => w[0] * P[v[0] + o] + w[1] * P[v[1] + o] + w[2] * P[v[2] + o];
        const gap = at(1) - ground(at(0), at(2));
        lo = Math.min(lo, gap); hi = Math.max(hi, gap);
      }
    }
    expect(lo).toBeGreaterThan(.0075);
    expect(hi).toBeLessThan(.0085);
  }, 60000);
});

describe("analytic ground", () => {
  // Seven alternating gates on a plain slope with one lip at z = 200.
  const fixture: Course = { id: "SG", name: "fixture", subtitle: "", length: 400, grade: .3, width: 60,
    gates: Array.from({ length: 7 }, (_, i) => ({ id: i, z: 40 + i * 52, x: (i % 2 ? 4 : -4), width: 8, heading: 0, turnSide: (i % 2 ? -1 : 1) as -1 | 1 })) };
  const edge = (x: number) => Math.abs(x) - 30;
  // ICR 615.2: "The finish line between the timing cells must be clearly
  // marked horizontally with colouring substance." Expected values come from
  // the rule and the timing cells (finish-timing.ts), not from finishDye.
  it.each(["SL", "GS", "SG", "DH"] as const)("%s: the finish line is dye on the snow from one timing cell to the other", async d => {
    const { c, ground } = await dye(d);
    const f = finishGeometry(c), stroke = finishDye(f);
    const xs = stroke.points.map(p => p.x);
    expect(Math.min(...xs)).toBeCloseTo(f.x - f.half, 6);
    expect(Math.max(...xs)).toBeCloseTo(f.x + f.half, 6);
    expect(stroke.points.every(p => Math.abs(p.z - c.length) < 1e-9)).toBe(true);
    const m = dyeMesh([stroke], ground, activeVenetoTerrain()!.creaseFields()), P = m.positions;
    let lo = Infinity, hi = -Infinity, minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (let k = 0; k < m.indices.length; k += 3) {
      const v = [0, 1, 2].map(i => m.indices[k + i] * 3);
      for (const w of [[1, 0, 0], [0, 1, 0], [0, 0, 1], [1 / 3, 1 / 3, 1 / 3]]) {
        const at = (o: number) => w[0] * P[v[0] + o] + w[1] * P[v[1] + o] + w[2] * P[v[2] + o];
        const gap = at(1) - ground(at(0), at(2));
        lo = Math.min(lo, gap); hi = Math.max(hi, gap);
        minX = Math.min(minX, at(0)); maxX = Math.max(maxX, at(0));
        minZ = Math.min(minZ, at(2)); maxZ = Math.max(maxZ, at(2));
      }
    }
    // Neither floating nor sunk anywhere across the crossfall of the finish.
    expect(lo).toBeGreaterThan(.0075);
    expect(hi).toBeLessThan(.0085);
    expect(maxX - minX).toBeGreaterThan(2 * f.half - .01);
    expect(maxZ - minZ).toBeCloseTo(FINISH_LINE_WIDTH_M, 2);
  }, 60000);
  it("marks a real lip but does not invent one on a constant slope", () => {
    const lip = courseDye(fixture, (_, z) => z < 200 ? -.1 * z : -20 - .5 * (z - 200), edge).filter(s => s.kind === "transverse");
    expect(lip).toHaveLength(2);
    for (const s of lip) {
      const z = s.points[Math.floor(s.points.length / 2)].z;
      expect(z).toBeGreaterThan(180); expect(z).toBeLessThan(200);
    }
    expect(Math.atan(.5) - Math.atan(.1)).toBeGreaterThan(LIP_RAD);
    expect(courseDye(fixture, (_, z) => -.3 * z, edge).some(s => s.kind === "transverse")).toBe(false);
  });
  it("is deterministic and never mutates gate data", () => {
    const before = JSON.stringify(fixture);
    expect(courseDye(fixture, () => 0, edge)).toEqual(courseDye(fixture, () => 0, edge));
    expect(JSON.stringify(fixture)).toBe(before);
  });
  it("uses a softly feathered pigment mask", () => {
    expect(blueDyeAlpha(.5, .4, .7)).toBeGreaterThan(blueDyeAlpha(.96, .4, .7));
    expect(blueDyeAlpha(.5, .4, .7)).toBeLessThanOrEqual(1);
  });
});
