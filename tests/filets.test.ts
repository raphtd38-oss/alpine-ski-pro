import { beforeAll, describe, expect, it } from "vitest";
import { corridorEdge } from "../src/game/corridor-geometry";
import { EQUIPMENT, courseAxis, courseCenterX, courseEdgeDistance, courseNet, courseNetX, terrainHeight } from "../src/game/course";
import { beginMajorCrash } from "../src/game/crash";
import { FUNNEL_M } from "../src/game/finish-compound";
import { FIXED_DT, initialState, stepPhysics } from "../src/game/physics";
import { NET_LANE, NET_STEP, netRows, ROWS_APART } from "../src/game/soft-net";
import type { Course, Discipline, SkierState } from "../src/game/types";
import { hangRow, LEVELS, NET_TALL } from "../src/render/nets/cloth";
import { dice, loadCourse } from "./drawn-run";

// The nets have no steps (docs/FILETS.md): how far they are changes no faster
// than one moves, they are drawn where a racer runs into them, and one who slides
// along them is never put aside at once. How they give way: filets-souples.test.ts.

for (const id of ["SL", "GS", "SG", "DH"] as Discipline[]) describe("the nets · " + id, () => {
  let course: Course;
  const end = () => course.length - FUNNEL_M;
  beforeAll(async () => { course = await loadCourse(id); });

  it("are at a distance that changes no faster than one moves", () => {
    const roll = dice(41); let worst = 0, near = 0;
    for (let k = 0; k < 40000; k++) {
      const z = 2 + roll() * (end() - 4), side = roll() < .5 ? -1 : 1, x = courseCenterX(z, course) + side * (courseNetX(z, side, course) + 24 * (roll() - .5));
      const way = 2 * Math.PI * roll(), far = .02 + 2 * roll(), u = x + far * Math.cos(way), v = z + far * Math.sin(way);
      const a = courseNet(x, z, course), b = courseNet(u, v, course);
      // The two sides of the piste have each their width: only near one net.
      if (a.side !== b.side) continue;
      near++; worst = Math.max(worst, Math.abs(a.edge - b.edge) / far);
      expect(Math.hypot(a.nx, a.nz)).toBeCloseTo(1, 6);
    }
    expect(near).toBeGreaterThan(30000);
    expect(worst).toBeLessThan(1.000001);
  });

  it("leave the piste as wide as it was measured, and a few metres wider where it had a step", () => {
    const axis = courseAxis(course), wider: number[] = [];
    for (const row of netRows(course).slice(0, 2)) row.x.forEach((x, i) => wider.push(corridorEdge(axis, course.corridor, course.width / 2, x, row.z[i]).edge));
    wider.sort((a, b) => a - b);
    expect(wider[0]).toBeGreaterThan(-.01);
    expect(wider[Math.floor(wider.length / 2)]).toBeLessThan(.2);
    expect(wider.at(-1)).toBeLessThan(11);
  });

  it("are drawn where a racer runs into them, without a gap", () => {
    const rows = netRows(course), ground = (x: number, z: number) => terrainHeight(x, z, course);
    expect(rows.slice(0, 2).map(r => [r.side, r.out])).toEqual([[-1, 0], [1, 0]]);
    rows.forEach((row, r) => {
      const last = row.x.length - 1; expect([0, ROWS_APART, 2 * ROWS_APART]).toContain(row.out);
      if (r < 2) { expect(row.z[0]).toBeLessThan(2); expect(row.z[last]).toBeGreaterThan(end() - NET_STEP); }
      let off = 0, gap = 0;
      for (let i = 0; i <= last; i++) {
        off = Math.max(off, Math.abs(courseEdgeDistance(row.x[i], row.z[i], course) - row.out));
        if (i) gap = Math.max(gap, Math.hypot(row.x[i] - row.x[i - 1], row.z[i] - row.z[i - 1]));
      }
      expect(off).toBeLessThan(.05); expect(gap).toBeLessThan(NET_STEP * 1.02);
      const { rest } = hangRow(row, r, ground); let lowest = Infinity, highest = 0, aside = 0;
      for (let k = 0; k < rest.length; k += 3) {
        const c = Math.floor(k / 3 / LEVELS); lowest = Math.min(lowest, rest[k + 1]); highest = Math.max(highest, rest[k + 1]);
        if (k / 3 % LEVELS === 0) aside = Math.max(aside, Math.hypot(rest[k] - row.x[c], rest[k + 2] - row.z[c]));
      }
      expect(aside).toBeLessThan(.02); expect(lowest).toBeGreaterThan(0); expect(highest).toBeLessThanOrEqual(NET_TALL); expect(highest).toBeGreaterThan(1.9);
    });
  });

  it("let a fallen racer slide along them without ever putting him aside at once", () => {
    const roll = dice(7), nets = netRows(course); let held = 0, worst = 0;
    for (let k = 0; k < 60; k++) {
      const side = k % 2 ? 1 : -1, row = nets[k % 2], i = Math.floor(roll() * .95 * row.x.length), x = row.x[i], z = row.z[i], net = courseNet(x, z, course), speed = 12 + 16 * roll(), out = .5 * roll();
      // From a metre before the net, down along it and a little into it.
      const s: SkierState = { ...initialState(), x: x - 1.2 * net.nx, z: z - 1.2 * net.nz, vx: speed * (out * net.nx - side * net.nz), vz: speed * (out * net.nz + side * net.nx) };
      s.heading = Math.atan2(s.vx, s.vz);
      beginMajorCrash(s, "edge", side, .6);
      for (let t = 0; t < 4 / FIXED_DT; t++) {
        const from = { x: s.x, z: s.z }, fast = Math.hypot(s.vx, s.vz);
        stepPhysics(s, { steer: 0, tuck: false, brake: false, jump: false }, EQUIPMENT[id], course, FIXED_DT, 1, 0, 0);
        if (s.z > end()) break;
        const edge = courseEdgeDistance(s.x, s.z, course);
        if (edge > -.8) held++;
        expect(edge).toBeLessThan(NET_LANE + .01);
        worst = Math.max(worst, Math.hypot(s.x - from.x, s.z - from.z) - 2 * fast * FIXED_DT);
      }
    }
    expect(held).toBeGreaterThan(500);
    // It gives him back what he went into it, no more: he was put 4 to 5 m aside
    // where the nets had steps.
    expect(worst).toBeLessThan(.05);
  });
});
