import { it } from "vitest";
import { writeFileSync } from "node:fs";
import { drawnRun, loadCourse } from "./drawn-run";
import { EQUIPMENT } from "../src/game/course";
import { TOTAL_MASS } from "../src/game/athlete/dynamics";
import { playerFor } from "./zz-player";
import type { Discipline } from "../src/game/types";
const OUT = process.env.OUT ?? "/tmp/claude-0/s/390654887040/scratchpad/real/run", WHO = process.env.WHO ?? "driver";
for (const id of (process.env.D ?? "SL,GS,SG,DH").split(",") as Discipline[]) it(id, { timeout: 200000 }, async () => {
  await loadCourse(id); const rows: number[][] = []; let time = 0;
  const race = drawnRun(id, (f, c, dt, s) => {
    const m = s.mechanics!, p = m.pose as any, W = TOTAL_MASS * 9.81;
    let fx = 0, fy = 0, fz = 0; for (const k of m.skis) for (const q of k.contacts) { fx += q.fx; fy += q.fy; fz += q.fz; }
    const v = Math.hypot(s.vx, s.vz), side = (fx * s.vz - fz * s.vx) / Math.max(.1, v) / W;
    rows.push([f.t, s.x, s.z, v, side, Math.hypot(fx, fy, fz) / W, s.edge, s.edgeLeft, s.edgeRight, m.bank.angle, s.pressure, s.slip, s.height, m.trunk.angle, m.skis[0].knee, m.skis[1].knee, s.lateralAcceleration, s.balance, m.sway ? (m.sway.x * s.vz - m.sway.z * s.vx) / Math.max(.1, v) : 0, m.pelvisY - (m.skis[0].y + m.skis[1].y) / 2, fy / W, m.sway ? Math.hypot(s.vx + .909 * m.sway.vx, s.vz + .909 * m.sway.vz) : v]);
    time = f.t;
  }, { stride: 1, player: playerFor(WHO) });
  writeFileSync(`${OUT}-${WHO}-${id}.json`, JSON.stringify(rows.map(r => r.map(x => +(+x).toFixed(4)))));
  console.log(id, "time", race.time.toFixed(2), race.phase, "missed", (race as any).missed ?? "", "radius", EQUIPMENT[id].radius);
});
