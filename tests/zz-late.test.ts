// Probe: for each gate, how late the key of its turn came, how long it was held, and where the player passed.
import { it } from "vitest";
import { readFileSync, writeFileSync } from "fs";
import { configureMeasuredCourse } from "../src/game/course";
import { raceSet } from "../src/game/race-sets";
import { turnSide } from "../src/game/gate-geometry";
import { raceLineControls } from "../src/game/race-line-driver";
import { SimulatedRun } from "./simulated-player";
import type { Discipline } from "../src/game/types";
it("late", async () => {
  (globalThis as any).fetch = async (u: URL) => { const b = readFileSync(u); return { ok: true, arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), json: async () => JSON.parse(b.toString()) }; };
  const d = process.env.D as Discipline, c = await configureMeasuredCourse(new URL("../public/terrain/", import.meta.url), d), out: number[][] = [];
  c.gates = raceSet(d, JSON.parse(readFileSync(process.env.FROM!, "utf8")));
  for (let seed = 1; seed <= +(process.env.SEEDS ?? 6); seed++) {
    const run = new SimulatedRun(d, { device: "keys", reaction: +(process.env.REACTION ?? .28), error: .05, timing: +(process.env.TIMING ?? .08), noBrake: true, seed: 100 + seed } as any);
    let t = 0, was = 0, wasRef = 0; const refs: [number, number][] = [], keys: [number, number][] = [], at: number[] = [];
    while (run.running) {
      const g = run.race.nextGate, ref = raceLineControls(run.state, c, g).steer, side = Math.abs(ref) > .18 ? Math.sign(ref) : 0; run.step(); t += 1 / 120; const key = (run as any).input.key;
      if (side && side !== wasRef) { refs.push([t, side]); wasRef = side; } if (key && key !== was) { keys.push([t, key]); was = key; }
      if (run.race.nextGate > g) at[g] = t;
    }
    c.gates.forEach((g, i) => { if (!i || at[i] === undefined) return; const s = turnSide(g), k = [...keys].reverse().find(q => q[1] === s && q[0] < at[i]), r = [...refs].reverse().find(q => q[1] === s && q[0] < at[i]); if (k && r) out.push([seed, i + 1, k[0] - r[0], at[i] - k[0], run.margins[i] ?? NaN, at[i]]); });
  }
  writeFileSync(process.env.OUT!, JSON.stringify(out));
}, 600000);
