import { describe, expect, it } from "vitest";
import { selectFloodlightStations, CORTINA_LIGHT_STATIONS } from "../src/render/cortina-atmosphere";
import { skiSnowMark, snowPlumeSource } from "../src/game/snow-contact";
import { initialState } from "../src/game/physics";
import { BANNER_CRASH_THRESHOLD } from "../src/game/banner-contact";
import { COURSES } from "../src/game/course";

const baseline = { speedMps: 30, edge: 1, engagement: 0.90,
  pressure: 1.35, skid: 0.05, physicsLoad: .87 };
describe("physical spotlight safety budget and snow spraying from BOTH outside skis", () => {
  it("selects the closest stations with strict light budget", () => {
    expect(CORTINA_LIGHT_STATIONS).toHaveLength(15);
    for (const budget of [0, 1, 2, 3, 4]) {
      const positions = selectFloodlightStations(780, budget);
      expect(positions.length).toBeLessThanOrEqual(budget);
      expect(new Set(positions).size).toBe(positions.length);
      expect(positions.every(i => i >= 0 && i < 15)).toBe(true);
    }
    expect(selectFloodlightStations(99999, 4)).toEqual([]);
    expect(selectFloodlightStations(780, 1)).toEqual([5]);
  });
  it("reverses snow load correctly: the outside ski sprays harder in both turns", () => {
    const s = initialState();
    s.edge = -.95;
    s.load = .13;
    s.pressure = 1.5;
    s.skid = .4;
    const right = skiSnowMark(s, 1);
    const left = skiSnowMark(s, -1);
    expect(right.outside).toBe(true);
    expect(right.load).toBeGreaterThan(left.load);
    expect(right.ridgeHeightM).toBeGreaterThan(left.ridgeHeightM);
    const outside = snowPlumeSource(s, 1, 30, 0.5);
    const inside = snowPlumeSource(s, 5, 30, 0.5);
    expect(outside.skiSide).toBe(1);
    expect(inside.skiSide).toBe(-1);
    expect(outside.strength).toBeGreaterThan(inside.strength);
  });
  it("retains the stricter V4 banner threshold and number of course gates", () => {
    expect(BANNER_CRASH_THRESHOLD).toBe(0.30); // Explicit V4 gameplay change, not a FIS rule.
    expect(COURSES.SG.gates).toHaveLength(42);
  });
});
