// Diagnostic bench (docs/JALON4_BIOMECANIQUE.md). Runs only with DIAG=1.
// Measures, along a driven descent, whether the posture follows the forces:
// the inclination of the centre of mass over the centre of pressure against
// the direction of the snow reaction, the angulation, the knee flexion and
// the loads at landings.
import { writeFileSync, readFileSync } from "fs";
import { it } from "vitest";
import { tmpdir } from "os";
import { join } from "path";
import { COURSES, EQUIPMENT, configureMeasuredCourse, terrainHeight } from "../src/game/course";
import { initialState, FIXED_DT, stepPhysics } from "../src/game/physics";
import { Race } from "../src/game/race";
import { PoleSimulation } from "../src/game/poles";
import { raceLineControls } from "../src/game/race-line-driver";
import { sampleSnowSurface } from "../src/game/surface";
import { startPose, startGateImpulseFraction } from "../src/game/start-gate";
import { POSE_TUNING, bodyGeometry, hipToAnkle, kneeAngle } from "../src/game/athlete/posture";
import { angleDiff } from "../src/game/types";
import type { Discipline, SkierState } from "../src/game/types";
globalThis.fetch = (async (url: URL) => {
  const bytes = readFileSync("public/terrain/" + String(url).split("/").pop());
  return { ok: true, json: async () => JSON.parse(bytes.toString()),
    arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) };
}) as unknown as typeof fetch;

const DEG = 180 / Math.PI, BW = 88 * 9.81;
interface Row { t: number; x: number; z: number; ground: number; vy: number; v: number; forceDeg: number; bankDeg: number; shift: number; bodyDeg: number; pelvisDeg: number; trunkDeg: number;
  edgeDeg: number; share: number; kneeOut: number; kneeIn: number; hip: number; load: number; loads: number[]; knees: number[]; drawnOut: number; drawnIn: number; poseDeg: number; legacyDeg: number }

function descent(d: Discipline, cap: number | undefined, measured: boolean) {
  const course = COURSES[d], race = new Race(course, d), poles = new PoleSimulation(course);
  const s: SkierState = Object.assign(initialState(), measured ? startPose(d) : {});
  race.start(measured); while (race.phase === "countdown") race.tickCountdown(FIXED_DT);
  const rows: Row[] = [];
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
    const m = s.mechanics!, a = s.athlete!;
    const loads = [s.normalForceLeft, s.normalForceRight], load = loads[0] + loads[1];
    const g = bodyGeometry(a, loads), legacy = bodyGeometry({ ...a, pose: undefined }, loads);
    const outside = s.lateralAcceleration >= 0 ? 0 : 1;
    const compact = Math.min(1, Math.max(0, (a.trunk - .39) / .70));
    const drawn = m.skis.map((k, i) => {
      if (!a.pose) return k.knee * DEG;
      const d = hipToAnkle(a.pose.shift, a.pose.hip - .01, a.pose.roll, compact,
        { side: i === 0 ? -1 : 1, heave: a.legs[i].heave, roll: a.legs[i].roll ?? 0, pitch: a.legs[i].pitch, yaw: angleDiff(k.yaw, s.heading) });
      return kneeAngle(Math.hypot(d.dx, d.dy, d.dz)) * DEG;
    });
    rows.push({ t: tick * FIXED_DT, x: s.x, z: s.z, ground: terrainHeight(s.x, s.z, course), vy: m.vy, v: Math.hypot(s.vx, s.vz),
      forceDeg: Math.atan2(s.lateralAcceleration * 88, Math.max(load, 1)) * DEG,
      bankDeg: a.bank * DEG, shift: a.pose?.shift ?? 0, bodyDeg: g.inclination * DEG, pelvisDeg: g.pelvisInclination * DEG, trunkDeg: g.trunkRoll * DEG,
      edgeDeg: s.edge * DEG, share: load > 1 ? loads[outside] / load : .5,
      kneeOut: m.skis[outside].knee * DEG, kneeIn: m.skis[1 - outside].knee * DEG, hip: a.pose?.hip ?? a.hip, load,
      loads, knees: m.skis.map(k => k.knee * DEG), drawnOut: drawn[outside], drawnIn: drawn[1 - outside], poseDeg: (a.pose?.incline ?? 0) * DEG, legacyDeg: legacy.inclination * DEG });
  }
  const missed = race.gateStatus.map((g, i) => g === "passed" ? -1 : i).filter(i => i >= 0);
  return { rows, ok: race.result?.valid === true, time: race.result?.time ?? 0, missed };
}

function report(name: string, r: ReturnType<typeof descent>) {
  const out = [`## ${name}: ${r.ok ? "valide" : "invalide"} ${r.time.toFixed(1)} s, portes manquées [${r.missed.slice(0, 6).join(" ")}]`];
  const ground = r.rows.filter(x => x.load > 100 && x.v > 8);
  out.push("|résultante|n|résultante|corps avant (CdM)|corps après (CdM)|bassin|tronc|carre|part ext.|genou ext.|genou int.|genou ext. dessiné|genou int. dessiné|bassin (m)|");
  out.push("|---|---|---|---|---|---|---|---|---|---|---|---|---|---|");
  for (let lo = 0; lo < 80; lo += 10) {
    const bin = ground.filter(x => Math.abs(x.forceDeg) >= lo && Math.abs(x.forceDeg) < lo + 10);
    if (!bin.length) continue;
    const mean = (f: (x: Row) => number) => bin.reduce((acc, x) => acc + f(x), 0) / bin.length;
    const sg = (x: Row) => Math.sign(x.forceDeg) || 1;
    out.push(`|${lo}-${lo + 10}°|${bin.length}|${mean(x => Math.abs(x.forceDeg)).toFixed(1)}|${mean(x => sg(x) * x.legacyDeg).toFixed(1)}|${mean(x => sg(x) * x.bodyDeg).toFixed(1)}|`
      + `${mean(x => sg(x) * x.pelvisDeg).toFixed(1)}|${mean(x => sg(x) * x.trunkDeg).toFixed(1)}|${mean(x => sg(x) * x.edgeDeg).toFixed(1)}|`
      + `${mean(x => x.share).toFixed(2)}|${mean(x => x.kneeOut).toFixed(0)}|${mean(x => x.kneeIn).toFixed(0)}|${mean(x => x.drawnOut).toFixed(0)}|${mean(x => x.drawnIn).toFixed(0)}|${mean(x => x.hip).toFixed(2)}|`);
  }
  // Landing and compression: peak total load, its 100 ms mean, knee range.
  const window = Math.round(.1 / FIXED_DT);
  let peak = 0, peakZ = 0, mean100 = 0, mean100Z = 0, kneeMax = 0, atStop = 0, ski = 0;
  for (let i = 0; i < r.rows.length; i++) {
    const x = r.rows[i];
    if (x.load > peak) { peak = x.load; peakZ = x.z; }
    ski = Math.max(ski, ...x.loads);
    kneeMax = Math.max(kneeMax, ...x.knees);
    if (Math.max(...x.knees) > 134) atStop++;
    if (i >= window) {
      const m = r.rows.slice(i - window, i).reduce((acc, y) => acc + y.load, 0) / window;
      if (m > mean100) { mean100 = m; mean100Z = x.z; }
    }
  }
  const lag = ground.map(x => Math.abs(x.forceDeg) - Math.sign(x.forceDeg) * x.bodyDeg);
  out.push(`- écart résultante - corps : moyenne ${(lag.reduce((a, b) => a + b, 0) / Math.max(1, lag.length)).toFixed(1)}°, max ${Math.max(...lag).toFixed(1)}°`);
  out.push(`- charge totale max ${(peak / BW).toFixed(2)} PdC (z ${peakZ.toFixed(0)}), sur 100 ms ${(mean100 / BW).toFixed(2)} PdC (z ${mean100Z.toFixed(0)}), un ski ${(ski / BW).toFixed(2)} PdC`);
  out.push(`- genou max ${kneeMax.toFixed(0)}°, pas en butée (>134°) ${atStop}`);
  const drawnKnees = r.rows.flatMap(x => [x.drawnOut, x.drawnIn]);
  out.push(`- genou dessiné : min ${Math.min(...drawnKnees).toFixed(1)}°, max ${Math.max(...drawnKnees).toFixed(1)}°`);
  return out.join("\n");
}

it.runIf(process.env.DIAG === "1")("posture against forces", async () => {
  if (process.env.TUNE) Object.assign(POSE_TUNING, JSON.parse(process.env.TUNE));
  const out: string[] = [];
  for (const run of (process.env.RUNS ?? "SG,DH:").split(",")) {
    const [d, c] = run.split(":") as [Discipline, string | undefined];
    const measured = c !== undefined;
    if (measured) await configureMeasuredCourse(new URL("http://localhost/terrain/"), d);
    const r = descent(d, c ? +c : undefined, measured);
    out.push(report(`${d}${measured ? " mesuré" : ""}${c ? " plafond " + c : ""}`, r));
    const [z0, z1] = (process.env.ZWIN ?? "").split(":").map(Number);
    if (process.env.TRACE) writeFileSync(`${process.env.TRACE}-${d}.json`, JSON.stringify(r.rows.filter((x, i) =>
      process.env.ZWIN ? x.z >= z0 && x.z <= z1 : i % 6 === 0)));
  }
  writeFileSync(process.env.OUT ?? join(tmpdir(), "posture.md"), out.join("\n\n") + "\n");
}, 1800000);
