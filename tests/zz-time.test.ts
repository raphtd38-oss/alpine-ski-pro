import { it } from "vitest";
import { readFileSync } from "node:fs";
import { configureMeasuredCourse } from "../src/game/course";
import { measuredRacingLine, measuredRacingPath, measuredRacingTargets, startLine } from "../src/game/race-spline";
import { biarcLine } from "../src/game/racing-line";
import type { Discipline } from "../src/game/types";
it("time", async () => {
  (globalThis as any).fetch = async (u: URL) => { const b = readFileSync(u); return { ok: true, arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), json: async () => JSON.parse(b.toString()) }; };
  for (const d of ["SL", "GS", "SG", "DH"] as Discipline[]) {
    const c = await configureMeasuredCourse(new URL("../public/terrain/", import.meta.url), d); const t: number[] = [0, 0, 0]; const N = 10;
    for (let k = 0; k < N; k++) {
      const g = c.gates.map(q => ({ ...q, x: q.x + 1e-6 * k })); let a = performance.now();
      measuredRacingTargets(g, c.length); let b = performance.now(); t[0] += b - a; biarcLine(measuredRacingPath(g, c.length)); a = performance.now(); t[1] += a - b; if (k < 2) { measuredRacingLine(g, c.length); t[2] += (performance.now() - a) * N / 2; }
    }
    console.log(`| ${d} targets ${(t[0] / N).toFixed(1)} ms, biarc ${(t[1] / N).toFixed(1)} ms, carved ${(t[2] / N).toFixed(0)} ms`);
  }
}, 60000);
