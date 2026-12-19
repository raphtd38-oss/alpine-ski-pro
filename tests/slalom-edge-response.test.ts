import { describe, expect, it } from "vitest";
import { COURSES, EQUIPMENT } from "../src/game/course";
import { FIXED_DT, initialState, stepPhysics } from "../src/game/physics";
import type { Course } from "../src/game/types";

// Straight 30% grade. No racing line, pole contacts, assistance or speed cap.
const slope: Course = {
  ...COURSES.SL, site: undefined, corridor: undefined, grade: .30,
  width: 100, length: 200, gates: [],
};

function trial(speedKmh: number, sign: number, held: number) {
  const s = { ...initialState(), vz: speedKmh / 3.6 };
  const tick = (steer: number) => stepPhysics(s, { steer, tuck: false, brake: false, jump: false },
    EQUIPMENT.SL, slope, FIXED_DT);
  for (let i = 0; i < 60; i++) tick(0);
  for (let i = 0; i < held; i++) tick(sign);
  return { s, tick };
}

describe("manual slalom steering at 120 Hz", () => {
  it("releases the old edge promptly and limits travel in the old direction", () => {
    const times: number[] = [];
    let overshoot = 0;
    for (const speed of [20, 30, 40, 50]) for (const sign of [-1, 1]) {
      for (const held of [24, 36, 48, 60, 72]) {
        const { s, tick } = trial(speed, sign, held);
        expect(sign * s.edge).toBeGreaterThan(.1);
        const heading = Math.atan2(s.vx, s.vz);
        let crossing = Infinity;
        for (let i = 1; i <= 96; i++) {
          tick(-sign);
          if (sign * s.edge <= 0) crossing = Math.min(crossing, i * FIXED_DT);
          overshoot = Math.max(overshoot, sign * (Math.atan2(s.vx, s.vz) - heading));
        }
        expect(s.crashCause).toBeUndefined();
        expect(sign * s.edge).toBeLessThan(-.1);
        times.push(crossing);
      }
    }
    times.sort((a, b) => a - b);
    const mid = times.length / 2;
    const median = (times[mid - 1] + times[mid]) / 2;
    const max = times[times.length - 1];
    const maxDegrees = overshoot * 180 / Math.PI;
    console.info("SL edge reversal", { median, max, maxDegrees });
    expect(median).toBeLessThanOrEqual(.190);
    expect(max).toBeLessThanOrEqual(.225);
    expect(maxDegrees).toBeLessThan(9);
  });

  it("keeps a short tap small and settles when the key is released", () => {
    for (const sign of [-1, 1]) {
      const { s, tick } = trial(40, sign, 6);
      let peak = Math.abs(s.edge);
      for (let i = 0; i < 90; i++) {
        tick(0);
        peak = Math.max(peak, Math.abs(s.edge));
      }
      expect(peak).toBeGreaterThan(.05);
      expect(peak).toBeLessThan(.25);
      expect(Math.abs(s.edge)).toBeLessThan(.02);
      expect(sign * s.vx).toBeGreaterThan(0);
    }
  });
});
