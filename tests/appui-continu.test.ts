// The athlete keeps his skis on the snow through a turn, and the turn ends with
// the command (docs/APPUI_CONTINU.md).
import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "fs";
import { COURSES, EQUIPMENT, configureMeasuredCourse, gradient } from "../src/game/course";
import { FIXED_DT, initialState, stepPhysics } from "../src/game/physics";
import { BUILD_SECONDS, SPEED_BUILD_SECONDS, SteerShaper } from "../src/game/steer-shaping";
import { SimulatedRun } from "./simulated-player";

(globalThis as { fetch: unknown }).fetch = async (u: URL) => {
  const b = readFileSync(u);
  return { ok: true, arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), json: async () => JSON.parse(b.toString()) };
};
const base = new URL("../public/terrain/", import.meta.url);
const PLAYERS = 8;

/** Keyboard players who never brake, over the whole course: how often the
 * athlete leaves the snow leaning into a turn (a break in the slope, where the
 * ground itself drops away, is not counted), how long a held key stays without
 * an answer (less than 0.3 g after 0.35 s, from 8 m/s), and the share of the
 * turning time in which the side force goes up and down at every tick. */
async function turns(d: "GS" | "SG" | "DH") {
  const c = await configureMeasuredCourse(base, d);
  let hops = 0, unanswered = 0, turning = 0, flutter = 0;
  for (let i = 0; i < PLAYERS; i++) {
    const run = new SimulatedRun(d, { device: "keys", reaction: .2, error: .05, noBrake: true, seed: 2001 + i });
    const ground: number[] = [], forces: number[] = [];
    let off = 0, drop = 0, side = 0, held = 0;
    while (run.running) {
      run.step();
      const s = run.state, m = s.mechanics!, [gx, gz] = gradient(s.x, s.z, c), fall = gx * s.vx + gz * s.vz;
      ground.push(fall); if (ground.length > 30) ground.shift();
      if (run.race.time < 4) continue;
      forces.push(s.lateralAcceleration / 9.81); if (forces.length > 6) forces.shift();
      if (Math.abs(m.bank.angle) > .2) {
        const steps = forces.slice(1).map((f, k) => f - forces[k]);
        turning++; if (steps.every((f, k) => Math.abs(f) > .15 && (!k || f * steps[k - 1] < 0))) flutter++;
      }
      const load = m.skis[0].load + m.skis[1].load;
      if (load < 50 && (off || Math.abs(m.bank.angle) > .35)) { off++; drop = Math.max(drop, Math.max(...ground) - fall); }
      else { if (off * FIXED_DT > .06 && drop < 1) hops++; off = drop = 0; }
      const now = Math.hypot(s.vx, s.vz) > 8 && Math.abs((run as any).applied) >= .7 ? Math.sign((run as any).applied) : 0;
      held = now && now === side ? held + FIXED_DT : 0; side = now;
      if (held > .35 && s.lateralAcceleration * side < .3 * 9.81) unanswered += FIXED_DT;
    }
  }
  return { hops: hops / PLAYERS, unanswered: unanswered / PLAYERS, flutter: flutter / turning };
}

describe("support through the turns", () => {
  // The turn of the owner's complaint: a key held right after a turn the other
  // way. The skis used to leave the snow after 0.7 s, for a tenth of a second.
  // First in the file: the even slopes are those of the courses before their
  // measured terrain is loaded.
  it.each([["GS", 14], ["GS", 16], ["GS", 18], ["GS", 20], ["DH", 25]] as const)("holds a turn on an even slope (%s, %i m/s)", (d, speed) => {
    const c = COURSES[d], s = { ...initialState(), z: 300, vz: speed }, shaper = new SteerShaper();
    s.verticalSpeed = gradient(s.x, s.z, c)[1] * speed;
    let least = Infinity;
    for (let i = 0; i < 360; i++) {
      const t = i * FIXED_DT - 2, key = t >= 0 ? 1 : t >= -.8 ? -1 : 0;
      const input = shaper.apply({ steer: key, tuck: false, brake: false, jump: false }, false, Math.hypot(s.vx, s.vz), FIXED_DT, d);
      stepPhysics(s, input, EQUIPMENT[d], c, FIXED_DT, 1, .3, 0, d);
      if (t > .6) least = Math.min(least, s.lateralAcceleration / 9.81);
    }
    expect(least).toBeGreaterThan(.8);
  });

  it.each(["GS", "SG", "DH"] as const)("keeps the skis on the snow and answers a held key (%s)", async d => {
    const { hops, unanswered, flutter } = await turns(d);
    console.log(`${d}: ${hops.toFixed(2)} hops per run, ${(unanswered * 1000).toFixed(0)} ms without an answer, flutter ${(flutter * 100).toFixed(2)} %`);
    expect(hops).toBeLessThan(1);
    expect(unanswered).toBeLessThan(.08);
    expect(flutter).toBeLessThan(.005);
  }, 240000);
});

describe("keys at speed", () => {
  const press = (d: "SL" | "GS" | "SG" | "DH", seconds: number) => {
    const shaper = new SteerShaper();
    let steer = 0;
    for (let t = 0; t < seconds; t += FIXED_DT) steer = shaper.apply({ steer: 1, tuck: false, brake: false, jump: false }, false, 25, FIXED_DT, d).steer;
    return steer;
  };
  it("lets a short press correct and a held key turn fully in super-G and downhill", () => {
    for (const d of ["SG", "DH"] as const) {
      expect(press(d, .15)).toBeLessThan(.65);
      expect(press(d, SPEED_BUILD_SECONDS + .05)).toBeCloseTo(1, 5);
    }
  });
  it("keeps the immediate key of the slalom and the giant slalom", () => {
    for (const d of ["SL", "GS"] as const) expect(press(d, BUILD_SECONDS + .02)).toBeCloseTo(1, 5);
  });
});

describe("times run on the earlier gates", () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.resetModules(); });
  it.each([["GS", "gs-measured:v2:finish-v4"], ["SG", "cortina-2026:veneto-lidar-v5"]] as const)("keeps the career totals but not the times (%s)", async (d, key) => {
    const run = { time: 90, valid: true, missed: 0, splits: [], course: d, equipment: d, date: "2026-12-23T10:00:00Z" };
    const map = new Map([[`alpine-ski-pro:${key}`, JSON.stringify({ version: 1, name: "Léa", xp: 340, completed: 7, records: { [d]: [run] }, ghosts: {} })]]);
    vi.stubGlobal("localStorage", { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => map.set(k, v) });
    const storage = await import("../src/game/storage");
    if (d === "SG") storage.useVenetoProgressNamespace("v6"); else storage.useMeasuredProgressNamespace(d);
    storage.useFinishTimingNamespace();
    const { data } = new storage.Progress();
    expect([data.name, data.xp, data.completed]).toEqual(["Léa", 340, 7]);
    expect(data.records[d] ?? []).toEqual([]);
  });
});
