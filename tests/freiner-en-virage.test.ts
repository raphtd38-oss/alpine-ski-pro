import { describe, expect, it, vi } from "vitest";
import { BRAKE_ATTACK } from "../src/game/athlete/dynamics";
import { EQUIPMENT } from "../src/game/course";
import { FIXED_DT, initialState, stepPhysics } from "../src/game/physics";
import { angleDiff, type Course } from "../src/game/types";

// The brake with an arrow (docs/VRAIS_VIRAGES.md): the racer sets his skis across
// his way, further into the turn, and goes on turning. It replaces the pivot, which
// threw the skis right across at once. Flat, even snow.
vi.mock("../src/game/course", async original => ({ ...await original<object>(), terrainHeight: () => 0, gradient: () => [0, 0] }));

describe.each([["SL", 11], ["GS", 17], ["SG", 24], ["DH", 28]] as const)("brake and arrow in %s", (d, speed) => {
  /** Arrow for 1.6 s, with the brake or without from .6 to 1.2 s. */
  const run = (side: number, braked: boolean) => {
    const course = { id: d, length: 1e5, width: 1e4, gates: [] } as unknown as Course, s = initialState(), across: number[] = [], way: number[] = [], pace: number[] = [];
    s.z = 10; s.vz = speed;
    for (let i = 0; i < 1.6 / FIXED_DT; i++) {
      const t = i * FIXED_DT;
      stepPhysics(s, { steer: side * .6, tuck: false, brake: braked && t >= .6 && t < 1.2, jump: false }, EQUIPMENT[d], course, FIXED_DT, 1, .3, 0, d);
      expect(s.crashCause).toBeFalsy();
      const travel = Math.atan2(s.vx, s.vz);
      across.push(side * angleDiff(.5 * (s.skiYawLeft! + s.skiYawRight!), travel)); way.push(side * travel); pace.push(Math.hypot(s.vx, s.vz));
    }
    return { across, way, pace, at: (t: number) => Math.round(t / FIXED_DT) - 1 };
  };
  it("sets the skis across as long as the brake is held, further into the turn", () => {
    for (const side of [-1, 1]) {
      const { across, at } = run(side, true), held = across.slice(at(.8), at(1.2));
      expect(Math.min(...held)).toBeGreaterThan(.5 * BRAKE_ATTACK);
      expect(Math.max(...across)).toBeLessThan(BRAKE_ATTACK + .12);
      // Little by little: no more than a third of it over the first 30 ms.
      expect(across[at(.63)] - across[at(.6)]).toBeLessThan(BRAKE_ATTACK / 3);
      expect(Math.abs(across[at(1.5)])).toBeLessThan(.1);
    }
  });
  it("loses speed and goes on turning", () => {
    const free = run(1, false), braked = run(1, true);
    expect(free.pace[free.at(1.2)] - braked.pace[free.at(1.2)]).toBeGreaterThan(.06 * speed);
    expect(braked.way[free.at(1.2)] - braked.way[free.at(.6)]).toBeGreaterThan(.4 * (free.way[free.at(1.2)] - free.way[free.at(.6)]));
  });
});
