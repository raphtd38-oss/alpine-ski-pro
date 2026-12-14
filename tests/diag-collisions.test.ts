// Diagnostic bench for milestone 5 (docs/JALON5_COLLISIONS.md). DIAG=1 only.
// 1. Along the driven Cortina Super-G: where the feet and ski tips cross each
//    gate line relative to the turning pole, and which pole contacts occur.
// 2. A sweep of straight passes beside a pole: outcome by offset and speed.
// 3. Falls started along the course: slide distance, time and deceleration.
import { readFileSync, writeFileSync } from "fs";
import { it } from "vitest";
import { COURSES, EQUIPMENT, configureMeasuredCourse, courseCenterX, gradient } from "../src/game/course";
import { initialState, FIXED_DT, stepPhysics } from "../src/game/physics";
import { Race } from "../src/game/race";
import { PoleSimulation } from "../src/game/poles";
import { raceLineControls } from "../src/game/race-line-driver";
import { sampleSnowSurface } from "../src/game/surface";
import { startPose, startGateImpulseFraction } from "../src/game/start-gate";
import { gateLocal } from "../src/game/gate-frame";
import { turnSide } from "../src/game/gate-geometry";
import { beginMajorCrash, crashSettled } from "../src/game/crash";
import { STANCE_HALF } from "../src/game/athlete/anatomy";
import type { CrashCause, SkierState } from "../src/game/types";
globalThis.fetch = (async (url: URL) => {
  const bytes = readFileSync("public/terrain/" + String(url).split("/").pop());
  return { ok: true, json: async () => JSON.parse(bytes.toString()),
    arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) };
}) as unknown as typeof fetch;

const run = process.env.DIAG ? it : it.skip;
const SKI = EQUIPMENT.SG.length;
/** Boot and ski-tip plan positions, i = 0 left (-1), 1 right (+1). */
function feet(s: SkierState) {
  return [-1, 1].map((side, i) => {
    const bx = s.x + side * STANCE_HALF * Math.cos(s.heading), bz = s.z - side * STANCE_HALF * Math.sin(s.heading);
    const yaw = (i === 0 ? s.skiYawLeft : s.skiYawRight) ?? s.heading;
    return { boot: { x: bx, z: bz }, tip: { x: bx + Math.sin(yaw) * SKI * .55, z: bz + Math.cos(yaw) * SKI * .55 } };
  });
}

run("collision bench", async () => {
  await configureMeasuredCourse(new URL("http://localhost/terrain/"), "SG");
  const course = COURSES.SG, race = new Race(course, "SG"), poles = new PoleSimulation(course);
  const s: SkierState = Object.assign(initialState(), startPose("SG"));
  race.start(true); while (race.phase === "countdown") race.tickCountdown(FIXED_DT);
  // Per gate: signed margin of each boot and tip to the turning pole at the
  // gate line (positive = inside the opening), min plan distance from the
  // skier centre to the turning pole, contact levels.
  const gates = course.gates.map(() => ({ boot: [Infinity, Infinity], tip: [Infinity, Infinity], centre: Infinity, speed: 0, contacts: [] as string[] }));
  const trace: SkierState[] = [];
  for (let tick = 0; tick < 40000 && race.phase === "racing"; tick++) {
    const prev = { ...s }, control = raceLineControls(s, course, race.nextGate);
    const snow = sampleSnowSurface(s.x, s.z, course, "clear");
    stepPhysics(s, { ...control, push: control.push || race.launchTime < 2.6 }, EQUIPMENT.SG, course, FIXED_DT, snow.grip, snow.ice, snow.depth, "SG");
    race.launchTime += FIXED_DT;
    const f = startGateImpulseFraction("SG", prev.z, s.z, prev.x, s.x);
    if (f !== null) race.openStartGate(f, FIXED_DT);
    poles.update(prev, s, FIXED_DT);
    if (poles.lastBannerCrash) race.registerBannerCrash(poles.lastBannerGate);
    race.update(prev, s, FIXED_DT, control.tuck);
    if (tick % 12 === 0) trace.push({ ...s, mechanics: undefined, athlete: undefined });
    const a = feet(prev), b = feet(s);
    course.gates.forEach((g, gi) => {
      if (Math.abs(g.z - s.z) > 12) return;
      const ts = turnSide(g), rec = gates[gi];
      const pole = { x: g.x, z: g.z }; // replaced below by local frame
      void pole;
      const lc = gateLocal(g, s);
      rec.centre = Math.min(rec.centre, Math.hypot(lc.x - ts * g.width / 2, lc.z));
      for (const k of [0, 1]) for (const part of ["boot", "tip"] as const) {
        const p = gateLocal(g, a[k][part]), q = gateLocal(g, b[k][part]);
        if (p.z < 0 && q.z >= 0) {
          const lat = p.x + (q.x - p.x) * (-p.z / (q.z - p.z));
          rec[part][k] = g.width / 2 - ts * lat;
          rec.speed = Math.hypot(s.vx, s.vz);
        }
      }
      if (poles.lastContactLevel && Math.abs(lc.z) < 3) rec.contacts.push(poles.lastContactLevel);
    });
  }
  const rows = gates.map((g, i) => ({ gate: i, v: +g.speed.toFixed(1), centre: +g.centre.toFixed(2),
    bootIn: +Math.min(...g.boot).toFixed(2), bootOut: +Math.max(...g.boot).toFixed(2), tipIn: +Math.min(...g.tip).toFixed(2),
    contacts: [...new Set(g.contacts)].join(",") }));
  console.table(rows);
  console.log("result", race.result?.valid, race.result?.time, "missed", race.missed, "crash", s.crashCause,
    "straddles(boot)", rows.filter(r => r.bootIn < 0 && r.bootOut > 0).length,
    "straddles(tip)", rows.filter(r => r.tipIn < 0).length);

  // 2. Straight passes beside a lone pole on a flat SG gate.
  const flat = { ...COURSES.SG, gates: [{ id: 0, x: 0, z: 10, width: 7.6 }], length: 100 };
  const ts = turnSide(flat.gates[0]), poleX = ts * 3.8;
  const sweep: Record<string, string>[] = [];
  for (const v of [12, 18, 24, 30]) {
    const row: Record<string, string> = { v: String(v) };
    for (const off of [-.9, -.6, -.4, -.25, -.15, -.05, 0, .05, .15, .25, .4, .6, .9]) {
      const sim = new PoleSimulation(flat);
      let a = { ...initialState(), x: poleX - ts * off, z: 8, vz: v };
      let out = "";
      for (let i = 0; i < 60; i++) {
        const b = { ...a, z: a.z + a.vz * FIXED_DT, x: a.x + a.vx * FIXED_DT };
        sim.update(a, b, FIXED_DT);
        if (sim.lastContactLevel) out ||= sim.lastContactLevel[0];
        if (b.crashCause) { out = "X:" + b.crashCause; break; }
        a = b;
      }
      row[String(off)] = out + (out && !out.startsWith("X") ? (100 * (1 - Math.hypot(a.vx, a.vz) / v)).toFixed(1) : "");
    }
    sweep.push(row);
  }
  console.log("offset = boot-centre distance inside the opening from the turning pole (m); l/m/v = level, then % speed lost; X = fall");
  console.table(sweep);

  // 3. Falls started from the recorded descent.
  const falls: Record<string, number | string>[] = [], slides: Record<string, number>[] = [];
  for (const cause of ["edge", "banner", "landing"] as CrashCause[])
    for (const frac of [.15, .35, .55, .75, .9]) {
      const src = trace[Math.floor(trace.length * frac)];
      const f: SkierState = Object.assign(initialState(), { ...src, crashCause: undefined, mechanics: undefined, athlete: undefined, fallen: 0, gateCrashElapsed: -1 });
      stepPhysics(f, { steer: 0, tuck: false, brake: false, jump: false }, EQUIPMENT.SG, course, FIXED_DT);
      const v0 = Math.hypot(f.vx, f.vz), x0 = f.x, z0 = f.z;
      const [gx, gz] = gradient(f.x, f.z, course);
      beginMajorCrash(f, cause, 1, .8);
      let t = 0, path = 0, vAt8 = 0, stop = NaN, settledAt = { path: NaN, x: NaN, z: NaN };
      for (; t < Number(process.env.FALL_SECONDS ?? 20); t += FIXED_DT) {
        const ox = f.x, oz = f.z;
        stepPhysics(f, { steer: 0, tuck: false, brake: false, jump: false }, EQUIPMENT.SG, course, FIXED_DT);
        path += Math.hypot(f.x - ox, f.z - oz);
        if (Math.abs(f.gateCrashElapsed - 7.99) < FIXED_DT / 2) vAt8 = Math.hypot(f.vx, f.vz);
        if (Number.isNaN(stop) && crashSettled(f)) { stop = t; settledAt = { path, x: f.x, z: f.z }; }
        if (cause === "edge" && Math.round(t / FIXED_DT) % 120 === 0) {
          const [hx, hz] = gradient(f.x, f.z, course);
          slides.push({ z0: +src.z.toFixed(0), t: Math.round(t), x: +f.x.toFixed(1), z: +f.z.toFixed(1), v: +Math.hypot(f.vx, f.vz).toFixed(2),
            slope: +(Math.atan(Math.hypot(hx, hz)) * 180 / Math.PI).toFixed(1), fromCentre: +(f.x - courseCenterX(f.z, course)).toFixed(1), impacts: f.crashSecondaryImpacts ?? 0 });
        }
      }
      falls.push({ cause, z: +src.z.toFixed(0), slopeDeg: +(Math.atan(Math.hypot(gx, gz)) * 180 / Math.PI).toFixed(1), v0: +v0.toFixed(1),
        path: +settledAt.path.toFixed(1), straight: +Math.hypot(settledAt.x - x0, settledAt.z - z0).toFixed(1), stop: +stop.toFixed(2), vBefore8s: +vAt8.toFixed(2),
        meanDecel: +(v0 / stop).toFixed(2) });
    }
  console.table(falls);
  writeFileSync(process.env.OUT ?? "/tmp/diag-collisions.json", JSON.stringify({ rows, sweep, falls, slides }, null, 1));
}, 600000);
