import { expect, it } from "vitest";
import { GateClearance } from "../src/game/gate-clearance";
import { initialState } from "../src/game/physics";
import { STANCE_HALF } from "../src/game/athlete/anatomy";
const at = (x: number, z: number) => ({
  ...initialState(),
  x,
  z,
  heading: 0,
  skiYawLeft: 0,
  skiYawRight: 0,
});
const gate = { id: 0, x: 0, z: 0, width: 4, heading: 0 };
it("measures each crossing at its own tick and clears on restart", () => {
  const gauge = new GateClearance();
  expect(gauge.sample(gate, at(2, -2), at(2, -0.5), 2)).toBeUndefined();
  const gap = gauge.sample(gate, at(2, -0.5), at(0, 0.5), 2)!;
  expect(gap.tips).toBeCloseTo(-STANCE_HALF);
  expect(gap.boots).toBeCloseTo(1 - STANCE_HALF);
  gauge.sample(gate, at(0, -2), at(0, -0.5), 2);
  gauge.reset();
  expect(gauge.sample(gate, at(0, -0.5), at(0, 0.5), 2)).toBeUndefined();
});
it("does not invent an outside pole on a single-pole course", () => {
  const gauge = new GateClearance();
  expect(
    gauge.sample({ ...gate, singlePole: true }, at(-5, -2), at(-5, 1), 2)!.tips,
  ).toBeGreaterThan(6);
  expect(gauge.sample(gate, at(-5, -2), at(-5, 1), 2)!.tips).toBeLessThan(0);
});
