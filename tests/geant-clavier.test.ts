// Giant slalom with the keys and no assistance. The brake and an arrow key
// together no longer pivot the skis: they set them a little across, and only as
// long as the brake is held (docs/VRAIS_VIRAGES.md).
import { beforeAll, describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { configureMeasuredCourse, COURSES } from "../src/game/course";
import { FIXED_DT } from "../src/game/physics";
import { SteerShaper } from "../src/game/steer-shaping";
import { play } from "./simulated-player";

(globalThis as { fetch: unknown }).fetch = async (u: URL) => {
  const b = readFileSync(u);
  return { ok: true, arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), json: async () => JSON.parse(b.toString()) };
};

describe("Brake and arrow key in giant slalom", () => {
  // What the skis then do: tests/freiner-en-virage.test.ts.
  it("the brake leaves the edge that the arrow sets", () => {
    for (const d of ["SL", "GS", "SG", "DH"] as const) {
      const braked = new SteerShaper(), free = new SteerShaper();
      for (let t = 0; t < 1; t += FIXED_DT) {
        const c = { steer: t < .5 ? 1 : -1, tuck: false, jump: false };
        expect(braked.apply({ ...c, brake: true }, false, 10, FIXED_DT, d).steer).toBe(free.apply({ ...c, brake: false }, false, 10, FIXED_DT, d).steer);
      }
    }
  });
});

describe("Giant slalom of Adelboden, keys, no assistance", () => {
  beforeAll(() => configureMeasuredCourse(new URL("../public/terrain/", import.meta.url), "GS"));
  // A careful player: 60 % of the reference racer's speed margin.
  it.each([.18, .25])("a careful player answering in %s s passes every gate", reaction => {
    const gates = COURSES.GS.gates.length;
    const runs = Array.from({ length: 16 }, (_, i) => play("GS", { device: "keys", reaction, error: .05, seed: i + 1, pace: .6 }));
    const clean = runs.filter(r => r.finished && r.passed === gates);
    console.log(`GS keys ${reaction} s: ${clean.length}/16 clean, ${(clean.reduce((a, r) => a + r.time, 0) / Math.max(1, clean.length)).toFixed(1)} s`);
    expect(clean.length).toBeGreaterThanOrEqual(15);
  }, 240000);
});
