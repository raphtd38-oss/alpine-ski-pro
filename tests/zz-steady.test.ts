import { it, vi } from "vitest";
import { EQUIPMENT } from "../src/game/course";
import { initialState, FIXED_DT, stepPhysics } from "../src/game/physics";
import type { Discipline } from "../src/game/types";
vi.mock("../src/game/course", async (orig) => ({ ...(await orig() as any), terrainHeight: () => 0, gradient: () => [0, 0] }));
it("steady", () => {
  for (const c of (process.env.CASES ?? "SL:11:.97,SL:14:.97,GS:18:.97,GS:18:.7,SG:24:.97,DH:28:.97").split(",")) {
    const [d, v0, st] = [c.split(":")[0] as Discipline, +c.split(":")[1], +c.split(":")[2]];
    const course: any = { id: d, length: 1e5, width: 1e4, gates: [] }, s: any = initialState(); s.z = 10; s.vz = v0;
    let way = 0;
    for (let i = 0; i < 600; i++) {
      stepPhysics(s, { steer: i < 120 ? 0 : st, tuck: false, brake: false, jump: false }, EQUIPMENT[d], course, FIXED_DT, 1, .3, 0, d);
      const k = v0 / Math.hypot(s.vx, s.vz); s.vx *= k; s.vz *= k;
      const now = Math.atan2(s.vx, s.vz), a = Math.atan2(Math.sin(now - way), Math.cos(now - way)) / FIXED_DT * v0; way = now;
      const m = s.mechanics; let fy = 0, fx = 0, fz = 0; for (const r of m.skis) for (const q of r.contacts) { fy += q.fy; fx += q.fx; fz += q.fz; }
      if ((i >= 120 && i < 240 && i % 10 === 0) || (i >= 240 && i % 60 === 0) || i === 599) console.log("| " + d + " " + v0 + " " + ((i - 120) / 120).toFixed(2) + " a_feet " + a.toFixed(1) + " R " + (v0 * v0 / Math.max(.1, a)).toFixed(1) + " a_com " + (Math.hypot(fx, fz) / 88).toFixed(1) + " up " + (fy / 863).toFixed(2) + " edges " + (s.edgeLeft * 57.3).toFixed(0) + "/" + (s.edgeRight * 57.3).toFixed(0) + " lean " + (m.bank.angle * 57.3).toFixed(0) + " loads " + s.normalForceLeft.toFixed(0) + "/" + s.normalForceRight.toFixed(0) + " slip " + s.slip.toFixed(2) + " skid° " + ((s.heading - way) * 57.3).toFixed(1) + " hip " + (m.pelvisY - (m.skis[0].y + m.skis[1].y) / 2).toFixed(2) + " knees " + (m.skis[0].knee * 57.3).toFixed(0) + "/" + (m.skis[1].knee * 57.3).toFixed(0) + " bal " + s.balance.toFixed(2) + " fall " + (s.crashCause ?? "")); if (process.env.YAW && i % 60 === 0 && i > 200) for (const k of [0, 1]) { const q = (globalThis as any).DBG[k]; console.log("|    ski" + k + " " + Object.entries(q).map(([a, b]: any) => a + " " + (+b).toFixed(2)).join(" ") + " vSide " + m.skis[k].contacts.map((c: any) => c.vSide.toFixed(2)).join(",") + " shear " + m.skis[k].contacts.map((c: any) => c.shear.toFixed(0)).join(",") + " N " + m.skis[k].contacts.map((c: any) => c.normal.toFixed(0)).join(",")); }
    }
  }
});
