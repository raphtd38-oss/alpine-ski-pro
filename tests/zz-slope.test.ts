import { it } from "vitest";
import { loadCourse } from "./drawn-run";
import { terrainHeight, gradient } from "../src/game/course";
import { measuredRacingLine } from "../src/game/race-spline";
/** Slope (deg) under the racing line of the real courses, by stretches of the way. */
it("slopes", async () => {
  for (const id of ["SL", "GS", "SG", "DH"] as const) {
    const c: any = await loadCourse(id), line = measuredRacingLine(c.gates, c.length), L = line.samples.at(-1)!.s, n = 24, out: string[] = [];
    for (let k = 0; k < n; k++) {
      const q = line.samples.filter(p => p.s >= L * k / n && p.s < L * (k + 1) / n), st = q.map(p => { const [gx, gz] = gradient(p.x, p.z, c); return Math.atan(Math.hypot(gx, gz)) * 57.3; });
      const a = q[0], b = q.at(-1)!, along = Math.atan((terrainHeight(a.x, a.z, c) - terrainHeight(b.x, b.z, c)) / Math.hypot(b.x - a.x, b.z - a.z)) * 57.3;
      out.push(`${(L * k / n).toFixed(0)}:${(st.reduce((x, y) => x + y, 0) / st.length).toFixed(0)}(${along.toFixed(0)})`);
    }
    console.log(`| ${id} ${L.toFixed(0)} m  steepest slope (along the way): ${out.join(" ")}`);
  }
}, 60000);
