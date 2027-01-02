import { beforeAll, describe, expect, it } from "vitest";
import { readGlb } from "../scripts/read_glb.mjs";
import { ARCH, beside, CABIN, finishCompound, type FinishCompound, onPlot, type Plot, STAGE, STAND, TENT_HALF, TOWER } from "../src/game/finish-compound";
import { beamY } from "../src/game/finish-timing";
import type { Course } from "../src/game/types";
import { type Cover, Kit, type Part, type PartNode, Pile, readPart } from "../src/render/finish-kit";
import { STAGED, TENTS, VALANCES } from "../src/render/finish-plan";
import { archPanel, BLANK, PRINTS, screenSign, SHEET, valance } from "../src/render/finish-prints";
import { padMesh, raiseFinish, scaffolding } from "../src/render/finish-works";
import type { Rect, V3 } from "../src/render/mesh-batch";
import { finishPublic, finishStaff, type Standing } from "../src/render/people/places";
import type { Stand } from "../src/render/start-objects";
import { MAT } from "../src/render/safety-mats";
import { loadCourse } from "./drawn-run";

const { g, rows, size } = readGlb("public/assets/finish/arena.glb");
type Node = PartNode & { mesh: number; scale: [number, number, number]; translation: [number, number, number] };
const parts: Part[] = g.nodes.map((node: Node) => {
  const { attributes: a, indices } = g.meshes[node.mesh].primitives[0], all = (k?: number) => k === undefined ? [] : rows(k).flat();
  return readPart(node, { positions: all(a.POSITION), normals: all(a.NORMAL), uvs: all(a.TEXCOORD_0), prints: all(a.TEXCOORD_1), indices: all(indices) }, node.scale, node.translation);
});
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], minus = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

/** One part of the finish as it stands: its triangles, nine numbers each. */
interface Thing { group: string; stand: Stand; detail: boolean; triangles: number[] }
/** Keeps apart everything that is set, and the ends of the tubes. */
class Yard extends Kit {
  readonly things: Thing[] = [];
  readonly tubes: { a: V3; b: V3 }[] = [];
  private busy = false;
  override put(group: string, stand: Stand, how: { detail?: boolean; faces?: Readonly<Record<string, Rect>> } = {}) {
    super.put(group, stand, how);
    if (this.busy) return;
    this.things.push({ group, stand, detail: !!how.detail, triangles: solid(group, stand) });
  }
  override tube(a: V3, b: V3, r?: number, detail?: boolean) { this.tubes.push({ a, b }); this.apart(() => super.tube(a, b, r, detail)); }
  override girder(a: V3, b: V3) { this.apart(() => super.girder(a, b)); }
  override cable(points: readonly V3[], r?: number) { this.apart(() => super.cable(points, r)); }
  private apart(set: () => void) { this.busy = true; set(); this.busy = false; }
  /** The triangles of everything but the banked snow. */
  get solids() { return [...this.piles].filter(([key]) => !key.startsWith("snow")).flatMap(([, pile]) => [trianglesOf(pile)]); }
}
const trianglesOf = ({ positions: p, indices }: { positions: ArrayLike<number>; indices: ArrayLike<number> }) => {
  const out: number[] = [];
  for (let k = 0; k < indices.length; k++) { const i = 3 * indices[k]; out.push(p[i], p[i + 1], p[i + 2]); }
  return out;
};
const solid = (group: string, stand: Stand) => { const pile = new Pile(); for (const part of parts) if (part.group === group) pile.add(part, stand); return trianglesOf(pile); };

/** What a vertical cylinder of any width would meet: the distance on level from its axis to each triangle, between two heights. */
class Around {
  private readonly cells = new Map<string, number[]>();
  constructor(readonly triangles: ArrayLike<number>, private readonly cell = 1) {
    for (let t = 0; t < triangles.length; t += 9) {
      const x = [0, 3, 6].map(k => Math.floor(triangles[t + k] / cell)), z = [2, 5, 8].map(k => Math.floor(triangles[t + k] / cell));
      for (let i = Math.min(...x); i <= Math.max(...x); i++) for (let j = Math.min(...z); j <= Math.max(...z); j++) { const key = i + "," + j, cell = this.cells.get(key); if (cell) cell.push(t); else this.cells.set(key, [t]); }
    }
  }
  private *near(x: number, z: number) {
    const i = Math.floor(x / this.cell), j = Math.floor(z / this.cell);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const t of this.cells.get((i + a) + "," + (j + b)) ?? []) yield t;
  }
  nearest(x: number, z: number, low: number, high: number) {
    let best = Infinity;
    for (const t of this.near(x, z)) {
      let shape: V3[] = [0, 3, 6].map(k => [this.triangles[t + k] - x, this.triangles[t + k + 1], this.triangles[t + k + 2] - z]);
      for (const [level, up] of [[low, 1], [high, -1]]) {
        const kept: V3[] = [];
        shape.forEach((a, k) => {
          const b = shape[(k + 1) % shape.length], da = up * (a[1] - level), db = up * (b[1] - level);
          if (da >= 0) kept.push(a);
          if (da * db < 0) { const f = da / (da - db); kept.push([a[0] + (b[0] - a[0]) * f, level, a[2] + (b[2] - a[2]) * f]); }
        });
        shape = kept;
      }
      let inside = 0;
      shape.forEach((a, k) => {
        const b = shape[(k + 1) % shape.length], dx = b[0] - a[0], dz = b[2] - a[2], f = Math.max(0, Math.min(1, -(a[0] * dx + a[2] * dz) / (dx * dx + dz * dz || 1)));
        best = Math.min(best, Math.hypot(a[0] + dx * f, a[2] + dz * f)); inside += Math.sign(a[0] * b[2] - a[2] * b[0]);
      });
      if (shape.length > 2 && Math.abs(inside) === shape.length) best = 0;
    }
    return best;
  }
  /** Height of the highest surface under a place, no higher than `high`. */
  under(x: number, z: number, high: number) {
    let best = -Infinity;
    for (const t of this.near(x, z)) {
      const [ax, ay, az, bx, by, bz, cx, cy, cz] = Array.from({ length: 9 }, (_, k) => this.triangles[t + k]), d = (bx - ax) * (cz - az) - (cx - ax) * (bz - az);
      if (Math.abs(d) < 1e-9) continue;
      const p = ((x - ax) * (cz - az) - (cx - ax) * (z - az)) / d, q = ((bx - ax) * (z - az) - (x - ax) * (bz - az)) / d;
      if (p < -1e-6 || q < -1e-6 || p + q > 1 + 1e-6) continue;
      const y = ay + p * (by - ay) + q * (cy - ay);
      if (y <= high) best = Math.max(best, y);
    }
    return best;
  }
}

/** The places of a thing in cells of 2 cm: two things that share one cross each other. */
const CELL = .02;
function filled(triangles: ArrayLike<number>, o: V3) {
  const out = new Set<number>();
  for (let t = 0; t < triangles.length; t += 9) {
    const [a, b, c] = [0, 3, 6].map(k => [triangles[t + k] - o[0], triangles[t + k + 1] - o[1], triangles[t + k + 2] - o[2]] as V3);
    const n = Math.max(1, Math.ceil(Math.max(Math.hypot(...minus(b, a)), Math.hypot(...minus(c, a)), Math.hypot(...minus(c, b))) / (CELL * .7)));
    for (let i = 0; i <= n; i++) for (let j = 0; j <= n - i; j++) {
      const p = i / n, q = j / n, [x, y, z] = [0, 1, 2].map(k => Math.floor((a[k] + (b[k] - a[k]) * p + (c[k] - a[k]) * q) / CELL) + 512);
      out.add(x + 1024 * (y + 1024 * z));
    }
  }
  return out;
}

describe("the things of the finish (docs/ARRIVEE.md)", () => {
  const bounds = (group: string, name?: string) => {
    const t = new Pile(), low = [Infinity, Infinity, Infinity], high = [-Infinity, -Infinity, -Infinity];
    for (const part of parts) if (part.group === group && (!name || part.name === name)) t.add(part, { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1], at: [0, 0, 0] });
    t.positions.forEach((v, k) => { low[k % 3] = Math.min(low[k % 3], v); high[k % 3] = Math.max(high[k % 3], v); });
    return { low, high };
  };
  it("are in one small file, each part once", () => {
    expect(size).toBeLessThan(2.4e6);
    // The camera of the operators beside the piste is in the same file (docs/TELEVISION.md).
    const triangles = (filming: boolean) => parts.filter(p => p.group.startsWith("film") === filming).reduce((n, p) => n + p.indices.length / 3, 0);
    expect(triangles(false)).toBeLessThan(16000);
    expect(triangles(true)).toBeLessThan(5000);
    expect(new Set(g.nodes.map((n: Node) => n.name)).size).toBeGreaterThan(g.nodes.length * .5);
    const covers: Cover[] = ["kit", "print", "skin", "clear", "led", "snow"];
    for (const { name, cover, positions, normals, uvs, prints, indices } of parts) {
      expect(covers, name).toContain(cover);
      expect(prints !== null, name).toBe(cover === "print" || cover === "led");
      for (const share of [uvs, prints ?? []]) for (const v of share) if (!(v >= 0 && v <= 1)) throw new Error(name + " is painted outside of its sheet");
      for (let k = 0; k < normals.length; k += 3) if (Math.abs(Math.hypot(normals[k], normals[k + 1], normals[k + 2]) - 1) > .03) throw new Error(name + " has a normal that is not one");
      expect(Math.max(...Array.from(indices)), name).toBe(positions.length / 3 - 1);
    }
  });
  it("are as large as the places kept for them", () => {
    const box = (group: string, axis: number, low: number, high: number, room: number, name?: string) => {
      const b = bounds(group, name);
      expect(b.low[axis], `${group}, axis ${axis}`).toBeGreaterThan(low - room); expect(b.low[axis], `${group}, axis ${axis}`).toBeLessThan(low + room);
      expect(b.high[axis], `${group}, axis ${axis}`).toBeGreaterThan(high - room); expect(b.high[axis], `${group}, axis ${axis}`).toBeLessThan(high + room);
    };
    box("tent", 0, -TENT_HALF, TENT_HALF, .16); box("tent", 2, -TENT_HALF, TENT_HALF, .16);
    box("terrace", 0, -STAND.width / 2, STAND.width / 2, .13); box("terrace", 2, -STAND.rows * STAND.rowDepth, 0, .13);
    box("cabin", 0, -CABIN.wide, CABIN.wide, .15);
    box("stage", 0, -STAGE.wide, STAGE.wide, .06); box("stage", 2, -STAGE.deep, STAGE.deep + .34, .06);
    box("tower", 0, -TOWER.half, TOWER.half, .1);
    box("tower pad", 0, -ARCH.foam, ARCH.foam, .06);
    // Public that stands in the last row still has its rail behind it.
    expect(bounds("terrace").high[1]).toBeGreaterThan((STAND.rows - 1) * STAND.rowRise + 1);
  });
  it("have each their own place on the printed sheet", () => {
    const rects: [string, Rect][] = [...Object.entries(PRINTS), ["blank", BLANK], ["screen sign, left", screenSign(false)], ["screen sign, right", screenSign(true)],
      ...VALANCES.map(title => [title, valance(title)] as [string, Rect]), ...[0, 1, 2, 3, 4, 5].map(k => ["arch " + k, archPanel(k / 6, (k + 1) / 6)] as [string, Rect])];
    for (const [name, [a, b, c, d]] of rects) { expect(Math.min(a, b, 1 - c, 1 - d), name).toBeGreaterThanOrEqual(0); expect(c - a, name).toBeGreaterThan(0); expect(d - b, name).toBeGreaterThan(0); }
    rects.forEach(([name, a], k) => rects.slice(k + 1).forEach(([other, b]) =>
      expect(Math.min(a[2], b[2]) - Math.max(a[0], b[0]) > 1e-6 && Math.min(a[3], b[3]) - Math.max(a[1], b[1]) > 1e-6, `${name} over ${other}`).toBe(false)));
  });
  it("stand in the tents and on the stage without crossing each other, nor the walls, nor people", () => {
    const home: Stand = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1], at: [0, 0, 0] }, turned = (x: number, z: number, yaw: number): Stand => ({ x: [Math.cos(yaw), 0, -Math.sin(yaw)], y: [0, 1, 0], z: [Math.sin(yaw), 0, Math.cos(yaw)], at: [x, 0, z] });
    for (const [place, shell, things, crew] of [...TENTS.map((t, k) => [`tent ${k}`, "tent", t.things, t.crew] as const), ["stage", "stage", STAGED, []] as const]) {
      const all = things.map(([thing, x, z, yaw]) => ({ thing, triangles: solid(thing, turned(x, z, yaw)) })), sets = all.map(({ triangles }) => filled(triangles, [0, 0, 0]));
      const walls = filled(solid(shell, home).filter((_, k, t) => { const f = k - k % 9; return Math.max(t[f + 1], t[f + 4], t[f + 7]) > .01; }), [0, 0, 0]);
      sets.forEach((a, k) => {
        for (const [other, b] of [[shell, walls] as const, ...sets.slice(k + 1).map((s, j) => [all[k + 1 + j].thing, s] as const)]) { let shared = 0; for (const cell of a) if (b.has(cell)) shared++; expect(shared, `${place}: ${all[k].thing} in ${other}`).toBe(0); }
      });
      const around = new Around(all.flatMap(t => t.triangles));
      crew.forEach((w, k) => {
        expect(around.nearest(w.x, w.z, .05, 1.8), `${place}: ${w.who} ${k}`).toBeGreaterThan(.24);
        expect(Math.max(Math.abs(w.x), Math.abs(w.z)), `${place}: ${w.who} ${k}`).toBeLessThan(TENT_HALF - .4);
        for (const other of crew.slice(k + 1)) expect(Math.hypot(w.x - other.x, w.z - other.z), `${place}: ${w.who}, ${other.who}`).toBeGreaterThan(.62);
      });
    }
  });
});

describe.each(["SL", "GS", "SG", "DH"] as const)("the finish as it stands, %s", id => {
  let course: Course, c: FinishCompound, yard: Yard, solids: number[][], around: Around, staff: Standing[], people: Standing[];
  const layout = (x: number, z: number): [number, number] => [x - c.line.x, z - c.line.z];
  /** On the snow of the racers: between the mats, down to the closed end. */
  const within = (u: number, v: number) => c.amid(u, v);
  /** Between the two faces of the mats. */
  const inFoam = (u: number, v: number) => { const half = MAT.depth / 2, n = [[half, 0], [-half, 0], [0, half], [0, -half]].map(([a, b]) => within(u + a, v + b)); return n.includes(true) && n.includes(false); };
  beforeAll(async () => {
    course = await loadCourse(id); c = finishCompound(course);
    yard = new Yard(parts, PRINTS, BLANK); raiseFinish(yard, course, c, true);
    solids = yard.solids; around = new Around(solids.flat());
    staff = finishStaff(c); people = finishPublic(course, c, "ultra");
  }, 60000);

  it("leaves the racers their snow: nothing stands on it but the stage of the best time", () => {
    let arch = Infinity;
    for (const triangles of solids) for (let k = 0; k < triangles.length; k += 3) {
      const [u, v] = layout(triangles[k], triangles[k + 2]), over = triangles[k + 1] - c.ground(u, v);
      if (!within(u, v)) continue;
      // The posts of the line, and the lead that lies on the snow from them to the cabin.
      const stage = beside(c.corner, u, v) < .4, post = Math.abs(v) < .6 && Math.abs(u) > c.line.half - .06, lead = Math.abs(v) < 1.6 && Math.abs(u) > c.line.half && over < .05;
      if (stage || post || lead) continue;
      if (Math.abs(v) > .6) throw new Error(`Something stands ${over.toFixed(2)} m over the snow at ${u.toFixed(1)}, ${v.toFixed(1)}`);
      arch = Math.min(arch, over);
    }
    // The arch and its clock hang over the line, higher than any racer with their poles.
    expect(arch).toBeGreaterThan(3.4); expect(arch).toBeLessThan(6);
  });
  it("has level floors above the snow, that was banked up to them", () => {
    const grid = [-1, -.75, -.5, -.25, 0, .25, .5, .75, 1];
    for (const [k, p] of [...c.tents, c.cabin, c.corner].entries()) for (const a of grid) for (const b of grid) {
      const at = onPlot(p, a * p.wide, b * p.deep), pad = c.pads[k];
      expect(pad.level, `floor ${k}`).toBeGreaterThan(c.ground(...at)); expect(p.level, `floor ${k}`).toBeGreaterThan(pad.level);
      expect(c.snow(...at), `floor ${k}: no gap under it`).toBeGreaterThan(pad.level - .02);
    }
    const deck = c.tower;
    expect(deck.level - Math.max(...grid.map(a => c.ground(...onPlot(deck, a * deck.wide, a * deck.deep))))).toBeGreaterThan(3.3);
  });
  it("banks that snow without a hole, on the snow around it, and none against the racers", () => {
    c.pads.forEach((p, k) => {
      const { positions, normals, indices } = padMesh(p, c, 311 + 17 * k); let foot = 0;
      for (let i = 0; i < positions.length; i += 3) {
        const [u, v] = layout(positions[i], positions[i + 2]), over = positions[i + 1] - c.ground(u, v), stage = k === c.pads.length - 1;
        expect(normals[i + 1], `bank ${k}: seen from above`).toBeGreaterThan(.12);
        expect(positions[i + 1], `bank ${k}`).toBeLessThan(p.level + .12);
        // Its edge ends in the foam of the mats, lower than their top.
        if (within(u, v) !== stage) expect(over, `bank ${k} past the mats at ${u.toFixed(1)}, ${v.toFixed(1)}`).toBeLessThan(inFoam(u, v) ? MAT.height - .1 : .06);
        if (Math.abs(over) < .06) foot++;
      }
      expect(foot, `bank ${k}`).toBeGreaterThan(20);
      expect(indices.length / 3).toBeLessThan(1600);
    });
  });
  it("keeps the snow of one floor out of the tent below", () => {
    // Tents 7 m apart on a slope: the bank of the higher one is cut away along the wall of the lower one.
    for (const [k, p] of c.pads.entries()) for (let x = -1; x <= 1; x += .1) for (let z = -1; z <= 1; z += .1) {
      const [u, v] = onPlot(p, x * p.wide, z * p.deep);
      expect(c.snow(u, v), `floor ${k}`).toBeLessThan(p.level + .01);
    }
    c.pads.forEach((p, k) => {
      const { positions, indices } = padMesh(p, c, 311 + 17 * k);
      for (let i = 0; i < indices.length; i += 3) for (const [a, b, d] of [[1, 0, 0], [0, 1, 0], [0, 0, 1], [.5, .5, 0], [0, .5, .5], [.5, 0, .5], [1 / 3, 1 / 3, 1 / 3]]) {
        const at = [0, 1, 2].map(q => positions[3 * indices[i] + q] * a + positions[3 * indices[i + 1] + q] * b + positions[3 * indices[i + 2] + q] * d), [u, v] = layout(at[0], at[2]);
        for (const [j, floor] of c.pads.entries()) if (j !== k && beside(floor, u, v) < .05) expect(at[1], `bank ${k} in floor ${j}`).toBeLessThan(floor.level + .02);
      }
    });
  });
  it("carries its floors on posts that stand on the snow", () => {
    const feet = yard.things.filter(t => t.group === "board"), jacks = yard.things.filter(t => t.group === "jack");
    expect(feet.length).toBe((c.sideStand.length + c.endStand.length) * 32 + 4); expect(jacks.length).toBe(feet.length);
    for (const { stand: { at } } of [...feet, ...jacks]) expect(at[1]).toBeCloseTo(c.ground(...layout(at[0], at[2])), 5);
    for (const { a, b } of yard.tubes) for (const p of [a, b]) expect(p[1] - c.ground(...layout(p[0], p[2])), JSON.stringify(layout(p[0], p[2]))).toBeGreaterThan(-.01);
    // Nothing sinks into the snow deeper than what holds by its weight.
    for (const triangles of solids) for (let k = 0; k < triangles.length; k += 3) if (triangles[k + 1] < c.ground(...layout(triangles[k], triangles[k + 2])) - .5) throw new Error("Buried at " + layout(triangles[k], triangles[k + 2]));
  });
  it("lets nobody stand in anything, nor float over their floor", () => {
    for (const { who, place: p } of staff) {
      const [u, v] = layout(p.x, p.z), near = around.nearest(p.x, p.z, p.y + .12, p.y + 1.8), floor = around.under(p.x, p.z, p.y + .1), label = `${who} at ${u.toFixed(1)}, ${v.toFixed(1)}`;
      expect(near, label).toBeGreaterThan(.22);
      // On a floor, or with their boots in the snow.
      if (floor > c.snow(u, v)) expect(Math.abs(p.y - floor), label).toBeLessThan(.02);
      else { expect(p.y - c.snow(u, v), label).toBeLessThan(.02); expect(p.y - c.snow(u, v), label).toBeGreaterThan(-.11); }
    }
    for (const { who, place: p } of people) {
      const [u, v] = layout(p.x, p.z), near = around.nearest(p.x, p.z, p.y + .12, p.y + 1.7);
      expect(near, `${who} of the public at ${u.toFixed(1)}, ${v.toFixed(1)}`).toBeGreaterThan(.10);
    }
  });
  it("times the racers where the photocells are", () => {
    const cells = yard.things.filter(t => t.group === "cells");
    expect(cells.length).toBe(2);
    cells.forEach(({ stand: { at, x } }, k) => {
      const side = k ? 1 : -1;
      expect(at[0]).toBeCloseTo(c.line.x + side * c.line.half, 6); expect(at[2]).toBeCloseTo(c.line.z, 6);
      expect(at[1]).toBeCloseTo(beamY(course, at[0], "a"), 6);
      expect(beamY(course, at[0], "b") - at[1]).toBeCloseTo(.12, 6);
      // Both look at each other.
      expect(x[0] * side).toBeCloseTo(-1, 6);
    });
  });
  it("shows the giant screen to the racer who stops, and the clock from both sides", () => {
    const wall = yard.things.find(t => t.group === "wall of light")!.stand, stop: V3 = [c.line.x, wall.at[1], c.line.z + c.end * .6], way = minus(stop, wall.at);
    expect(dot(wall.z, way) / Math.hypot(...way)).toBeGreaterThan(.9);
    const clocks = yard.things.filter(t => t.group === "clock").map(t => t.stand);
    expect(clocks.map(s => Math.sign(s.z[2]))).toEqual([-1, 1]);
  });
  it("prints words that can be read: neither stretched nor seen in a mirror", () => {
    const { positions: p, normals: n, second, indices } = yard.piles.get("print")!; let read = 0;
    for (let k = 0; k < indices.length; k += 3) {
      const [a, b, d] = [indices[k], indices[k + 1], indices[k + 2]], at = (i: number): V3 => [p[3 * i], p[3 * i + 1], p[3 * i + 2]], ink = (i: number) => [second[2 * i] * SHEET.width, second[2 * i + 1] * SHEET.height];
      const e = minus(at(b), at(a)), f = minus(at(d), at(a)), [ua, va] = ink(a), [ub, vb] = ink(b), [ud, vd] = ink(d), du1 = ub - ua, dv1 = vb - va, du2 = ud - ua, dv2 = vd - va, det = du1 * dv2 - du2 * dv1;
      const face: V3 = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]], area = Math.hypot(...face);
      // Blank backs and hems, and slivers, say nothing.
      if (Math.abs(det) < 30 || area < 2e-3 || second[2 * a] >= BLANK[0] && second[2 * a] <= BLANK[2] && second[2 * a + 1] >= BLANK[1] && second[2 * a + 1] <= BLANK[3]) continue;
      const right: V3 = [0, 1, 2].map(q => (e[q] * dv2 - f[q] * dv1) / det) as unknown as V3, down: V3 = [0, 1, 2].map(q => (f[q] * du1 - e[q] * du2) / det) as unknown as V3;
      const ratio = Math.hypot(...right) / Math.hypot(...down), out: V3 = [0, 1, 2].map(q => n[3 * a + q]) as unknown as V3, turn: V3 = [right[1] * down[2] - right[2] * down[1], right[2] * down[0] - right[0] * down[2], right[0] * down[1] - right[1] * down[0]];
      const [u, v] = layout(p[3 * a], p[3 * a + 2]), label = `print at ${u.toFixed(1)}, ${v.toFixed(1)}, ${(second[2 * a] * SHEET.width).toFixed(0)}×${(second[2 * a + 1] * SHEET.height).toFixed(0)}: ${ratio.toFixed(2)}`;
      if (!(ratio > .8 && ratio < 1.25)) throw new Error("Stretched " + label);
      // From left to right and from top to bottom, seen from in front.
      if (!(dot(turn, out) < 0)) throw new Error("In a mirror: " + label);
      read++;
    }
    expect(read).toBeGreaterThan(2000);
  });
  it("is drawn in a few meshes", () => {
    const count = (kit: Kit) => [...kit.piles.values()].reduce((sum, pile) => sum + pile.indices.length / 3, 0), low = new Kit(parts, PRINTS, BLANK);
    raiseFinish(low, course, c, false);
    expect(yard.piles.size).toBeLessThanOrEqual(9);
    expect(count(yard)).toBeLessThan(140000); expect(count(low)).toBeLessThan(count(yard) - 15000);
  });
  it("closes every face of its scaffolding with braces, and carries every bay", () => {
    const { tubes, joints, feet } = scaffolding({ across: [-2, 0, 2], back: [0, 2], top: [3, 4], beam: [2.9, 3.9], steps: [[1, 3.7]], ground: s => s * .1 });
    expect(feet.length).toBe(6);
    // Six posts, and three short ones from the beams to the step.
    const upright = tubes.filter(t => t.a[0] === t.b[0] && t.a[2] === t.b[2]);
    expect(upright.length).toBe(9); expect(upright.filter(t => t.a[2] === 1).every(t => Math.abs(t.a[1] - 3.4) < 1e-9 && t.b[1] < 3.7)).toBe(true);
    expect(tubes.filter(t => t.thick).length).toBe(3);
    expect(joints.every(([, y]) => y < 4)).toBe(true);
    expect(tubes.filter(t => t.a[1] !== t.b[1] && (t.a[0] !== t.b[0] || t.a[2] !== t.b[2]) && !t.thick).length).toBeGreaterThan(3);
  });
});
