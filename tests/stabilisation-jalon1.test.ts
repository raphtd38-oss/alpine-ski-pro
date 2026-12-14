// Milestone 1 (stabilisation) physical bench. See docs/STABILISATION_JALON1.md.
// Only public state fields are read, so the same file also runs on older
// engines; set OUT=path.json to save the measured values.
import { expect, it, vi } from "vitest";
import { writeFileSync } from "fs";
import { COURSES, EQUIPMENT } from "../src/game/course";
import { initialState, FIXED_DT, stepPhysics } from "../src/game/physics";
import { Race } from "../src/game/race";
import { PoleSimulation } from "../src/game/poles";
import { raceLineControls } from "../src/game/race-line-driver";
import { sampleSnowSurface } from "../src/game/surface";
import { START_STANCE_Z, startGateImpulseFraction } from "../src/game/start-gate";
// SL and GS skis moved from the removed beta modules into EQUIPMENT, same values.
const SL_EQUIPMENT = EQUIPMENT.SL, SPEED_EQUIPMENT = { GS: EQUIPMENT.GS };

const flat = vi.hoisted(() => ({ on: false }));
vi.mock("../src/game/course", async (orig) => {
  const real: any = await orig();
  return { ...real,
    terrainHeight: (...a: any[]) => flat.on ? 0 : real.terrainHeight(...a),
    gradient: (...a: any[]) => flat.on ? [0, 0] : real.gradient(...a) };
});

function steady(discipline: "SL" | "GS" | "SG", equipment: any, v0: number, grip: number, ice: number) {
  flat.on = true;
  const course: any = { id: discipline, length: 1e5, width: 1e4, gates: [] };
  const s = initialState(); s.z = 10; s.vz = v0;
  const lat: number[] = []; let inner = 0, outer = 0, n = 0;
  for (let i = 0; i < 120 + 360; i++) {
    stepPhysics(s, { steer: i < 120 ? 0 : 1, tuck: false, brake: false, jump: false }, equipment, course, FIXED_DT, grip, ice, 0, discipline);
    const k = v0 / Math.hypot(s.vx, s.vz); s.vx *= k; s.vz *= k;
    if (i >= 360) {
      lat.push(s.lateralAcceleration);
      // Force perpendicular to the velocity, positive toward the turn centre.
      const ux = s.vx / v0, uz = s.vz / v0, side = Math.sign(s.lateralAcceleration) || 1;
      const m: any = s.mechanics;
      const f = m.skis.map((ski: any) => ski.contacts.reduce((a: number, c: any) => a + (c.fx * uz - c.fz * ux) * side, 0));
      const load = m.skis.map((ski: any) => ski.load);
      const o = load[0] > load[1] ? 0 : 1;
      outer += f[o]; inner += f[1 - o]; n++;
    }
  }
  flat.on = false;
  const mean = lat.reduce((a, b) => a + b, 0) / lat.length;
  const tickJump = lat.slice(1).reduce((a, b, i) => a + Math.abs(b - lat[i]), 0) / (lat.length - 1);
  return { v: v0, latAccMs2: +Math.abs(mean).toFixed(2), latAccG: +(Math.abs(mean) / 9.81).toFixed(2),
    radiusM: +(v0 * v0 / Math.abs(mean)).toFixed(1), meanTickChangeMs2: +tickJump.toFixed(2),
    outerSkiLateralN: Math.round(outer / n), innerSkiLateralN: Math.round(inner / n) };
}

function start(z: number) {
  const c = COURSES.SG, s = { ...initialState(), z }, race = new Race(c, "SG");
  race.start(true); while (race.phase === "countdown") race.tickCountdown(FIXED_DT);
  for (let i = 0; i < 400 && race.startGateImpulseTime === null; i++) {
    const prev = { ...s };
    const snow = sampleSnowSurface(s.x, s.z, c, "clear");
    stepPhysics(s, { steer: 0, tuck: false, brake: false, jump: false, push: race.launchTime < 2.6 } as any, EQUIPMENT.SG, c, FIXED_DT, snow.grip, snow.ice, snow.depth);
    race.launchTime += FIXED_DT;
    const f = startGateImpulseFraction("SG", prev.z, s.z, prev.x, s.x);
    if (f !== null) race.openStartGate(f, FIXED_DT);
  }
  return { startZ: z, goToWandS: race.startGateImpulseTime === null ? null : +race.startGateImpulseTime.toFixed(3) };
}

function superG() {
  const course = COURSES.SG, race = new Race(course, "SG"), poles = new PoleSimulation(course), s = initialState();
  race.start(); while (race.phase === "countdown") race.tickCountdown(FIXED_DT);
  let vmax = 0, gmax = 0;
  for (let tick = 0; tick < 36000 && race.phase === "racing"; tick++) {
    const prev = { ...s };
    const control = raceLineControls(s, course, race.nextGate);
    const snow = sampleSnowSurface(s.x, s.z, course, "clear");
    stepPhysics(s, { ...control, push: control.push || race.launchTime < 2.6 }, EQUIPMENT.SG, course, FIXED_DT, snow.grip, snow.ice, snow.depth);
    race.launchTime += FIXED_DT;
    const crossing = startGateImpulseFraction("SG", prev.z, s.z, prev.x, s.x);
    if (crossing !== null) race.openStartGate(crossing, FIXED_DT);
    poles.update(prev, s, FIXED_DT);
    if (poles.lastBannerCrash) race.registerBannerCrash(poles.lastBannerGate);
    race.update(prev, s, FIXED_DT, control.tuck);
    vmax = Math.max(vmax, Math.hypot(s.vx, s.vz));
    if (s.height <= 0) gmax = Math.max(gmax, Math.abs(s.lateralAcceleration) / 9.81);
  }
  return { timeS: race.result ? +race.result.time.toFixed(2) : null, valid: race.result?.valid ?? false,
    passed: race.gateStatus.filter(g => g === "passed").length, maxSpeedKmh: +(vmax * 3.6).toFixed(1),
    maxLateralG: +gmax.toFixed(2) };
}

it("turns, starts and races within the milestone 1 physical bounds", () => {
  const out = {
    steadySLice9: steady("SL", SL_EQUIPMENT, 9, .92, .72),
    steadySLice13: steady("SL", SL_EQUIPMENT, 13, .92, .72),
    steadyGS20: steady("GS", SPEED_EQUIPMENT.GS, 20, .95, .75),
    steadySG25: steady("SG", EQUIPMENT.SG, 25, 1, .3),
    startFromZ3: start(3),
    startAtWand: start(START_STANCE_Z),
    superGRaceLine: superG(),
  };
  if (process.env.OUT) writeFileSync(process.env.OUT, JSON.stringify(out, null, 1));
  // A 12.5 m slalom ski on injected snow carves a slalom radius at 9 m/s
  // (the former symmetric contact gave 0.38 g, R = 21.9 m).
  expect(out.steadySLice9.latAccG).toBeGreaterThan(.75);
  expect(out.steadySLice9.radiusM).toBeLessThan(11);
  // The inner ski no longer brakes the turn with half the outer ski's force.
  expect(out.steadySLice9.innerSkiLateralN / out.steadySLice9.outerSkiLateralN).toBeGreaterThan(-.35);
  expect(out.steadyGS20.latAccG).toBeGreaterThan(1.5);
  expect(out.steadySG25.latAccG).toBeGreaterThan(1.6);
  // At the wand, the first pole push opens the gate within the 110 ticks
  // the World Cup TV start leaves after GO.
  expect(out.startAtWand.goToWandS).not.toBeNull();
  expect(out.startAtWand.goToWandS!).toBeLessThan(110 / 120);
  // No solver-rate lateral spikes on the full Cortina race line.
  expect(out.superGRaceLine.valid).toBe(true);
  expect(out.superGRaceLine.passed).toBe(42);
  expect(out.superGRaceLine.maxLateralG).toBeLessThan(2);
}, 300000);
