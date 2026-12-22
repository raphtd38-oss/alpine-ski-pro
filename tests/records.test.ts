import { describe, expect, it } from "vitest";
import { formatTime } from "../src/game/race";
import { configurationAtStart, readRecords, compareSectors, bestSectors } from "../src/game/records";
import { formatClock } from "../src/game/timing";
import { defaultSetup } from "../src/game/ski-setup";
import type { Result } from "../src/game/types";

function run(time: number, splits: number[]): Result {
  return { valid: true, missed: 0, date: "2026-12-22", course: "GS", equipment: "GS", time, splits };
}

describe("race debrief", () => {
  const personalBest = run(65.509, [21, 44.251]);
  const attempt = run(66.752, [20, 45.501]);

  it("isolates each sector, including the final stretch, from the running split", () => {
    const report = compareSectors(attempt, personalBest);
    expect(report.map(s => s.duration)).toEqual([2000, 2550, 2125]);
    expect(report.map(s => s.delta)).toEqual([-100, 225, 0]);
    expect(report[1].start).toBe(20);
    expect(report[2].start).toBe(45.501);
    expect(report.reduce((sum, s) => sum + s.delta!, 0)).toEqual(125);
    expect(compareSectors(attempt).every(s => s.delta === undefined)).toBe(true);
  });

  it("uses the finish clock's hundredths throughout, without cumulative rounding drift", () => {
    for (const t of [0, 0.019, 1.15, 59.999, 60, 121.139, 410.55]) {
      expect(formatClock(Math.floor(t * 100))).toBe(formatTime(t));
    }
    const a = run(60.008, [3.019, 11.999, 42.775]);
    const b = run(60.001, [3.012, 12.001, 42.415]);
    const report = compareSectors(a, b);
    expect(report.reduce((sum,s) => sum + s.duration, 0)).toBe(6000);
    expect(report.reduce((sum,s) => sum + s.delta!, 0)).toBe(0);
  });

  it("never compares incompatible, incomplete or disqualified runs", () => {
    for (const ref of [run(62, [44]), run(62, [12, 12]), run(62, [20, 12]), run(62, [10, 70]),
      run(62, [NaN, 22]), { ...personalBest, valid: false }, { ...personalBest, course: "SL" as const }]) {
      expect(compareSectors(attempt, ref).every(s => s.delta === undefined)).toBe(true);
    }
    expect(compareSectors(run(65, []))).toEqual([]);
    expect(compareSectors({ ...attempt, valid: false })).toEqual([]);
    expect(compareSectors(run(65, [20, 65]))).toEqual([]);
  });

  it("combines the quickest compatible sectors without turning them into a record", () => {
    const results = [personalBest, attempt, run(14, [2]), { ...run(15, [1, 2]), valid: false }];
    expect(bestSectors(results, personalBest)).toEqual([2000, 2325, 2125]);
    expect(results[0]).toBe(personalBest);
  });

  it("retains the exact ski, weather and pace, including a stock ski", () => {
    const setup = { ...defaultSetup("GS"), radius: 32.5, flex: 99 };
    const configuration = configurationAtStart({ equipment: "GS", weather: "overcast", pace: "race", setups: { GS: setup } });
    setup.flex = 100;
    expect(configuration).toEqual({ setup: { ...setup, flex: 99 }, weather: "overcast", pace: "race" });
    expect(configurationAtStart({ equipment: "SL", weather: "snow" }).setup).toEqual(defaultSetup("SL"));
  });

  it("keeps historical times, validates optional data and limits the local ranking to ten", () => {
    const configuration = configurationAtStart({ equipment: "GS", weather: "clear" });
    const slow = Array.from({length: 12}, (_, i) => run(80 + i, [22, 46]));
    const rows = readRecords([...slow, { ...attempt, configuration }, personalBest, null, false,
      { ...run(10, []), course: "DH" }, { ...run(11, []), valid: false }, run(-1, []),
      { ...run(70, [30, 25]), configuration: { ...configuration, setup: { ...configuration.setup, flex: 1000 } } },
      { ...run(71, [30, 55]), configuration: { ...configuration, weather: "<img>" } }], "GS");
    expect(rows).toHaveLength(10);
    expect(rows.slice(0, 4).map(r => r.time)).toEqual([65.509, 66.752, 70, 71]);
    expect(rows[0].configuration).toBeUndefined();
    expect(rows[1].configuration).toEqual(configuration);
    expect(rows[2].configuration).toBeUndefined();
    expect(rows[2].splits).toEqual([]);
    expect(rows[3].configuration).toBeUndefined();
    expect(readRecords(null, "SG")).toEqual([]);
  });
});
