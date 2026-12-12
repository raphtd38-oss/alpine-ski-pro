import { expect, it } from "vitest";
import { COURSES, EQUIPMENT, courseCenterX } from "../src/game/course";
import { initialState, FIXED_DT, stepPhysics } from "../src/game/physics";
import { Race } from "../src/game/race";
import { PoleSimulation } from "../src/game/poles";
import { raceLineControls } from "../src/game/race-line-driver";
import { sampleSnowSurface } from "../src/game/surface";
import { startGateImpulseFraction } from "../src/game/start-gate";
import type { Controls, SkierState, Weather } from "../src/game/types";

const course = COURSES.SG;
const neutral: Controls = { steer: 0, tuck: false, brake: false, jump: false };
type Drive = (state: SkierState, gate: number, tick: number) => Controls;

function skiCourse(drive: Drive, weather: Weather = "clear") {
  const race = new Race(course, "SG");
  const poles = new PoleSimulation(course);
  const state = initialState();
  race.start();
  while (race.phase === "countdown") race.tickCountdown(FIXED_DT);
  for (let tick = 0; tick < 36000 && race.phase === "racing"; tick++) {
    const prev = { ...state };
    const control = drive(state, race.nextGate, tick);
    const snow = sampleSnowSurface(state.x, state.z, course, weather);
    stepPhysics(state, {...control,push:control.push||race.launchTime<2.6}, EQUIPMENT.SG, course, FIXED_DT, snow.grip, snow.ice, snow.depth);
    race.launchTime += FIXED_DT;
    const crossing = startGateImpulseFraction("SG", prev.z, state.z, prev.x, state.x);
    if (crossing !== null) race.openStartGate(crossing, FIXED_DT);
    poles.update(prev, state, FIXED_DT);
    if (poles.lastBannerCrash) race.registerBannerCrash(poles.lastBannerGate);
    race.update(prev, state, FIXED_DT, control.tuck);
  }
  return race;
}

it("runs the 42 gates of Cortina with normal controls, poles, wand and finish beam", () => {
  const race = skiCourse((s, gate) => raceLineControls(s, course, gate));
  expect(race.result?.valid).toBe(true);
  expect(race.gateStatus.filter(g => g === "passed")).toHaveLength(42);
  expect(race.finishBeamTime).not.toBeNull();
  expect(race.startGateImpulseTime).not.toBeNull();
  expect(race.frames.length).toBeGreaterThan(1000);
});

// Sight a point between the approaching flags. Only left, right, neutral,
// tuck and brake are available. An input stays held until the next decision
// reaches the skier. This is a repeatable accessibility test, not a human trial.
function buttonControls(interval: number, reaction: number, capKmh: number): Drive {
  let input=neutral,pending=neutral,remaining=0;
  return (s,nextGate,tick)=>{
    if(tick%interval===0){
      const demand=raceLineControls(s,course,nextGate);
      const change=demand.steer-.37*s.yawRate;
      remaining+=Math.max(-1,Math.min(1,change));
      const steer=Math.abs(remaining)>.49?Math.sign(remaining):0;
      remaining-=steer;
      const kmh=Math.hypot(s.vx,s.vz)*3.6;
      pending={steer,brake:kmh>capKmh,tuck:kmh<capKmh-8&&steer===0,jump:false};
    }
    if (tick % interval === reaction) input = pending;
    return input;
  };
}

it.each([
  [24, 12, 76], [30, 15, 80], [36, 18, 85], [42, 20, 78], [30, 16, 92],
])("finishes with discrete steering every %i ticks, delayed %i ticks, target %i km/h", (interval, delay, cap) => {
  const race = skiCourse(buttonControls(interval, delay, cap));
  expect(race.gateStatus).toEqual(Array(42).fill("passed"));
  expect(race.result?.valid).toBe(true);
});

it("keeps the gates reachable on snowy terrain with delayed buttons", () => {
  const race = skiCourse(buttonControls(30, 15, 80), "snow");
  expect(race.gateStatus).toEqual(Array(42).fill("passed"));
  expect(race.result?.valid).toBe(true);
});

it("allows the first gate, then demands steering on the opening Schuss", () => {
  const race = skiCourse(() => neutral);
  expect(race.gateStatus[0]).toBe("passed");
  expect(race.gateStatus.slice(1, 5)).toContain("missed");
  expect(race.missed).toBeGreaterThan(0);
  expect(race.result?.valid).not.toBe(true);
});
