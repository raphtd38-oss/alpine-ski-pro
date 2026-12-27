// Slalom with the keys, no assistance: the brake slows the skier while he turns
// (what his skis then do: tests/freiner-en-virage.test.ts, docs/SLALOM_CLAVIER.md).
import { beforeAll, describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { configureMeasuredCourse, COURSES } from "../src/game/course";
import { play } from "./simulated-player";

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
