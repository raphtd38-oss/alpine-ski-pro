import { describe, expect, it } from "vitest";
import { litStations, selectFloodlightStations, CORTINA_LIGHT_STATIONS } from "../src/render/cortina-atmosphere";
import { cutOf } from "../src/game/ski-track";
import { thrownBySki } from "../src/game/snow-throw";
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
  it("lights none of them by day: the sun does", () => {
    for (let z = 0; z < 2200; z += 20) expect(litStations("daylight", z, 4)).toEqual([]);
    expect(litStations("sunset", 780, 3)).toEqual(selectFloodlightStations(780, 3));
    expect(litStations("sunset", 780, 3).length).toBeGreaterThan(0);
  });
  it("reverses snow load correctly: the outside ski sprays harder in both turns", () => {
    for (const way of [1, -1]) {
      // In a left turn (edge > 0) the outside ski is the one on the -X side.
      const [far, near] = way > 0 ? [0, 1] as const : [1, 0] as const;
      const s = { vx: -.6 * way, vz: 30, height: 0, heading: 0, edge: .95 * way, [far ? "normalForceRight" : "normalForceLeft"]: 1500, [near ? "normalForceRight" : "normalForceLeft"]: 500 };
      const outside = thrownBySki(s, far), inside = thrownBySki(s, near);
      expect(outside.mass).toBeGreaterThan(2 * inside.mass);
      expect(outside.side).toBe(-way);
      expect(cutOf(s, far)!.depth).toBeGreaterThan(cutOf(s, near)!.depth);
      expect(cutOf(s, far)!.high).toBeGreaterThan(cutOf(s, near)!.high);
    }
  });
  it("retains the stricter V4 banner threshold and number of course gates", () => {
    expect(BANNER_CRASH_THRESHOLD).toBe(0.30); // Explicit V4 gameplay change, not a FIS rule.
    expect(COURSES.SG.gates).toHaveLength(42);
  });
});
