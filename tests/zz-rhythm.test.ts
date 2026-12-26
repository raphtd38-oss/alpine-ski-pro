import { it, vi } from "vitest";
import { EQUIPMENT } from "../src/game/course";
import { initialState, FIXED_DT, stepPhysics } from "../src/game/physics";
import type { Discipline } from "../src/game/types";
import { DISCIPLINE_PHYSICS } from "../src/game/discipline-physics";
import { carveLateral } from "../src/game/athlete/dynamics";
vi.mock("../src/game/course", async (orig) => ({ ...(await orig() as any), terrainHeight: () => 0, gradient: () => [0, 0] }));
/** Square wave of the arrows at a held speed: what the skis and the body draw. */
const CASES: [Discipline, number, number, number][] = [["SL", 10, .87, 1], ["SL", 12, .8, 1], ["GS", 18, 1.47, 1], ["SG", 24, 2.28, 1], ["DH", 27, 3, 1]];
it("rhythm", () => {
  for (const [d, v0, T, k0] of CASES.filter(c => !process.env.D || process.env.D.split(',').includes(c[0]))) for (const k of (process.env.K ?? "1").split(",").map(Number)) {
    const course: any = { id: d, length: 1e5, width: 1e4, gates: [] }, s: any = initialState(); s.z = 10; s.vz = v0;
    const rows: number[][] = [], n = Math.round(T / FIXED_DT), W = 88 * 9.81;
    for (let i = 0; i < 120 + n * 9; i++) {
      const steer = i < 120 ? 0 : process.env.WAVE === 'sin' ? k * Math.cos(Math.PI * (i - 120) / n) : (Math.floor((i - 120) / n + .5) % 2 ? -k : k);
      const at = (j: number) => j < 120 ? 0 : process.env.WAVE === 'sin' ? k * Math.cos(Math.PI * (j - 120) / n) : (Math.floor((j - 120) / n + .5) % 2 ? -k : k);
      let ahead: number[] | undefined;
      if (process.env.PLAN) { const L = +process.env.PLAN, rate = 3.42; let sum = 0, w = 0; for (let q = 0; q < 180; q += 3) { const u = Math.exp(-rate * q * FIXED_DT), st = at(i + q - Math.round(L / FIXED_DT)); sum += u * Math.sign(st) * carveLateral(v0, Math.abs(st) * DISCIPLINE_PHYSICS[d].maxEdgeRad, EQUIPMENT[d].radius); w += u; } ahead = sum / w; }
      stepPhysics(s, { steer, tuck: false, brake: false, jump: false, ahead } as any, EQUIPMENT[d], course, FIXED_DT, 1, .3, 0, d);
      const b = s.mechanics.sway ?? { x: 0, z: 0, vx: 0, vz: 0 }, vc = Math.hypot(s.vx + b.vx, s.vz + b.vz), q = v0 / vc;
      s.vx = (s.vx + b.vx) * q - b.vx; s.vz = (s.vz + b.vz) * q - b.vz;
      let fx = 0, fy = 0, fz = 0; for (const r of s.mechanics.skis) for (const c of r.contacts) { fx += c.fx; fy += c.fy; fz += c.fz; }
      rows.push([i * FIXED_DT, s.x, s.x + b.x, fx / 88, Math.hypot(fx, fy, fz) / W, s.edge, s.mechanics.bank.angle, s.heading, fy / W, steer, s.slip, s.mechanics.skis[0].knee, s.mechanics.skis[1].knee, s.mechanics.pelvisY, s.height]);
    }
    const R = rows.slice(120 + 5 * n), col = (j: number) => R.map(r => r[j]), span = (a: number[]) => Math.max(...a) - Math.min(...a);
    const detrend = (a: number[]) => { const m = (a.length - 1) / 2, mean = a.reduce((p, q) => p + q) / a.length; let sxy = 0, sxx = 0; a.forEach((y, i) => { sxy += (i - m) * (y - mean); sxx += (i - m) ** 2; }); return a.map((y, i) => y - mean - (sxy / sxx) * (i - m)); };
    // delay from the arrow to the change of sign of the lateral force
    const lag: number[] = []; for (let i = 1; i < R.length; i++) if (Math.sign(R[i][9]) !== Math.sign(R[i - 1][9])) { let j = i; while (j < R.length && Math.sign(R[j][3]) !== Math.sign(R[i][9])) j++; if (j < R.length) lag.push((j - i) * FIXED_DT); }
    const imb = R.map(r => Math.abs(.9 * Math.sin(r[6] - Math.atan2(r[3] * 88, Math.max(50, r[8] * W))))).sort((a, b) => a - b);
    console.log(`${d} ${v0} m/s T ${T} steer ${k}: skis ${span(detrend(col(1))).toFixed(2)} m, body ${span(detrend(col(2))).toFixed(2)} m, side max ${Math.max(...col(3).map(Math.abs)).toFixed(1)}, GRF max ${Math.max(...col(4)).toFixed(2)} mean ${(col(4).reduce((a, b) => a + b) / R.length).toFixed(2)}, edge ${(Math.max(...col(5)) * 57.3).toFixed(0)}°, lean ${(Math.max(...col(6)) * 57.3).toFixed(0)}°, heading ±${(span(col(7)) * 28.65).toFixed(0)}°, lag ${(lag.reduce((a, b) => a + b, 0) / Math.max(1, lag.length)).toFixed(2)} s, off balance med ${imb[imb.length >> 1].toFixed(2)} p95 ${imb[Math.floor(imb.length * .95)].toFixed(2)} m, air ${(R.filter(r => r[14] > .002).length / R.length * 100).toFixed(0)}%`);
    if (process.env.TRACE === d) { console.log("t steer edge lean | feet a, com a, g tan(lean) | up/W knees hip"); for (let i = 6; i < 2 * n; i += 6) { const r = R[i], q = R[i - 6], p = R[Math.min(R.length - 1, i + 6)], af = (p[1] - 2 * r[1] + q[1]) / (6 * FIXED_DT) ** 2; console.log("| " + [r[0] - R[0][0], r[9], r[5] * 57.3, r[6] * 57.3, af, r[3], 9.81 * Math.tan(r[6]), r[8], r[11] * 57.3, r[12] * 57.3, r[13], r[10], r[14]].map((x, k) => x.toFixed(k === 0 || k > 6 ? 2 : 1).padStart(6)).join(" ")); } }
  }
});
