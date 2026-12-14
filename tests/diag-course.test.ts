// Diagnostic bench of the pivoted turn (docs/JALON3_PHYSIQUE.md, « Virage pivoté »). Runs only with DIAG=1.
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
globalThis.fetch = (async (url: URL) => {
  const bytes = readFileSync("public/terrain/" + String(url).split("/").pop());
  return { ok: true, json: async () => JSON.parse(bytes.toString()),
    arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) };
}) as unknown as typeof fetch;
const DEG = 180 / Math.PI, wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
it.runIf(process.env.DIAG === "1")("course trace", async () => {
  const d = (process.env.D ?? "SL") as any, cap = process.env.CAP ? +process.env.CAP : undefined;
  await configureMeasuredCourse(new URL("http://localhost/terrain/"), d);
  const course = (COURSES as any)[d], race = new Race(course, d), poles = new PoleSimulation(course);
  const s: any = Object.assign(initialState(), startPose(d));
  race.start(true); while (race.phase === "countdown") race.tickCountdown(FIXED_DT);
  const out: string[] = [];
  for (let tick = 0; tick < 40000 && race.phase === "racing"; tick++) {
    const prev = { ...s }, control = raceLineControls(s, course, race.nextGate);
    const v = Math.hypot(s.vx, s.vz);
    if (cap !== undefined && v > cap) { control.tuck = false; control.brake = true; }
    const snow = sampleSnowSurface(s.x, s.z, course, "clear");
    stepPhysics(s, { ...control, push: control.push || race.launchTime < 2.6 }, (EQUIPMENT as any)[d], course, FIXED_DT, snow.grip, snow.ice, snow.depth, d);
    race.launchTime += FIXED_DT;
    const f = startGateImpulseFraction(d, prev.z, s.z, prev.x, s.x);
    if (f !== null) race.openStartGate(f, FIXED_DT);
    poles.update(prev, s, FIXED_DT);
    if (poles.lastBannerCrash) race.registerBannerCrash(poles.lastBannerGate);
    const before = race.gateStatus.slice();
    race.update(prev, s, FIXED_DT, control.tuck);
    const m = s.mechanics;
    const ev = race.gateStatus.map((g, i) => g !== before[i] ? `G${i}:${g}` : "").join("");
    if (tick % 12 === 0 || ev) out.push([(tick * FIXED_DT).toFixed(2), s.x.toFixed(1), s.z.toFixed(1), v.toFixed(1), control.steer.toFixed(2), control.brake ? "B" : control.tuck ? "T" : "-",
      (m?.pivot ?? 0).toFixed(2), (wrap(s.heading - Math.atan2(s.vx, s.vz)) * DEG).toFixed(0), (s.lateralAcceleration / 9.81).toFixed(2), race.nextGate, s.fallen > 0 ? "FALL:" + (s.crashCause ?? "") + ":" + s.balance.toFixed(2) + ":" + s.skid.toFixed(2) + ":" + s.pressure.toFixed(1) : "b" + s.balance.toFixed(2) + "k" + s.skid.toFixed(2) + "p" + s.pressure.toFixed(1), ev, (m?.axial.torque ?? 0).toFixed(0), ((m?.skis[0].yawRate ?? 0) * DEG).toFixed(0), (m?.skidMemory ?? 0).toFixed(2), ((m?.skis[0].load ?? 0) + (m?.skis[1].load ?? 0)).toFixed(0)].join("\t"));
  }
  out.push(JSON.stringify({ valid: race.result?.valid, passed: race.gateStatus.filter(g => g === "passed").length, status: race.gateStatus.join(",") }));
  writeFileSync(process.env.OUT ?? join(tmpdir(), "course.txt"), "t\tx\tz\tv\tsteer\tbtn\tpiv\tslip\tg\tnext\n" + out.join("\n"));
}, 300000);
