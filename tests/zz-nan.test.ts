import { it } from "vitest";
import { readFileSync } from "fs";
import { configureMeasuredCourse } from "../src/game/course";
import { raceSet } from "../src/game/race-sets";
import { raceLineControls } from "../src/game/race-line-driver";
import { measuredRacingLine } from "../src/game/race-spline";
import { SimulatedRun } from "./simulated-player";
it("nan", async () => {
  (globalThis as any).fetch = async (u: URL) => { const b = readFileSync(u); return { ok: true, arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), json: async () => JSON.parse(b.toString()) }; };
  const d = process.env.D as any, c = await configureMeasuredCourse(new URL("../public/terrain/", import.meta.url), d);
  c.gates = raceSet(d, JSON.parse(readFileSync(process.env.FROM!, "utf8")));
  const L = measuredRacingLine(c.gates, c.length); const bad = L.samples.findIndex(q => !Number.isFinite(q.x + q.z + q.heading + q.curvature + q.s)); console.log("| line bad at", bad, L.samples.length, JSON.stringify(L.samples[bad] ?? null));
  const run = new SimulatedRun(d, { device: "racer", reaction: 0, error: 0, seed: 1 } as any);
  for (let i = 0; i < 9000; i++) { const s: any = run.state, line = raceLineControls(s, c, run.race.nextGate); try { run.step(); } catch (e) { console.log("| tick", i, "state", s.x, s.z, s.vx, s.vz, s.heading, JSON.stringify({ ...line, ahead: line.ahead?.slice(0, 4) }), String(e)); break; } }
}, 100000);
