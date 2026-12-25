// The four courses can be skied without ever braking, every gate passed, by
// a player who sees late and errs (docs/VIRAGES_SANS_FREIN.md). On the courses
// and the physics before, keyboard players who never braked missed 31 gates of
// 64 per run in slalom, 42 of 53 in giant slalom and 11 of 43 in super-G, and
// even a perfect player missed gates in every discipline.
import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { configureMeasuredCourse, COURSES, measuredTerrain } from "../src/game/course";
import { checkGates } from "../src/game/course-setter";
import { GATE_SETS } from "../src/game/measured-gate-sets";
import { raceSet } from "../src/game/race-sets";
import { measuredRacingTargets } from "../src/game/race-spline";
import { crossings } from "./gate-crossings";
import { play } from "./simulated-player";

(globalThis as { fetch: unknown }).fetch = async (u: URL) => {
  const b = readFileSync(u);
  return { ok: true, arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), json: async () => JSON.parse(b.toString()) };
};
const base = new URL("../public/terrain/", import.meta.url);

/** Least mean turn from one gate to the next (deg). Turns, not braking, hold
 * the speed. The courses before had 12.5, 14.7, 16.7 and 8.3; the slalom lost
 * its hairpins and vertical combinations, the others turn more. */
const TURN = { SL: 11, GS: 16, SG: 20, DH: 8.5 };
/** Least distance (m) from the middle of a gate the racer turns round to where
 * he crosses it, on the side of its pole. A search for easier gates had put
 * fifteen gates of the super-G across the line, passed by the other end. */
const OWN_SIDE_M = { SL: .3, GS: .5, SG: .8, DH: 1 };

describe.each(["SL", "GS", "SG", "DH"] as const)("%s without braking", d => {
  it("lets players pass every gate, keys or mouse", async () => {
    const c = await configureMeasuredCourse(base, d), gates = c.gates.length;
    const missed = (player: Omit<Parameters<typeof play>[1], "noBrake">) => {
      const r = play(d, { ...player, noBrake: true });
      return r.finished ? gates - r.passed : Infinity;
    };
    expect(missed({ device: "mouse", reaction: 0, error: 0, seed: 1 }), "perfect player").toBe(0);
    for (const device of ["keys", "mouse"] as const) {
      const runs = Array.from({ length: 12 }, (_, i) => missed({ device, reaction: .2, error: .05, seed: 301 + i }));
      console.log(`${d} without braking, ${device}: gates missed ${runs.join(" ")}`);
      expect(runs.filter(n => n === 0).length, `${device}: ${runs.join(" ")}`).toBeGreaterThanOrEqual(8);
    }
  }, 240000);
  it("turns from gate to gate", async () => {
    const c = await configureMeasuredCourse(base, d), t = measuredRacingTargets(c.gates.map(g => ({ ...g })), c.length);
    let sum = 0;
    for (let i = 1; i <= c.gates.length; i++) {
      const a = Math.atan2(t[i].x - t[i - 1].x, t[i].z - t[i - 1].z), b = Math.atan2(t[i + 1].x - t[i].x, t[i + 1].z - t[i].z);
      sum += Math.abs(b - a);
    }
    const mean = sum / c.gates.length * 180 / Math.PI;
    console.log(`${d} mean turn ${mean.toFixed(1)} deg`);
    expect(mean).toBeGreaterThan(TURN[d]);
  });
  it("is turned round its own poles, by gates that face the racer", async () => {
    const c = await configureMeasuredCourse(base, d), at = crossings(c.gates, c.length);
    const least = Math.min(...at.filter((_, i) => c.gates[i].turning).map(p => p.own)), askew = Math.max(...at.map(p => Math.abs(p.askew))) * 180 / Math.PI;
    console.log(`${d} crossed ${least.toFixed(1)} m or more on the side of the pole, ${askew.toFixed(0)} deg or less from square`);
    // The middle of an opening is 1.9 m from the pole in slalom, 5 m in downhill.
    expect(least).toBeGreaterThan(OWN_SIDE_M[d]);
    expect(askew).toBeLessThan(26);
  });
  it("keeps the setter's FIS rules on the terrain", async () => {
    const c = await configureMeasuredCourse(base, d);
    expect(() => checkGates(c.gates, measuredTerrain(c)!, c.corridor, GATE_SETS[d])).not.toThrow();
    expect(c.gates).toHaveLength(GATE_SETS[d].gates);
    expect(c.gates.filter(g => g.turning)).toHaveLength(GATE_SETS[d].directionChanges);
    // Each load gives new gates: a run may change its own.
    expect(raceSet(d)[0]).not.toBe(raceSet(d)[0]);
    expect(COURSES[d].subtitle).toContain(`${c.gates.length} portes`);
  });
});
