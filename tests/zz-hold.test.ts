// Probe: a held steer at a held speed on even snow, in fine steps.
import { it, vi } from "vitest";
import { writeFileSync } from "fs";
import { EQUIPMENT } from "../src/game/course";
import { initialState, FIXED_DT, stepPhysics } from "../src/game/physics";
import type { Discipline } from "../src/game/types";
vi.mock("../src/game/course", async (orig) => ({ ...(await orig() as any), terrainHeight: () => 0, gradient: () => [0, 0] }));
it("hold", () => {
  for (const c of (process.env.CASES ?? "GS:17:.97").split(",")) {
    const [d, v0, st] = [c.split(":")[0] as Discipline, +c.split(":")[1], +c.split(":")[2]], rows: number[][] = [];
    const course: any = { id: d, length: 1e5, width: 1e4, gates: [] }, s: any = initialState(); s.z = 10; s.vz = v0;
    let way = 0, psi = 0;
    for (let i = 0; i < 600; i++) {
      stepPhysics(s, { steer: i < 60 ? 0 : st, tuck: false, brake: false, jump: false }, EQUIPMENT[d], course, FIXED_DT, 1, .3, 0, d);
      const k = v0 / Math.hypot(s.vx, s.vz); s.vx *= k; s.vz *= k;
      const w = Math.atan2(s.vx, s.vz), turn = (a: number, b: number) => Math.atan2(Math.sin(a - b), Math.cos(a - b)) / FIXED_DT * v0, m = s.mechanics;
      let fx = 0, fy = 0, fz = 0; for (const r of m.skis) for (const q of r.contacts) { fy += q.fy; fx += q.fx; fz += q.fz; }
      rows.push([i / 120 - .5, turn(w, way), turn(s.heading, psi), (fx * Math.cos(w) - fz * Math.sin(w)) / 88, (fx * Math.sin(w) + fz * Math.cos(w)) / 88, fy / 863, m.bank.angle, m.bank.speed, m.lost ?? 0,
        m.pelvisY - (m.skis[0].y + m.skis[1].y) / 2, m.vy, s.edgeLeft, s.edgeRight, m.skis[0].knee, m.skis[1].knee, m.skis[0].load, m.skis[1].load, Math.atan2(Math.sin(s.heading - w), Math.cos(s.heading - w)), s.slip, m.skis[0].bend, m.skis[1].bend,
        m.plan?.q[0] ?? 0, m.plan?.p[0] ?? 0, m.plan?.wanted ?? 0, s.balance, m.compression, m.skis[0].roll.goal ?? 0, m.plan?.aims?.[0] ?? 0, m.plan?.aims?.[10] ?? 0, m.plan?.lift ?? 0, m.plan?.drop ?? 0, m.held ?? 0, m.skis[0].compression ?? 0, ...(m.dbg ?? [])]);
      way = w; psi = s.heading;
    }
    if (process.env.STATION) for (const k of s.mechanics.skis) console.log(d, v0, "station: normal/shear/limit/slide/depth mm", k.contacts.map((q: any) => [q.normal.toFixed(0), q.shear.toFixed(0), (q.normal * q.limit).toFixed(0), q.vSide.toFixed(2), (q.penetration * 1000).toFixed(0)].join("/")).join("  "));
    if (process.env.AIMS) console.log(d, "aims by slant", (s.mechanics.aims?.high ?? []).map((q: number) => q.toFixed(3)).join(" "));
    writeFileSync((process.env.OUT ?? "/tmp/") + "hold-" + d + "-" + v0 + "-" + st + ".json", JSON.stringify(rows));
  }
});
