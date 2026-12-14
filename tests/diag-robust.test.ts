// Diagnostic bench (docs/JALON3_PHYSIQUE.md, « Virage pivoté »). Runs only with DIAG=1.
// The measured-course descents of tests/measured-courses.test.ts, repeated
// from slightly shifted starts, so a setting is judged on its success rate
// rather than on one chaotic run.
import { writeFileSync, readFileSync } from "fs";
import { it } from "vitest";
import { tmpdir } from "os";
import { join } from "path";
import { COURSES, EQUIPMENT, configureMeasuredCourse } from "../src/game/course";
import { initialState, FIXED_DT, stepPhysics } from "../src/game/physics";
import { Race } from "../src/game/race";
import { PoleSimulation } from "../src/game/poles";
import { raceLineControls } from "../src/game/race-line-driver";
import { sampleSnowSurface } from "../src/game/surface";
import { startPose, startGateImpulseFraction } from "../src/game/start-gate";
import type { Discipline } from "../src/game/types";
globalThis.fetch = (async (url: URL) => {
  const bytes = readFileSync("public/terrain/" + String(url).split("/").pop());
  return { ok: true, json: async () => JSON.parse(bytes.toString()),
    arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) };
}) as unknown as typeof fetch;

function descent(d: Discipline, cap: number | undefined, dx: number) {
  const course = COURSES[d], race = new Race(course, d), poles = new PoleSimulation(course);
  const s: any = Object.assign(initialState(), startPose(d)); s.x += dx;
  race.start(true); while (race.phase === "countdown") race.tickCountdown(FIXED_DT);
  for (let tick = 0; tick < 40000 && race.phase === "racing"; tick++) {
    const prev = { ...s }, control = raceLineControls(s, course, race.nextGate);
    if (cap !== undefined && Math.hypot(s.vx, s.vz) > cap) { control.tuck = false; control.brake = true; }
    const snow = sampleSnowSurface(s.x, s.z, course, "clear");
    stepPhysics(s, { ...control, push: control.push || race.launchTime < 2.6 }, EQUIPMENT[d], course, FIXED_DT, snow.grip, snow.ice, snow.depth, d);
    race.launchTime += FIXED_DT;
    const f = startGateImpulseFraction(d, prev.z, s.z, prev.x, s.x);
    if (f !== null) race.openStartGate(f, FIXED_DT);
    poles.update(prev, s, FIXED_DT);
    if (poles.lastBannerCrash) race.registerBannerCrash(poles.lastBannerGate);
    race.update(prev, s, FIXED_DT, control.tuck);
  }
  const missed = race.gateStatus.map((g, i) => g === "passed" ? -1 : i).filter(i => i >= 0);
  return { ok: race.result?.valid === true, time: +(race.result?.time ?? 0).toFixed(1), passed: course.gates.length - missed.length, missed: missed.slice(0, 4) };
}

it.runIf(process.env.DIAG === "1")("robustness", async () => {
  const runs: [Discipline, number | undefined][] = (process.env.RUNS ?? "SL:7,SL:8,GS:,GS:18,DH:20,DH:22").split(",")
    .map(x => x.split(":")).map(([d, c]) => [d as Discipline, c ? +c : undefined]);
  const offsets = (process.env.DX ?? "0,-.15,.15,-.3,.3,.08").split(",").map(Number);
  const out: string[] = [];
  for (const [d, cap] of runs) {
    await configureMeasuredCourse(new URL("http://localhost/terrain/"), d);
    const r = offsets.map(dx => descent(d, cap, dx));
    out.push(`${d}${cap ?? ""}\t${r.filter(x => x.ok).length}/${r.length}\t` + r.map(x => x.ok ? `ok ${x.time}` : `${x.passed}[${x.missed.join(" ")}]`).join(" | "));
  }
  writeFileSync(process.env.OUT ?? join(tmpdir(), "robust.txt"), out.join("\n") + "\n");
}, 1800000);
