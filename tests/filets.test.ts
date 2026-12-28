import { beforeAll, describe, expect, it } from "vitest";
import { corridorEdge } from "../src/game/corridor-geometry";
import { EQUIPMENT, courseAxis, courseCenterX, courseEdgeDistance, courseNet, courseNetX, terrainHeight } from "../src/game/course";
import { beginMajorCrash } from "../src/game/crash";
import { FUNNEL_M } from "../src/game/finish-compound";
import { FIXED_DT, initialState, stepPhysics } from "../src/game/physics";
import type { Course, Discipline, SkierState } from "../src/game/types";
import { netFeet, safetyNets } from "../src/render/nets";
import { dice, loadCourse } from "./drawn-run";

// The nets have no steps (docs/FILETS.md): how far they are changes no faster
// than one moves, they are drawn where they stop a racer, and one who slides
// along them is never put aside at once.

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
    for (const side of [-1, 1]) for (const [x, z] of netFeet(course, side, .5)) wider.push(corridorEdge(axis, course.corridor, course.width / 2, x, z).edge);
    wider.sort((a, b) => a - b);
    expect(wider[0]).toBeGreaterThan(-.01);
    expect(wider[Math.floor(wider.length / 2)]).toBeLessThan(.2);
    expect(wider.at(-1)).toBeLessThan(11);
  });

  it("are drawn where they stop a racer, without a gap", () => {
    for (const side of [-1, 1]) {
      const feet = netFeet(course, side, .5);
      expect(feet[0][1]).toBeLessThan(2); expect(feet.at(-1)![1]).toBeGreaterThan(end() - .01);
      feet.forEach(([x, z], i) => {
        expect(Math.abs(courseEdgeDistance(x, z, course))).toBeLessThan(.01);
        if (i) expect(Math.hypot(x - feet[i - 1][0], z - feet[i - 1][1])).toBeLessThan(.51);
      });
    }
    const ground = (x: number, z: number) => terrainHeight(x, z, course), { place, indices, posts } = safetyNets(course, ground, true);
    let lowest = Infinity, highest = -Infinity;
    for (let i = 0; i < place.length; i += 3) { const over = place[i + 1] - ground(place[i], place[i + 2]); lowest = Math.min(lowest, over); highest = Math.max(highest, over); }
    expect(lowest).toBeGreaterThan(0); expect(highest).toBeLessThan(1.7);
    expect(indices.every(i => i < place.length / 3)).toBe(true);
    expect(posts.length).toBeGreaterThan(2 * end() / 24 - 2);
  });

  it("let a fallen racer slide along them without ever putting him aside at once", () => {
    const roll = dice(7), nets = [-1, 1].map(side => netFeet(course, side, .5)); let held = 0, worst = 0;
    for (let k = 0; k < 60; k++) {
      const side = k % 2 ? 1 : -1, feet = nets[k % 2], [x, z] = feet[Math.floor(roll() * .95 * feet.length)], net = courseNet(x, z, course), speed = 12 + 16 * roll(), out = .5 * roll();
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
        expect(edge).toBeLessThan(-.6);
        worst = Math.max(worst, Math.hypot(s.x - from.x, s.z - from.z) - 2 * fast * FIXED_DT);
      }
    }
    expect(held).toBeGreaterThan(500);
    // It gives him back what he went into it, no more: he was put 4 to 5 m aside
    // where the nets had steps.
    expect(worst).toBeLessThan(.05);
  });
});
