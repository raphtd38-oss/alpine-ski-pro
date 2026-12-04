import { expect, it } from "vitest";
import { COURSES, EQUIPMENT } from "../src/game/course";
import { initialState, FIXED_DT, stepPhysics } from "../src/game/physics";
import { Race } from "../src/game/race";
import { PoleSimulation } from "../src/game/poles";
import { raceLineControls } from "../src/game/race-line-driver";
import { sampleSnowSurface } from "../src/game/surface";
import { startGateImpulseFraction, startPushAcceleration } from "../src/game/start-gate";

it("runs the 42 gates of Cortina with normal controls, poles, wand and finish beam", () => {
  const course = COURSES.SG, dt = FIXED_DT;
  const race = new Race(course, "SG");
  const poles = new PoleSimulation(course);
  const state = initialState();
  race.start();
  while (race.phase === "countdown") race.tickCountdown(dt);
  for (let i = 0; i < 36000 && race.phase === "racing"; i++) {
    const prev = { ...state };
    const control = raceLineControls(state, course, race.nextGate);
    const snow = sampleSnowSurface(state.x, state.z, course, "clear");
    stepPhysics(state, control, EQUIPMENT.SG, course, dt, snow.grip, snow.ice, snow.depth);
    state.vz += startPushAcceleration("SG", race.launchTime) * dt;
    race.launchTime += dt;
    const crossing = startGateImpulseFraction("SG", prev.z, state.z, prev.x, state.x);
    if (crossing !== null) race.openStartGate(crossing, dt);
    poles.update(prev, state, dt);
    if (poles.lastBannerCrash) race.registerBannerCrash(poles.lastBannerGate);
    race.update(prev, state, dt, control.tuck);
  }
  expect(race.result?.valid, JSON.stringify({ result: race.result, gates: race.gateStatus,
    finish: race.finishBeamTriggeredBy, z: state.z })).toBe(true);
  expect(race.gateStatus.filter(g => g === "passed")).toHaveLength(42);
  expect(race.finishBeamTime).not.toBeNull();
  expect(race.startGateImpulseTime).not.toBeNull();
  expect(race.frames.length).toBeGreaterThan(1000);
});
