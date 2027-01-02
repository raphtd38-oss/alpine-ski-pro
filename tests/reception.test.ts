// Hard landings and the winter snow of the piste (docs/RECEPTIONS.md).
import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { configureMeasuredCourse, COURSES, EQUIPMENT, gradient, measuredTerrain, terrainHeight } from "../src/game/course";
import { FIXED_DT, initialState, stepPhysics } from "../src/game/physics";
import { UNDERPASSES } from "../src/game/veneto-terrain";
import { SimulatedRun } from "./simulated-player";

(globalThis as { fetch: unknown }).fetch = async (u: URL) => {
  const b = readFileSync(u);
  return { ok: true, arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), json: async () => JSON.parse(b.toString()) };
};
const base = new URL("../public/terrain/", import.meta.url);

describe("crushed snow", () => {
  // Before, an even slope hit at 9 m/s sent the skier back up at 3.3 to
  // 3.6 m/s, and into the air again for up to 0.35 s.
  it.each(["SL", "GS", "DH"] as const)("does not throw the skier back after a hard landing (%s)", d => {
    const c = COURSES[d], s = { ...initialState(), z: 300, vz: 23, height: .5 };
    const [gx, gz] = gradient(s.x, s.z, c);
    s.verticalSpeed = gx * s.vx + gz * s.vz - Math.sqrt(9 ** 2 - 2 * 9.81 * .5);
    let landed = false, back = 0, air = 0, longest = 0, pressed = 0;
    for (let i = 0; i < 360; i++) {
      stepPhysics(s, { steer: 0, tuck: false, brake: false, jump: false }, EQUIPMENT[d], c, FIXED_DT, 1, 0, 0, d);
      landed ||= s.height === 0;
      if (!landed) continue;
      const [ax, az] = gradient(s.x, s.z, c), m = s.mechanics!;
      back = Math.max(back, m.vy - (ax * s.vx + az * s.vz));
      air = s.height > .02 ? air + 1 : 0; longest = Math.max(longest, air);
      for (const k of m.skis) for (const q of k.contacts) pressed = Math.max(pressed, q.penetration);
    }
    console.log(`${d} landing at 9 m/s: back up at ${back.toFixed(1)} m/s, ${(longest * FIXED_DT).toFixed(2)} s in the air again, snow pressed ${(pressed * 1000).toFixed(0)} mm`);
    expect(s.crashCause ?? null).toBeNull();
    expect(pressed).toBeGreaterThan(.045); // hard enough to crush the snow
    expect(back).toBeLessThan(2.6);
    expect(longest * FIXED_DT).toBeLessThan(.15);
  });
});

describe("the path under the Lauberhorn piste", () => {
  it("leaves an even slope for the race, where the summer survey has a bank and a bench", async () => {
    const c = await configureMeasuredCourse(base, "DH"), t = measuredTerrain(c)!, [under] = UNDERPASSES.wengen!;
    // Over 10 m, the two cells of the survey a pair of skis rests on.
    for (const lane of [-15, 0, 15]) {
      const slopes = Array.from({ length: 13 }, (_, i) => under - 35 + 5 * i).map(z =>
        (terrainHeight(t.center(z) + lane, z + 10, c) - terrainHeight(t.center(z) + lane, z, c)) / 10);
      console.log(`lane ${lane}: ${slopes.map(s => (s * 100).toFixed(0)).join(" ")} %`);
      for (let i = 2; i < slopes.length; i++) expect(Math.abs(slopes[i] - slopes[i - 2]), `lane ${lane}, z ${under - 35 + 5 * i}`).toBeLessThan(.15);
    }
  });
});

describe("landings on the measured courses", () => {
  it.each(["GS", "SG", "DH"] as const)("leaves the skis along the travel in %s, without braking", async d => {
    await configureMeasuredCourse(base, d);
    let worst = 0, flights = 0, longest = 0;
    for (let i = 0; i < 8; i++) {
      const run = new SimulatedRun(d, { device: "keys", reaction: .2, error: .05, seed: 1 + i, noBrake: true });
      let air = 0;
      while (run.running) {
        // In the downhill he springs off a crest taken at 140 km/h.
        run.jump = d === "DH" && run.state.z > 740 && run.state.z < 760;
        run.step();
        const s = run.state;
        if (s.height > .01) { air++; continue; }
        if (air * FIXED_DT > .08) {
          const travel = Math.atan2(s.vx, s.vz), off = Math.abs(Math.atan2(Math.sin(s.heading - travel), Math.cos(s.heading - travel)));
          worst = Math.max(worst, off * 180 / Math.PI); flights++; longest = Math.max(longest, air * FIXED_DT);
        }
        air = 0;
      }
    }
    console.log(`${d}: ${flights} flights, ${longest.toFixed(2)} s at most, skis within ${worst.toFixed(1)} deg of the travel on landing`);
    // Most flights of the giant slalom and the Super-G came from the legs,
    // which threw the skier off the snow in mid-turn (docs/APPUI_CONTINU.md).
    if (d === "DH") expect(flights).toBeGreaterThan(0);
    // Before: up to 93 deg across in the downhill, hence the falls.
    expect(worst).toBeLessThan(8);
  }, 120000);
});
