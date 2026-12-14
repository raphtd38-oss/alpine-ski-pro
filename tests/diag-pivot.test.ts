// Diagnostic bench of the pivoted turn (docs/JALON3_PHYSIQUE.md, « Virage pivoté »). Runs only with DIAG=1.
import { writeFileSync } from "fs";
import { it, vi } from "vitest";
import { tmpdir } from "os";
import { join } from "path";
import { EQUIPMENT } from "../src/game/course";
import { initialState, FIXED_DT, stepPhysics } from "../src/game/physics";
import type { Discipline } from "../src/game/types";

vi.mock("../src/game/course", async (orig) => {
  const real: any = await orig();
  return { ...real, terrainHeight: () => 0, gradient: () => [0, 0] };
});
const DEG = 180 / Math.PI;
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** Held speed (hold=true) gives the steady radius; free speed gives the deceleration. */
function run(d: Discipline, v0: number, steer: number, brake: boolean, hold: boolean) {
  const course: any = { id: d, length: 1e5, width: 1e4, gates: [] };
  const s: any = initialState(); s.z = 10; s.vz = v0;
  let lat = 0, n = 0, slip = 0, edge = 0, vStart = 0, vEnd = 0, maxG = 0, heading0 = 0, heading1 = 0;
  for (let i = 0; i < 600; i++) {
    stepPhysics(s, { steer: i < 120 ? 0 : steer, tuck: false, brake: i >= 120 && brake, jump: false }, EQUIPMENT[d], course, FIXED_DT, 1, .3, 0, d);
    if (hold) { const k = v0 / Math.hypot(s.vx, s.vz); s.vx *= k; s.vz *= k; }
    if (i === 120) { vStart = Math.hypot(s.vx, s.vz); heading0 = Math.atan2(s.vx, s.vz); }
    if (i === 240) { vEnd = Math.hypot(s.vx, s.vz); heading1 = Math.atan2(s.vx, s.vz); }
    if (i > 120) maxG = Math.max(maxG, Math.abs(s.lateralAcceleration) / 9.81);
    if ((hold && i >= 480) || (!hold && i > 140 && i <= 240)) {
      const m = s.mechanics, o = m.skis[0].load > m.skis[1].load ? 0 : 1;
      lat += s.lateralAcceleration; n++;
      slip += Math.abs(wrap(s.heading - Math.atan2(s.vx, s.vz)));
      edge += Math.abs(m.skis[o].roll.angle - m.skis[o].neutralRoll);
    }
  }
  lat = Math.abs(lat / n);
  const v = hold ? v0 : Math.hypot(s.vx, s.vz);
  return { d, v0, steer, brake, hold, g: +(lat / 9.81).toFixed(2), radius: +((hold ? v0 * v0 : ((vStart + vEnd) / 2) ** 2) / lat).toFixed(1),
    slipDeg: +(slip / n * DEG).toFixed(1), edgeDeg: +(edge / n * DEG).toFixed(1), maxG: +maxG.toFixed(2),
    decelG: hold ? 0 : +((vStart - vEnd) / 1 / 9.81).toFixed(2), turnDeg1s: hold ? 0 : +(Math.abs(wrap(heading1 - heading0)) * DEG).toFixed(0),
    fallen: s.fallen > 0, vFinal: +v.toFixed(1) };
}

it.runIf(process.env.DIAG === "1")("pivot diag", () => {
  const rows = [];
  for (const [d, v] of [["SL", 7], ["SL", 11], ["GS", 14], ["GS", 18], ["DH", 20], ["DH", 25]] as [Discipline, number][])
    for (const brake of [false, true]) {
      rows.push(run(d, v, .97, brake, true));
      rows.push(run(d, v, .97, brake, false));
    }
  rows.push(run("SL", 11, .3, true, false), run("SL", 11, 0, true, false), run("GS", 18, 0, true, false));
  writeFileSync(process.env.OUT ?? join(tmpdir(), "pivot.json"), JSON.stringify(rows));
}, 300000);
