// Robustness bench of the button-steering runs of tests/athlete-course.test.ts:
// the same six runs from slightly shifted starts. Runs only with DIAG=1.
import { it } from "vitest";
import { writeFileSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { COURSES, EQUIPMENT } from "../src/game/course";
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

function skiCourse(drive: Drive, weather: Weather, dx: number) {
  const race = new Race(course, "SG"), poles = new PoleSimulation(course);
  const state = initialState(); state.x += dx;
  race.start();
  while (race.phase === "countdown") race.tickCountdown(FIXED_DT);
  for (let tick = 0; tick < 36000 && race.phase === "racing"; tick++) {
    const prev = { ...state }, control = drive(state, race.nextGate, tick);
    const snow = sampleSnowSurface(state.x, state.z, course, weather);
    stepPhysics(state, { ...control, push: control.push || race.launchTime < 2.6 }, EQUIPMENT.SG, course, FIXED_DT, snow.grip, snow.ice, snow.depth);
    race.launchTime += FIXED_DT;
    const crossing = startGateImpulseFraction("SG", prev.z, state.z, prev.x, state.x);
    if (crossing !== null) race.openStartGate(crossing, FIXED_DT);
    poles.update(prev, state, FIXED_DT);
    if (poles.lastBannerCrash) race.registerBannerCrash(poles.lastBannerGate);
    race.update(prev, state, FIXED_DT, control.tuck);
  }
  return race;
}
function buttonControls(interval: number, reaction: number, capKmh: number): Drive {
  let input = neutral, pending = neutral, remaining = 0;
  return (s, nextGate, tick) => {
    if (tick % interval === 0) {
      const demand = raceLineControls(s, course, nextGate);
      const change = demand.steer - .37 * s.yawRate;
      remaining += Math.max(-1, Math.min(1, change));
      const steer = Math.abs(remaining) > .49 ? Math.sign(remaining) : 0;
      remaining -= steer;
      const kmh = Math.hypot(s.vx, s.vz) * 3.6;
      pending = { steer, brake: kmh > capKmh, tuck: kmh < capKmh - 8 && steer === 0, jump: false };
    }
    if (tick % interval === reaction) input = pending;
    return input;
  };
}

it.runIf(process.env.DIAG === "1")("button runs from shifted starts", () => {
  const configs: [number, number, number, Weather][] = [[24, 12, 76, "clear"], [30, 15, 80, "clear"], [36, 18, 85, "clear"],
    [42, 20, 78, "clear"], [30, 16, 92, "clear"], [30, 15, 80, "snow"]];
  const shifts = (process.env.DX ?? "0,-.1,.1,-.2,.2,-.3,.3").split(",").map(Number);
  const rows: string[] = [];
  let ok = 0, all = 0;
  for (const [i, d, c, w] of configs) {
    const cells = shifts.map(dx => {
      const r = skiCourse(buttonControls(i, d, c), w, dx);
      const passed = r.gateStatus.filter(g => g === "passed").length, valid = r.result?.valid === true && passed === 42;
      all++; if (valid) ok++;
      const why = r.result ? (r.startGateImpulseTime === null ? "nostart" : r.result.valid ? "" : ((r.result as any).retirement ?? ((r as any).crossedFinishInside ? "beam" : "outside"))) : "nofinish:" + r.phase;
      return valid ? "ok" : `${passed}[${r.gateStatus.map((g, k) => g === "passed" ? "" : k).filter(String).slice(0, 3).join(" ")}]${why}`;
    });
    rows.push(`${i}/${d}/${c}${w === "snow" ? "/snow" : ""}\t${cells.filter(x => x === "ok").length}/${cells.length}\t${cells.join(" | ")}`);
  }
  rows.push(`total\t${ok}/${all}`);
  writeFileSync(process.env.OUT ?? join(tmpdir(), "buttons.txt"), rows.join("\n"));
}, 900000);
