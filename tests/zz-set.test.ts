import { it, vi } from "vitest";
import { writeFileSync } from "node:fs";
import { EQUIPMENT } from "../src/game/course";
import { initialState, FIXED_DT, stepPhysics } from "../src/game/physics";
import { raceSet } from "../src/game/race-sets";
import { raceLineControls } from "../src/game/race-line-driver";
import { measuredRacingLine } from "../src/game/race-spline";
import { nearestSample, indexAtZ } from "../src/game/racing-line";
import type { Discipline } from "../src/game/types";
let slope = .3;
vi.mock("../src/game/course", async (orig) => ({ ...(await orig() as any), terrainHeight: (_x: number, z: number) => -slope * z, gradient: () => [0, -slope] }));
/** Regular sets with the geometry measured on World Cup races: gate distance, horizontal offset (m), slope (deg), mean speed (m/s), gate width. */
const SETS: Record<string, [Discipline, number, number, number, number, number]> = {
  SL: ["SL", 10, 4, 19, 10.5, 4.5], SLa: ["SL", 10, 3, 19, 11.5, 4.5], SLb: ["SL", 13, 5, 19, 11.5, 4.5], SLc: ["SL", 9.5, 3, 15, 11, 4.5],
  GS: ["GS", 26.24, 7.47, 17.8, 17.75, 6], SG: ["SG", 49.48, 12.39, 16.6, 23.82, 7], DH: ["DH", 79.1, 28.96, 13.6, 25.61, 9], DHa: ["DH", 95, 20, 13.6, 27, 9],
};
const OUT = process.env.OUT ?? "/tmp/claude-0/s/390654887040/scratchpad/real/run", N = +(process.env.N ?? 18);
for (const name of (process.env.D ?? "SL,GS,SG,DH").split(",")) it(name, { timeout: 200000 }, () => {
  if (name.includes(":")) { const [q, ...n] = name.split(":"); SETS[name] = [q as Discipline, +n[0], +n[1], +n[2], +n[3], { SL: 4.5, GS: 6, SG: 7, DH: 9 }[q as Discipline]]; }
  const [d, l, h, deg, v0, w] = SETS[name]; slope = Math.tan(deg * Math.PI / 180);
  const c = Math.cos(deg * Math.PI / 180), dz = Math.sqrt(l * l - h * h) * c, rows: number[][] = [];
  for (let i = 0; i < N; i++) { const sg = i % 2 ? -1 : 1, k = [.6][i] ?? 1, pole = sg * h / 2 * k; rows.push([pole + sg * w / 2, 30 + dz * (i + 1), w, 0, -sg, 1, 0]); }
  const course: any = { id: d, length: 30 + dz * (N + 1.5), width: 1e4, gates: raceSet(d, rows) }, s: any = initialState();
  const st0 = measuredRacingLine(course.gates, course.length).samples[indexAtZ(measuredRacingLine(course.gates, course.length), 30 - .2 * dz)], V = v0 * +(process.env.V0 ?? .85); s.x = st0.x; s.z = st0.z; s.heading = s.skiYawLeft = s.skiYawRight = st0.heading; s.vx = V * Math.sin(st0.heading); s.vz = V * c * Math.cos(st0.heading); const out: number[][] = [], W = 88 * 9.81; let gate = 0, missed = 0; const past: string[] = [];
  for (let i = 0; i < 120 * 90 && s.z < course.length && !s.crashCause; i++) {
    const oz = s.z, ox = s.x, line = raceLineControls(s, course, Math.min(gate, N - 1));
    stepPhysics(s, { ...line, brake: process.env.NOBRAKE ? false : line.brake }, EQUIPMENT[d], course, FIXED_DT, 1, .3, 0, d);
    if (gate < N && s.z >= rows[gate][1]) { const t = (rows[gate][1] - oz) / (s.z - oz), x = ox + t * (s.x - ox), sg = -rows[gate][4], pole = rows[gate][0] - sg * w / 2, off = sg * (x - pole); if (off < 0 || off > w) missed++; past.push(off.toFixed(2)); gate++; }
    if (process.env.MOM) { const [a, b, h] = process.env.MOM.split('-').map(Number), D = (globalThis as any).DBG, t = i * FIXED_DT, q = s.mechanics, way = Math.atan2(s.vx, s.vz);
      if (t >= a && t < b && i % Math.round(h * 120) === 0) console.log(`| ${t.toFixed(2)} v ${Math.hypot(s.vx, s.vz).toFixed(1)} steer ${line.steer.toFixed(2)} drift ${(line.drift ?? 0).toFixed(2)} time ${(q.pivoting ?? 0).toFixed(2)} | skid ${((q.skis[0].yaw - way) * 57.3).toFixed(0)} ${((q.skis[1].yaw - way) * 57.3).toFixed(0)} goal ${(D[0].goal * 57.3).toFixed(0)} skew ${(D[0].skew * 57.3).toFixed(0)} free ${D[0].tt.toFixed(1)} hips ${D[0].yawDemand.toFixed(0)} | snow ${D[0].snow.toFixed(0)} ${D[1].snow.toFixed(0)} cuff ${D[0].cuff.toFixed(0)} ${D[1].cuff.toFixed(0)} | edge ${(s.edgeLeft * 57.3).toFixed(0)} ${(s.edgeRight * 57.3).toFixed(0)} load ${(D[0].load / 863).toFixed(2)} ${(D[1].load / 863).toFixed(2)} lean ${(q.bank.angle * 57.3).toFixed(0)} left ${D[0].left.toFixed(1)}`); }
    const m = s.mechanics; let fx = 0, fy = 0, fz = 0; for (const k of m.skis) for (const q of k.contacts) { fx += q.fx; fy += q.fy; fz += q.fz; }
    const v = Math.hypot(s.vx, s.vz), sw = m.sway ?? { x: 0, z: 0, vx: 0, vz: 0 };
    const L = measuredRacingLine(course.gates, course.length), near = L.samples[nearestSample(L, s.x, s.z, indexAtZ(L, s.z - 12), indexAtZ(L, s.z + 12))], gap = (s.x - near.x) * Math.cos(near.heading) - (s.z - near.z) * Math.sin(near.heading), turnTo = Math.atan2(s.vx, s.vz) - near.heading;
    out.push([i * FIXED_DT, s.x, s.z / c, Math.hypot(s.vx, s.vz / c), (fx * s.vz - fz * s.vx) / Math.max(.1, v) / W, Math.hypot(fx, fy, fz) / W, s.edge, s.edgeLeft, s.edgeRight, m.bank.angle, s.pressure, s.slip, s.height, m.trunk.angle, m.skis[0].knee, m.skis[1].knee, s.lateralAcceleration, s.balance,
      (sw.x * s.vz - sw.z * s.vx) / Math.max(.1, v), m.pelvisY - (m.skis[0].y + m.skis[1].y) / 2, fy / W, Math.hypot(s.vx + .909 * sw.vx, (s.vz + .909 * sw.vz) / c), line.steer, line.ahead?.[0] ?? 0, line.brake ? 1 : line.check ? line.check : Math.abs(line.drift ?? 0), s.normalForceLeft, s.normalForceRight, s.x + sw.x, s.heading, gap, turnTo * 57.3, near.curvature * v * v / 9.81, ...((m as any).dbg ?? [0, 0, 0, 0]), m.vy]);
  }
  writeFileSync(`${OUT}-set-${name.replaceAll(":", "_")}.json`, JSON.stringify(out.map(r => r.map(x => +(+x).toFixed(4)))));
  console.log("| " + name, "t", (out.length * FIXED_DT).toFixed(1), s.crashCause ?? "", "missed", missed, "clear of the pole", past.join(" "), "end speed", out.at(-1)![3].toFixed(1), "| later half: mean", (() => { const q = out.slice(out.length >> 1), n = q.length; return `${(q.reduce((a, r) => a + r[21], 0) / n).toFixed(1)} m/s, drift ${(q.reduce((a, r) => a + Math.abs(r[24]), 0) / n * 100).toFixed(0)} %, force ${(q.reduce((a, r) => a + r[5], 0) / n).toFixed(2)} BW, lean ${Math.max(...q.map(r => Math.abs(r[9]))).toFixed(2)}, off the line ${Math.max(...q.map(r => Math.abs(r[29]))).toFixed(2)}`; })());
});
