// Diagnostic bench of the pivoted turn (docs/JALON3_PHYSIQUE.md, « Virage pivoté »). Runs only with DIAG=1.
import { writeFileSync } from "fs";
import { it, vi } from "vitest";
import { tmpdir } from "os";
import { join } from "path";
import { EQUIPMENT } from "../src/game/course";
import { initialState, FIXED_DT, stepPhysics } from "../src/game/physics";
vi.mock("../src/game/course", async (orig) => {
  const real: any = await orig();
  return { ...real, terrainHeight: () => 0, gradient: () => [0, 0] };
});
const DEG = 180 / Math.PI, wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
/** Rhythm: steer +s for T, -s for T, ... at held speed; reports per half-cycle the
 * time to reach half of the peak lateral acceleration of the new side, heading swing, max |slip|. */
function rhythm(d: any, v0: number, st: number, T: number, brake: boolean) {
  const course: any = { id: d, length: 1e5, width: 1e4, gates: [] };
  const s: any = initialState(); s.z = 10; s.vz = v0;
  const n = Math.round(T / FIXED_DT), rows: any[] = [];
  let lat: number[] = [], slipMax = 0, h0 = 0;
  for (let i = 0; i < n * 8; i++) {
    const k = Math.floor(i / n), sign = k % 2 ? -1 : 1;
    if (i % n === 0) {
      if (lat.length) { const peak = Math.max(...lat.map(a => -sign * a)); const t50 = lat.findIndex(a => -sign * a > .5 * peak) * FIXED_DT;
        rows.push({ t50: +t50.toFixed(2), peakG: +(peak / 9.81).toFixed(2), swing: +(Math.abs(wrap(Math.atan2(s.vx, s.vz) - h0)) * DEG).toFixed(0), slipMax: +(slipMax * DEG).toFixed(0) }); }
      lat = []; slipMax = 0; h0 = Math.atan2(s.vx, s.vz);
    }
    stepPhysics(s, { steer: sign * st, tuck: false, brake, jump: false }, EQUIPMENT[d as "SL"], course, FIXED_DT, 1, .3, 0, d);
    const q = v0 / Math.hypot(s.vx, s.vz); s.vx *= q; s.vz *= q;
    lat.push(s.lateralAcceleration); slipMax = Math.max(slipMax, Math.abs(wrap(s.heading - Math.atan2(s.vx, s.vz))));
  }
  return rows.slice(2);
}
it.runIf(process.env.DIAG === "1")("switch", () => {
  const out: any = {};
  for (const [d, v, T] of [["SL", 7, .9], ["SL", 10, .8], ["GS", 15, 1.4], ["DH", 22, 2]] as any) for (const st of [.6, .97]) for (const b of [false, true])
    out[`${d}${v} s${st} ${b ? "B" : "-"}`] = rhythm(d, v, st, T, b);
  writeFileSync(process.env.OUT ?? join(tmpdir(), "switch.json"), JSON.stringify(out, null, 0));
}, 300000);
