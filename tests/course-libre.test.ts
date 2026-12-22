import { expect, it } from "vitest";
import { readFileSync } from "fs";
import { COURSES, EQUIPMENT, configureMeasuredCourse } from "../src/game/course";
import { initialState, FIXED_DT, stepPhysics } from "../src/game/physics";
import { Race } from "../src/game/race";
import { PoleSimulation } from "../src/game/poles";
import { raceLineControls } from "../src/game/race-line-driver";
import { sampleSnowSurface } from "../src/game/surface";
import { startGateImpulseFraction, startPose } from "../src/game/start-gate";

(globalThis as { fetch: unknown }).fetch = async (u: URL) => {
  const b = readFileSync(u);
  return { ok: true, arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), json: async () => JSON.parse(b.toString()) };
};

// Real winners' runs: slalom of Schladming 2026 about 57 s a run, giant slalom
// of Adelboden about 75.6 s (docs/CHANGEMENT_DE_CARRE.md). The slalom had only
// been driven under a speed cap of 7 and 8 m/s; without it the reference racer
// missed three gates.
it.each([["SL", 50, 64], ["GS", 68, 84]] as const)("passes every gate of the %s at racing pace, without a speed cap", async (d, fastest, slowest) => {
  await configureMeasuredCourse(new URL("../public/terrain/", import.meta.url), d);
  const course = COURSES[d], race = new Race(course, d), poles = new PoleSimulation(course), s = Object.assign(initialState(), startPose(d));
  race.start(true); while (race.phase === "countdown") race.tickCountdown(FIXED_DT);
  for (let tick = 0; tick < 120 * 150 && race.phase === "racing"; tick++) {
    const prev = { ...s }, c = raceLineControls(s, course, race.nextGate), snow = sampleSnowSurface(s.x, s.z, course, "clear");
    stepPhysics(s, { ...c, push: c.push || race.launchTime < 2.6 }, EQUIPMENT[d], course, FIXED_DT, snow.grip, snow.ice, snow.depth, d);
    race.launchTime += FIXED_DT;
    const f = startGateImpulseFraction(d, prev.z, s.z, prev.x, s.x);
    if (f !== null) race.openStartGate(f, FIXED_DT);
    poles.update(prev, s, FIXED_DT);
    if (poles.lastBannerCrash) race.registerBannerCrash(poles.lastBannerGate);
    race.update(prev, s, FIXED_DT, c.tuck);
  }
  console.log(`Free ${d}: ${race.gateStatus.filter(g => g === "passed").length}/${course.gates.length} in ${race.time.toFixed(2)} s`);
  expect(race.result?.valid).toBe(true);
  expect(race.gateStatus.every(g => g === "passed")).toBe(true);
  expect(race.time).toBeGreaterThan(fastest);
  expect(race.time).toBeLessThan(slowest);
}, 60000);
