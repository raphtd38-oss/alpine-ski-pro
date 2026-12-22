// Giant slalom with the keys and no assistance. Before, the brake and an
// arrow key together pivoted the skis across the travel at once, and a player
// answering 0.25 s later could not take it back: docs/CHANGEMENT_DE_CARRE.md.
import { beforeAll, describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { configureMeasuredCourse, COURSES } from "../src/game/course";
import { FIXED_DT } from "../src/game/physics";
import { PIVOT_STEER } from "../src/game/athlete/dynamics";
import { PIVOT_HOLD_SECONDS, SteerShaper } from "../src/game/steer-shaping";
import type { Discipline } from "../src/game/types";
import { play } from "./simulated-player";

(globalThis as { fetch: unknown }).fetch = async (u: URL) => {
  const b = readFileSync(u);
  return { ok: true, arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), json: async () => JSON.parse(b.toString()) };
};

/** Largest steer reached while brake and arrow are held for `seconds`. */
function press(shaper: SteerShaper, side: number, seconds: number, discipline: Discipline, analog = false) {
  let most = 0;
  for (let t = 0; t < seconds; t += FIXED_DT)
    most = Math.max(most, Math.abs(shaper.apply({ steer: side, tuck: false, brake: true, jump: false }, analog, 10, FIXED_DT, discipline).steer));
  return most;
}

describe("Brake and arrow key in giant slalom", () => {
  it("turns without pivoting the skis on a short press", () => {
    expect(press(new SteerShaper(), 1, PIVOT_HOLD_SECONDS - .02, "GS")).toBeLessThan(PIVOT_STEER[0]);
  });
  it("pivots when both are held", () => {
    expect(press(new SteerShaper(), 1, PIVOT_HOLD_SECONDS + .25, "GS")).toBe(1);
  });
  it("starts again as an ordinary braked turn on the other side", () => {
    const shaper = new SteerShaper();
    press(shaper, 1, 1, "GS");
    expect(press(shaper, -1, PIVOT_HOLD_SECONDS - .02, "GS")).toBeLessThan(PIVOT_STEER[0]);
  });
  it("leaves the unbraked turn, the mouse and the other disciplines alone", () => {
    const free = new SteerShaper();
    let steer = 0;
    for (let t = 0; t < .2; t += FIXED_DT) steer = free.apply({ steer: 1, tuck: false, brake: false, jump: false }, false, 10, FIXED_DT, "GS").steer;
    expect(steer).toBe(1);
    expect(press(new SteerShaper(), 1, .2, "GS", true)).toBe(1);
    for (const d of ["SL", "SG", "DH"] as const) expect(press(new SteerShaper(), 1, .2, d)).toBe(1);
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
