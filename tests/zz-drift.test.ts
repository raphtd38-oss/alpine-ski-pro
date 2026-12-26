// Probe: from a turn on one side, a full turn on the other with a given drift, on an even slope: what the skis do.
import { it, vi } from "vitest";
import { EQUIPMENT } from "../src/game/course";
import { initialState, FIXED_DT, stepPhysics } from "../src/game/physics";
import { fullSteerAcceleration, steerForAcceleration } from "../src/game/steer-response";
import { AHEAD_STEP_S } from "../src/game/athlete/body-path";
import type { Discipline } from "../src/game/types";
let slope = .3;
vi.mock("../src/game/course", async (orig) => ({ ...(await orig() as any), terrainHeight: (_x: number, z: number) => -slope * z, gradient: () => [0, -slope] }));
it("drift", { timeout: 100000 }, () => {
  // CASES = discipline:speed:drift[:lateral g of the old turn[:lateral g of the new one]]
  for (const q of (process.env.CASES ?? "GS:18:1,GS:18:0").split(",")) {
    const [d, v0, drift, g0, g1] = q.split(":") as [Discipline, string, string, string, string], G = 9.81; slope = Math.tan(+(process.env.DEG ?? 17.8) * Math.PI / 180);
    const course: any = { id: d, length: 1e5, width: 1e4, gates: [] }, s: any = initialState(), c = Math.cos(Math.atan(slope)), old = +(g0 ?? 1.2) * G, next = Math.min(+(g1 ?? 9) * G, .95 * fullSteerAcceleration(d, +v0));
    const T0 = .8, T1 = T0 + +(process.env.T ?? 1.2), h0 = old * T0 * .7 / +v0 - 20 / 57.3;
    s.z = 10; s.vx = +v0 * Math.sin(h0); s.vz = +v0 * Math.cos(h0) * c; s.heading = h0; s.mechanics = undefined;
    const rows: string[] = []; let e0 = 0, w0 = 0;
    for (let i = 0; i < 120 * T1; i++) {
      const t = i * FIXED_DT, v = Math.hypot(s.vx, s.vz), on = t > T0;
      const want = (u: number) => u < T0 + .1 ? -old * Math.min(1, u / .25) * Math.min(1, Math.max(0, (T0 + .1 - u) / .2)) : next * Math.min(1, (u - T0 - .1) / .3);
      const ahead = Array.from({ length: 30 }, (_, k) => want(t + k * AHEAD_STEP_S)), lat = want(t + .28);
      const steer = Math.sign(lat) * Math.min(.97, Math.abs(steerForAcceleration(d, v, lat)));
      stepPhysics(s, { steer, drift: t > T0 - +(process.env.PREP ?? .35) ? +drift : 0, brake: false, tuck: false, jump: false, push: false, ahead } as any, EQUIPMENT[d], course, FIXED_DT, 1, .3, 0, d);
      const m = s.mechanics, u = Math.hypot(s.vx, s.vz), way = Math.atan2(s.vx, s.vz), slip = m.skis.reduce((a: number, k: any) => a + (k.yaw - way) * (k.load + 1), 0) / (m.skis[0].load + m.skis[1].load + 2);
      const slow = (v - u) / FIXED_DT / G + slope * Math.cos(way) / Math.hypot(1, slope * Math.cos(way));
      if (i === Math.round(T0 * 120)) { e0 = u; w0 = way; }
      if (i % +(process.env.EVERY ?? 9) === 0 && t > T0 - .1 && t < T0 + +(process.env.UNTIL ?? 9)) rows.push(`${(t - T0).toFixed(2)} v ${u.toFixed(1)} way ${(way * 57.3).toFixed(0)} steer ${steer.toFixed(2)} skid ${(slip * 57.3).toFixed(0)} lean ${(m.bank.angle * 57.3).toFixed(0)} edge ${(s.edge * 57.3).toFixed(0)} turn ${((m.travelRate ?? 0) * u / G).toFixed(2)}g slow ${slow.toFixed(2)}g load ${s.pressure.toFixed(2)} sep ${((m.skis[0].yaw - m.skis[1].yaw) * 57.3).toFixed(0)} pivot ${(m.pivot ?? 0).toFixed(2)}` + (process.env.MOM ? ((D: any) => ` | goal ${(D[0].goal * 57.3).toFixed(0)} skew ${(D[0].skew * 57.3).toFixed(0)} free ${D[0].tt.toFixed(1)} hips ${D[0].yawDemand.toFixed(0)} snow ${D[0].snow.toFixed(0)} ${D[1].snow.toFixed(0)} cuff ${D[0].cuff.toFixed(0)} ${D[1].cuff.toFixed(0)} left ${D[0].left.toFixed(1)}`)((globalThis as any).DBG) : ''));
      if (s.crashCause) { rows.push("FALL " + s.crashCause); break; }
    }
    const u = Math.hypot(s.vx, s.vz);
    console.log(`| ${q}: from ${e0.toFixed(1)} to ${u.toFixed(1)} m/s while turning ${((Math.atan2(s.vx, s.vz) - w0) * 57.3).toFixed(0)}°` + (process.env.ROWS === "no" ? "" : "\n| " + rows.join("\n| ")));
  }
});
