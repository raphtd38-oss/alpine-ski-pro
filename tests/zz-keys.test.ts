// Probe: what a keyboard player presses against what the turn asks for.
import { it } from "vitest";
import { readFileSync } from "fs";
import { configureMeasuredCourse } from "../src/game/course";
import { raceSet } from "../src/game/race-sets";
import { measuredRacingLine } from "../src/game/race-spline";
import { indexAtZ, nearestSample } from "../src/game/racing-line";
import { raceLineControls } from "../src/game/race-line-driver";
import { SimulatedRun } from "./simulated-player";
import type { Discipline } from "../src/game/types";
it("keys", async () => {
  (globalThis as any).fetch = async (u: URL) => { const b = readFileSync(u); return { ok: true, arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), json: async () => JSON.parse(b.toString()) }; };
  const d = process.env.D as Discipline, c = await configureMeasuredCourse(new URL("../public/terrain/", import.meta.url), d);
  if (process.env.FROM && process.env.FROM !== "game") c.gates = raceSet(d, JSON.parse(readFileSync(process.env.FROM, "utf8")));
  const L = measuredRacingLine(c.gates, c.length), [from, to, step] = (process.env.SPAN ?? "0-10-.1").split("-").map(Number);
  const run = new SimulatedRun(d, { device: "keys", reaction: +(process.env.REACTION ?? .28), error: +(process.env.ERROR ?? .05), timing: +(process.env.TIMING ?? .08), noBrake: true, seed: +(process.env.SEED ?? 103) } as any);
  let t = 0, agree = 0, wrong = 0, late = 0, n = 0, next = from; const starts: number[] = [];
  let was = 0, wasRef = 0, refAt = 0, keyAt = 0; const lags: number[] = [];
  while (run.running) {
    const s = run.state, ref = raceLineControls(s, c, run.race.nextGate), side = Math.abs(ref.steer) > .18 ? Math.sign(ref.steer) : 0;
    run.step(); t += 1 / 120; const key = (run as any).input.key, applied = (run as any).applied;
    if (side) { n++; if (key === side) agree++; else if (key === -side) wrong++; else late++; }
    if (side && side !== wasRef) { refAt = t; wasRef = side; } if (key && key !== was) { was = key; if (key === wasRef) lags.push(t - refAt); }
    if (t >= next && t <= to) { next += step; const near = L.samples[nearestSample(L, s.x, s.z, indexAtZ(L, s.z - 12), indexAtZ(L, s.z + 12))], gap = (s.x - near.x) * Math.cos(near.heading) - (s.z - near.z) * Math.sin(near.heading), v = Math.hypot(s.vx, s.vz);
      console.log(`| ${t.toFixed(2)} g${run.race.nextGate + 1} z ${s.z.toFixed(0)} v ${v.toFixed(1)} gap ${gap.toFixed(2)} dir ${((Math.atan2(s.vx, s.vz) - near.heading) * 57.3).toFixed(0)} | line ${(near.curvature * v * v / 9.81).toFixed(2)} g | ref ${ref.steer.toFixed(2)} key ${key} applied ${applied.toFixed(2)} | edges ${(s.edgeLeft * 57.3).toFixed(0)} ${(s.edgeRight * 57.3).toFixed(0)} side ${(s.lateralAcceleration / 9.81).toFixed(2)} g`); }
  }
  lags.sort((a, b) => a - b);
  console.log(`| ${d} keys ${run.race.phase} t ${t.toFixed(1)} s passed ${run.race.gateStatus.filter(g => g === "passed").length}/${c.gates.length}; key right ${(100 * agree / n).toFixed(0)} % wrong side ${(100 * wrong / n).toFixed(0)} % none ${(100 * late / n).toFixed(0)} %; key after the reference: median ${lags[lags.length >> 1]?.toFixed(2)} s, 90 % ${lags[Math.floor(.9 * lags.length)]?.toFixed(2)} s (${lags.length} presses)`);
}, 600000);
