import { describe, expect, it } from "vitest";
import { steeringFromDirections, steeringFromAnalog } from "../src/game/input";
import { FIXED_DT, initialState, stepPhysics } from "../src/game/physics";
import { COURSES, EQUIPMENT } from "../src/game/course";
import { replayAt } from "../src/game/race";
import type { Controls, Frame } from "../src/game/types";

const gear = EQUIPMENT.SG;
const course = COURSES.SG;
const controls = (steer: number): Controls =>
  ({ steer, tuck: true, brake: false, jump: false });

describe("reference-based World Cup ski physics and 25-bone posture", () => {
  it("maps the same screen-left/right motion on keyboard, touch and pad", () => {
    // With the chase camera looking toward +Z, right on screen is world -X.
    expect(steeringFromDirections(true, false)).toBe(1);
    expect(steeringFromDirections(false, true)).toBe(-1);
    expect(steeringFromDirections(true, true)).toBe(0);
    expect(steeringFromDirections(false, false)).toBe(0);
    expect(steeringFromAnalog(-0.8)).toBeCloseTo(0.8);
    expect(steeringFromAnalog(0.8)).toBeCloseTo(-0.8);
    expect(steeringFromAnalog(NaN)).toBe(0);
  });

  it("turns into a held edge without endless synthetic skidding", () => {
    const right = { ...initialState(), vz: 27 };
    const left = { ...initialState(), vz: 27 };
    for (let i = 0; i < 72; i++) {
      stepPhysics(right, controls(0.85), gear, course, FIXED_DT);
      stepPhysics(left, controls(-0.85), gear, course, FIXED_DT);
    }
    expect(right.edge).toBeGreaterThan(0.55);
    expect(left.edge).toBeLessThan(-0.55);
    expect(right.vx).toBeGreaterThan(0);
    expect(left.vx).toBeLessThan(0);
    expect(right.lateralAcceleration).toBeGreaterThan(3);
    expect(left.lateralAcceleration).toBeLessThan(-3);
    expect(right.skid).toBeLessThan(0.65);
    expect(left.skid).toBeLessThan(0.65);
    expect(right.balance).toBeGreaterThan(0.3);
    expect(left.balance).toBeGreaterThan(0.3);
  });

  it("interpolates real forces in new replay frames and accepts legacy frames", () => {
    const base: Frame = {
      t: 0, x: 0, z: 0, heading: 0, edge: 0, height: 0,
      tuck: 1, fallen: 0, lateralAcceleration: 0,
      vx: 0, vz: 20,
    };
    const middle = replayAt([base, {
      ...base, t: 1, x: 6, z: 24,
      lateralAcceleration: 14, vx: 12, vz: 30,
    }], 0.5);
    expect(middle?.lateralAcceleration).toBeCloseTo(7);
    expect(middle?.vx).toBeCloseTo(6);
    const old = replayAt([
      { ...base, lateralAcceleration: undefined },
      { ...base, t: 1, lateralAcceleration: undefined },
    ], 0.5);
    expect(old?.lateralAcceleration).toBeUndefined();
  });
});
