import { describe, expect, it } from "vitest";
import { COURSES } from "../src/game/course";
import { initialState } from "../src/game/physics";
import { PoleSimulation } from "../src/game/poles";
import type { SkierState } from "../src/game/types";
import { Race } from "../src/game/race";

const gate = { id: 0, x: 0, z: 10, width: 7.6 };
const course = { ...COURSES.SG, length: 100, gates: [gate] };
const DT = 1 / 120;
const target = gate.width / 2;

describe("Super-G elastic gate pairs", () => {
  it("keeps 2 physical pole pairs per gate", () => {
    const p = new PoleSimulation(course);
    expect(p.poles).toHaveLength(2);
    for (const pair of p.poles) expect(pair.posts).toHaveLength(2);
  });

  it("lets a skier pass through the open corridor without wall collision", () => {
    const sim = new PoleSimulation(course);
    const race = new Race(course, "SG");
    race.phase = "racing";
    const before = { ...initialState(), x: 0, z: 9, vz: 27 };
    const after = { ...before, z: 11 };
    sim.update(before, after, DT);
    race.update(before, after, DT, false);
    expect(sim.lastImpacts).toBe(0);
    expect(race.gateStatus).toEqual(["passed"]);
  });

  it("counts a pole brush without treating the entire fanion as a wall", () => {
    const sim = new PoleSimulation(course);
    const race = new Race(course, "SG");
    race.phase = "racing";
    const before = { ...initialState(), x: target - 0.26, z: 9, vz: 20 };
    const after = { ...before, z: 11 };
    sim.update(before, after, DT);
    race.update(before, after, DT, false);
    expect(sim.lastImpacts).toBe(1);
    expect(race.gateStatus).toEqual(["passed"]);
  });
  it("lets a leaning racer brush the pole with his arm without blocking the corridor", () => {
    // 0.69 m from the pole, a racer still strikes it with his forearm when his
    // body stands well inside his skis; upright, his hands are 0.35 m from them.
    const pass = (aside: number) => {
      const sim = new PoleSimulation(course), sway = { x: aside, z: 0, vx: 0, vz: 0 };
      const before = { ...initialState(), x: target - 0.69, z: 9, vz: 28, mechanics: { sway } as SkierState["mechanics"] };
      const after = { ...before, z: 11 };
      sim.update(before, after, DT);
      return { hits: sim.lastImpacts, kind: sim.lastImpactKind, lost: 1 - after.vz / 28, crash: after.crashCause };
    };
    expect(pass(0).hits).toBe(0);
    const leaning = pass(.45);
    expect(leaning.hits).toBe(1);
    expect(leaning.kind).toBe("arm");
    expect(leaning.crash).toBeUndefined();
    expect(leaning.lost).toBeGreaterThan(0);
    expect(leaning.lost).toBeLessThan(.012);
  });

  it("never touches the poles when skier stays in the center of the opening", () => {
    const sim = new PoleSimulation(course);
    const before = { ...initialState(), x: 0, z: 9, vz: 26 };
    const after = { ...before, z: 11 };
    sim.update(before, after, DT);
    expect(sim.lastImpacts).toBe(0);
    expect(sim.poles.every(p => p.impacts === 0)).toBe(true);
  });

});