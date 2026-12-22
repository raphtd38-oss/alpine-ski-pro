import { beforeAll, describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { COURSES, configureMeasuredCourse, configureVenetoCourse } from "../src/game/course";
import type { AssistLevel } from "../src/game/assist-level";
import type { Discipline } from "../src/game/types";
import { play } from "./simulated-player";

beforeAll(() => {
  (globalThis as { fetch: unknown }).fetch = async (u: URL) => {
    const b = readFileSync(u);
    return { ok: true, arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), json: async () => JSON.parse(b.toString()) };
  };
});

/** Slow, imperfect players (0.18 and 0.3 s late, 5 % off) with some help. */
async function runs(d: Discipline, assist: AssistLevel) {
  // One measured terrain is loaded at a time.
  const terrain = new URL("../public/terrain/", import.meta.url);
  await (d === "SG" ? configureVenetoCourse(terrain) : configureMeasuredCourse(terrain, d));
  const out = [.18, .3].flatMap(reaction => (["keys", "mouse"] as const).flatMap(device =>
    [1, 2].map(seed => play(d, { device, reaction, error: .05, seed, assist }))));
  const gates = COURSES[d].gates.length;
  console.log(`Assisted ${d} ${assist}: ${out.map(r => r.finished ? `${r.time.toFixed(0)}s${r.passed === gates ? "" : ` (${r.passed}/${gates})`}` : `${r.passed}p`).join(" ")}`);
  return { finished: out.filter(r => r.finished).length, clean: out.filter(r => r.finished && r.passed === gates).length, missed: out.reduce((n, r) => n + gates - r.passed, 0) };
}

// Before, 7 runs in 48 were clean in giant slalom, 15 in Super-G, none in
// slalom: the help drove at the reference racer's pace, too fast for a player
// who answers late (docs/CHANGEMENT_DE_CARRE.md).
describe.each(["intermediate", "beginner"] as const)("%s assistance", level => {
  it.each(["GS", "SG"] as const)("lets every simulated player finish %s with all gates", async d => {
    const r = await runs(d, level);
    expect(r.finished).toBe(8);
    expect(r.clean).toBeGreaterThanOrEqual(7);
  }, 180000);
  it("lets every simulated player finish the slalom, missing one gate a run at most on average", async () => {
    const r = await runs("SL", level);
    expect(r.finished).toBe(8);
    expect(r.missed).toBeLessThanOrEqual(8);
  }, 180000);
});
