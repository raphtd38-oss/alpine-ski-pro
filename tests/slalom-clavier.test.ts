// Slalom with the keys, no assistance: a brake held before the arrow slows
// the skier while it turns, a stab of the brake pivots the skis. Before this
// rule any brake with an arrow pivoted at once, so a keyboard player could
// not slow down in a turn: docs/SLALOM_CLAVIER.md.
import { beforeAll, describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { configureMeasuredCourse, COURSES } from "../src/game/course";
import { PIVOT_STEER } from "../src/game/athlete/dynamics";
import { PIVOT_HOLD_SECONDS, SteerShaper } from "../src/game/steer-shaping";
import type { Discipline } from "../src/game/types";
import { play } from "./simulated-player";

const DT = 1 / 120;
/** Steer after each phase [arrow, brake, seconds] of a key sequence. */
function keys(discipline: Discipline, ...phases: [number, boolean, number][]) {
  const shaper = new SteerShaper();
  return phases.map(([steer, brake, seconds]) => {
    let out = 0;
    for (let i = 0; i < Math.round(seconds / DT); i++) out = shaper.apply({ steer, brake, tuck: false, jump: false }, false, 10, DT, discipline).steer;
    return out;
  });
}

describe("Brake and arrow keys in slalom", () => {
  it("turns without pivoting when the brake was already held", () => {
    const [, right, left] = keys("SL", [0, true, .3], [1, true, .3], [-1, true, .3]);
    expect(right).toBeGreaterThan(.7); expect(right).toBeLessThan(PIVOT_STEER[0]);
    expect(left).toBeLessThan(-.7); expect(left).toBeGreaterThan(-PIVOT_STEER[0]);
  });
  it("pivots at once on a stab of the brake, during the turn or with the arrow", () => {
    expect(keys("SL", [1, false, .2], [1, true, .05])[1]).toBe(1);
    expect(keys("SL", [1, true, .15])[0]).toBe(1);
  });
  it("still pivots when both keys are held long enough", () => {
    expect(keys("SL", [0, true, .3], [1, true, PIVOT_HOLD_SECONDS + .2])[1]).toBe(1);
  });
  it("leaves the super-G and the downhill as they were", () => {
    for (const d of ["SG", "DH"] as const) expect(keys(d, [0, true, .3], [1, true, .3])[1]).toBe(1);
  });
});

describe("Slalom of Schladming with the keys and no assistance", () => {
  beforeAll(() => {
    (globalThis as { fetch: unknown }).fetch = async (u: URL) => { const b = readFileSync(u); return { ok: true, arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), json: async () => JSON.parse(b.toString()) }; };
    return configureMeasuredCourse(new URL("../public/terrain/", import.meta.url), "SL");
  });
  it("a player who brakes when too fast finishes and misses few gates", () => {
    const gates = COURSES.SL.gates.length;
    const runs = [.14, .2].flatMap(reaction => Array.from({ length: 8 }, (_, i) => play("SL", { device: "keys", reaction, error: .05, seed: i + 1, pace: .6, brakesInTurns: true })));
    const missed = runs.reduce((a, r) => a + gates - r.passed, 0) / runs.length;
    console.log(`SL keys, no assistance: ${missed.toFixed(1)} gates missed per run of ${gates}, ${runs.filter(r => r.passed === gates).length}/${runs.length} clean`);
    expect(runs.every(r => r.finished)).toBe(true);
    // 6.3 with the same players before this rule.
    expect(missed).toBeLessThan(4);
  }, 240000);
});
