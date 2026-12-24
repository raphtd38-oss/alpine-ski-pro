import { readFileSync } from "node:fs";
import { COURSES, EQUIPMENT, configureMeasuredCourse } from "../src/game/course";
import { PoleSimulation } from "../src/game/poles";
import { FIXED_DT, initialState, stepPhysics } from "../src/game/physics";
import { Race } from "../src/game/race";
import { raceLineControls } from "../src/game/race-line-driver";
import { skiTelemetry } from "../src/game/ski-telemetry";
import { startGateImpulseFraction, startPose } from "../src/game/start-gate";
import { sampleSnowSurface } from "../src/game/surface";
import type { Controls, Course, Discipline, Frame, SkierState } from "../src/game/types";

/** Loads the measured course of a discipline from the files of the game. */
export async function loadCourse(id: Discipline) {
  const before = globalThis.fetch;
  globalThis.fetch = (async (url: URL) => {
    const bytes = readFileSync("public/terrain/" + String(url).split("/").pop());
    return { ok: true, json: async () => JSON.parse(bytes.toString()), arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) };
  }) as unknown as typeof fetch;
  try { await configureMeasuredCourse(new URL("http://localhost/terrain/"), id); } finally { globalThis.fetch = before; }
  return COURSES[id];
}
/** What the renderer draws of a state: main.ts records the same fields. */
export const frameOf = (s: SkierState, t: number): Frame => ({ ...skiTelemetry(s), t, x: s.x, z: s.z, vx: s.vx, vz: s.vz, heading: s.heading, edge: s.edge, height: s.height, tuck: 0, fallen: s.fallen,
  crashCause: s.crashCause, crashTravelHeading: s.crashTravelHeading, gateCrashElapsed: s.gateCrashElapsed, gateCrashSide: s.gateCrashSide, gateCrashSeverity: s.gateCrashSeverity,
  poleImpact: s.poleImpact, poleImpactSide: s.poleImpactSide });

/** Numbers from 0 to 1 that are the same at every run. */
export function dice(seed: number) {
  let r = seed * 7919 + 17;
  return () => { r = (r * 1103515245 + 12345) % 2147483648; return r / 2147483648; };
}
/** A player: what is pressed at a tick, given what the driver would do. */
export type Player = (line: Controls, tick: number) => Controls;
interface RunOptions {
  /** Ticks between two pictures, or what gives them one after the other. */
  stride?: number | (() => number);
  /** Seconds of race drawn at the most. */
  until?: number;
  player?: Player;
}
/** Runs a course from the wait in the gate to the finish, with the driver of
 * the racing line or another player, and hands the pictures to `draw`. A fall
 * ends it. */
export function drawnRun(id: Discipline, draw: (f: Frame, course: Course, dt: number, state: SkierState) => void, { stride = 2, until = Infinity, player }: RunOptions = {}) {
  const course = COURSES[id], race = new Race(course, id), poles = new PoleSimulation(course), state = Object.assign(initialState(), startPose(id));
  const pace = typeof stride === "function" ? stride : () => stride;
  race.start();
  while (race.phase === "countdown") race.tickCountdown(FIXED_DT);
  for (let tick = 0, last = -pace(), next = 0; tick < 36000 && race.phase === "racing" && race.time < until && !state.crashCause; tick++) {
    const previous = { ...state }, line = raceLineControls(state, course, race.nextGate), control = player?.(line, tick) ?? line, snow = sampleSnowSurface(state.x, state.z, course, "clear");
    stepPhysics(state, { ...control, push: control.push || race.launchTime < 2.6 }, EQUIPMENT[id], course, FIXED_DT, snow.grip, snow.ice, snow.depth);
    race.launchTime += FIXED_DT;
    const crossing = startGateImpulseFraction(id, previous.z, state.z, previous.x, state.x);
    if (crossing !== null) race.openStartGate(crossing, FIXED_DT);
    poles.update(previous, state, FIXED_DT);
    if (poles.lastBannerCrash) race.registerBannerCrash(poles.lastBannerGate);
    race.update(previous, state, FIXED_DT, control.tuck);
    if (tick < next) continue;
    draw(frameOf(state, race.time), course, (tick - last) * FIXED_DT, state);
    last = tick; next = tick + pace();
  }
  return race;
}
