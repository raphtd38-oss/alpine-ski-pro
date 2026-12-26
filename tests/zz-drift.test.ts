// Probe: a turn started while braking, on an even slope: what the skis do.
import { it, vi } from "vitest";
import { EQUIPMENT } from "../src/game/course";
import { initialState, FIXED_DT, stepPhysics } from "../src/game/physics";
import { fullSteerAcceleration } from "../src/game/steer-response";
import { AHEAD_STEP_S } from "../src/game/athlete/body-path";
import type { Discipline } from "../src/game/types";
let slope = .3;
vi.mock("../src/game/course", async (orig) => ({ ...(await orig() as any), terrainHeight: (_x: number, z: number) => -slope * z, gradient: () => [0, -slope] }));
it("drift", { timeout: 100000 }, () => {
  for (const q of (process.env.CASES ?? "GS:17:1,GS:17:0").split(",")) {
    const [d, v0, brake, angle] = q.split(":") as [Discipline, string, string, string]; slope = Math.tan(+(process.env.DEG ?? 17.8) * Math.PI / 180);
    const course: any = { id: d, length: 1e5, width: 1e4, gates: [] }, s: any = initialState(), c = Math.cos(Math.atan(slope)), h0 = -(+(angle ?? 30)) * Math.PI / 180;
    s.z = 10; s.vx = +v0 * Math.sin(h0); s.vz = +v0 * Math.cos(h0) * c; s.heading = h0; s.mechanics = undefined;
    const most = () => fullSteerAcceleration(d, Math.hypot(s.vx, s.vz)), T0 = .5, T1 = +(process.env.T ?? 1.6);
    let line = `${q}:`; const rows: string[] = [];
    for (let i = 0; i < 120 * T1; i++) {
      const t = i * FIXED_DT, on = t > T0, ahead = Array.from({ length: 30 }, (_, k) => t + k * AHEAD_STEP_S > T0 + .15 ? .9 * most() : 0);
      stepPhysics(s, { steer: on ? .97 : 0, brake: on && brake === "1", tuck: false, jump: false, push: false, ahead } as any, EQUIPMENT[d], course, FIXED_DT, 1, .3, 0, d);
      const m = s.mechanics, v = Math.hypot(s.vx, s.vz), way = Math.atan2(s.vx, s.vz), slip = m.skis.reduce((a: number, k: any) => a + (k.yaw - way) * (k.load + 1), 0) / (m.skis[0].load + m.skis[1].load + 2);
      if (i % 12 === 0) rows.push(`${t.toFixed(2)} v ${v.toFixed(1)} way ${(way * 57.3).toFixed(0)} skid ${(slip * 57.3).toFixed(0)} lean ${(m.bank.angle * 57.3).toFixed(0)} edge ${(s.edge * 57.3).toFixed(0)} turn ${((m.travelRate ?? 0) * v / 9.81).toFixed(2)}g slow ${(-(m.speedChange ?? 0) / 9.81).toFixed(2)}g load ${((m.skis[0].load + m.skis[1].load) / 863).toFixed(2)} sep ${((m.skis[0].yaw - m.skis[1].yaw) * 57.3).toFixed(0)} pivot ${(m.pivot ?? 0).toFixed(2)}`);
      if (s.crashCause) { rows.push("FALL " + s.crashCause); break; }
    }
    console.log("| " + line + "\n| " + rows.join("\n| "));
  }
});
