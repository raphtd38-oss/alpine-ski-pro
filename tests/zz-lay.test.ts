// Probe: lays a course with trial specs, measures its gates as Gilgien 2015 does, and skis it.
import { it } from "vitest";
import { readFileSync, writeFileSync } from "fs";
import { configureMeasuredCourse, courseEdgeDistance, measuredTerrain, terrainHeight } from "../src/game/course";
import { checkGates, setCourse } from "../src/game/course-setter";
import { GATE_SETS, UNBRAKED } from "../src/game/measured-gate-sets";
import { raceSet, raceSetTable } from "../src/game/race-sets";
import { turningPole, turnSide } from "../src/game/gate-geometry";
import { measuredRacingLine } from "../src/game/race-spline";
import { nearestSample, indexAtZ } from "../src/game/racing-line";
import { __plan, raceLineControls } from "../src/game/race-line-driver";
import { crossings } from "./gate-crossings";
import { SimulatedRun, type Player } from "./simulated-player";
import type { Discipline, Gate } from "../src/game/types";
const med = (q: number[]) => { const a = [...q].sort((x, y) => x - y), at = (f: number) => a[Math.min(a.length - 1, Math.floor(f * a.length))] ?? 0; return `${at(.5).toFixed(1)}±${(at(.75) - at(.25)).toFixed(1)}[${at(.1).toFixed(1)}-${at(.9).toFixed(1)}]`; };
export function gateStats(gates: Gate[], c: any) {
  const P = gates.map(g => { const p = turningPole(g); return { x: p.x, z: p.z, y: terrainHeight(p.x, p.z, c), side: turnSide(g) }; });
  const off = P.map((p, i) => { if (!i || i + 1 >= P.length) return 0; const a = P[i - 1], b = P[i + 1], L = Math.hypot(b.x - a.x, b.z - a.z); return -p.side * ((p.x - a.x) * (b.z - a.z) - (p.z - a.z) * (b.x - a.x)) / L; });
  const turns: number[] = []; // one gate per turn: the farthest from its chord
  for (let i = 1; i + 1 < P.length;) { let j = i, best = i; while (j + 1 < P.length - 1 && P[j + 1].side === P[i].side) { j++; if (off[j] > off[best]) best = j; } turns.push(best); i = j + 1; }
  const dist = turns.slice(1).map((k, i) => Math.hypot(P[k].x - P[turns[i]].x, P[k].z - P[turns[i]].z, P[k].y - P[turns[i]].y));
  return { turns, off, text: `${gates.length} gates ${turns.length} turns | gate distance ${med(dist)} | horizontal ${med(turns.map(k => off[k]))} unsigned ${med(turns.map(k => Math.abs(off[k])))}` };
}
const row = (time: number, s: any, course: any, line: any): number[] => {
  const W = 88 * 9.81;
    const m = s.mechanics; let fx = 0, fy = 0, fz = 0; for (const k of m.skis) for (const q of k.contacts) { fx += q.fx; fy += q.fy; fz += q.fz; }
    const v = Math.hypot(s.vx, s.vz), sw = m.sway ?? { x: 0, z: 0, vx: 0, vz: 0 };
    const L = measuredRacingLine(course.gates, course.length), near = L.samples[nearestSample(L, s.x, s.z, indexAtZ(L, s.z - 12), indexAtZ(L, s.z + 12))], gap = (s.x - near.x) * Math.cos(near.heading) - (s.z - near.z) * Math.sin(near.heading), turnTo = Math.atan2(s.vx, s.vz) - near.heading;
    return [time, s.x, s.z, Math.hypot(s.vx, s.vz), (fx * s.vz - fz * s.vx) / Math.max(.1, v) / W, Math.hypot(fx, fy, fz) / W, s.edge, s.edgeLeft, s.edgeRight, m.bank.angle, s.pressure, s.slip, s.height, m.trunk.angle, m.skis[0].knee, m.skis[1].knee, s.lateralAcceleration, s.balance,
      (sw.x * s.vz - sw.z * s.vx) / Math.max(.1, v), m.pelvisY - (m.skis[0].y + m.skis[1].y) / 2, fy / W, Math.hypot(s.vx + .909 * sw.vx, (s.vz + .909 * sw.vz) ), line.steer, line.ahead?.[0] ?? 0, line.brake ? 1 : (line.check ?? 0), s.normalForceLeft, s.normalForceRight, s.x + sw.x, s.heading, gap, turnTo * 57.3, near.curvature * v * v / 9.81, ...((m as any).dbg ?? [0, 0, 0, 0]), m.vy, terrainHeight(s.x, s.z, course)];
};
it("lay", async () => {
  (globalThis as any).fetch = async (u: URL) => { const b = readFileSync(u); return { ok: true, arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), json: async () => JSON.parse(b.toString()) }; };
  const d = process.env.D as Discipline, c = await configureMeasuredCourse(new URL("../public/terrain/", import.meta.url), d), terrain = measuredTerrain(c)!;
  const more = JSON.parse(process.env.SPEC ?? "{}"), free = process.env.FREE === "no" ? {} : JSON.parse(process.env.FREE ?? "{}"), spec = { ...GATE_SETS[d], ...more };
  if (process.env.STEPS) (globalThis as any).SETTER_DEBUG = (w: string, g: Gate[]) => console.log(`| ${w}: ${gateStats(g, c).text}`);
  if (process.env.FROM !== "game") c.gates = process.env.FROM ? raceSet(d, JSON.parse(readFileSync(process.env.FROM, "utf8"))) : setCourse(terrain, c.corridor, process.env.FREE === "no" ? spec : { ...spec, freeRun: { ...UNBRAKED[d], ...free } });
  if (process.env.OUT) writeFileSync(process.env.OUT, raceSetTable(c.gates));
  const st = gateStats(c.gates, c), line = measuredRacingLine(c.gates, c.length), k = line.samples.map(q => Math.abs(q.curvature)).sort((a, b) => a - b);
  let heading = 0; const at = crossings(c.gates, c.length), nets = Math.max(...line.samples.map(q => courseEdgeDistance(q.x, q.z, c)));
  let rule = "ok"; try { checkGates(c.gates, terrain, c.corridor, { ...spec, gates: c.gates.length }); } catch (e) { rule = String(e).slice(0, 90); }
  console.log(`| ${d} ${st.text} | line ${line.samples.at(-1)!.s.toFixed(0)} m, R least ${(1 / k.at(-1)!).toFixed(1)} 95% ${(1 / k[Math.floor(.95 * k.length)]).toFixed(1)} | askew most ${(57.3 * Math.max(...at.map(q => Math.abs(q.askew)))).toFixed(0)} own least ${Math.min(...at.filter((_, i) => c.gates[i].turning).map(q => q.own)).toFixed(2)} net ${nets.toFixed(1)} | ${rule}`);
  if (process.env.LIST) console.log(st.turns.map(k => `| ${k + 1}:${st.off[k].toFixed(1)}`).join(" "));
  const who: [string, Omit<Player, "seed">, number][] = [["racer", { device: "racer", reaction: 0, error: 0 }, 1], ["keys.20", { device: "keys", reaction: .2, error: .05, timing: .05, noBrake: true }, +(process.env.SEEDS ?? 3)], ["keys.28", { device: "keys", reaction: .28, error: .05, timing: .08, noBrake: true }, +(process.env.SEEDS ?? 3)], ["mouse", { device: "mouse", reaction: .2, error: .05, noBrake: true }, 2]];
  for (const [name, p, n] of who.slice(0, +(process.env.WHO ?? 4))) for (let seed = 1; seed <= n; seed++) {
    const run = new SimulatedRun(d, { ...p, ...(process.env.EARLY ? { early: +process.env.EARLY } : {}), seed: 100 + seed }); let lean = 0, t = 0, brake = 0, F = 0; const missed: number[] = [], out: number[][] = [], plans: any[] = [], views: number[][] = [];
    if (process.env.YAW) { const [a, b] = process.env.YAW.split("-").map(Number); let n = 0; (globalThis as any).YAWDBG = (i: number, q: any) => { if (t / 120 < a || t / 120 >= b) return; n++; if (Math.floor(n / 2) % 18 !== 0) return; console.log(`| ${(t / 120).toFixed(2)} ${i} edge ${(q.edge * 57.3).toFixed(0)} load ${q.load.toFixed(0)} slip ${(q.slip * 57.3).toFixed(1)} sep ${(q.sep * 57.3).toFixed(1)} rate ${(q.rate * 57.3).toFixed(0)} | moment ${q.yaw.toFixed(0)} hip ${q.hip.toFixed(0)} hold ${q.hold.toFixed(0)} snow ${(q.yaw - q.hip - q.hold).toFixed(0)} damp ${q.damp.toFixed(0)} | steering ${q.steer.toFixed(0)} skew ${(q.skew * 57.3).toFixed(0)} goal ${(q.goal * 57.3).toFixed(0)} left ${q.left.toFixed(2)} cuff ${q.cuff.toFixed(0)} | bend ${(q.bend * 100).toFixed(1)} of ${(q.touch * 100).toFixed(1)} cm`); }; }
    if (process.env.EDGES) { const [a, b] = process.env.EDGES.split("-").map(Number); let n = 0; (globalThis as any).EDGEDBG = (i: number, q: any) => { if (t / 120 < a || t / 120 >= b) return; n++; if (Math.floor(n / 2) % 24 !== 0) return; console.log(`| ${(t / 120).toFixed(2)} ${i} goal ${(q.goal * 57.3).toFixed(0)} eased ${(q.eased * 57.3).toFixed(0)} compression ${q.compression.toFixed(2)} guard ${q.guard.toFixed(2)} slide ${(q.slide * 57.3).toFixed(1)}° | roll ${(q.roll * 57.3).toFixed(0)} neutral ${(q.neutral * 57.3).toFixed(0)} load ${q.load.toFixed(0)} ready ${q.ready.toFixed(2)} authority ${q.authority.toFixed(2)}`); }; }
    while (run.running) { const line = process.env.TRACE === name ? raceLineControls(run.state, c, run.race.nextGate) : null; run.step(); if (line) { out.push(row(t / 120, run.state, c, line)); views.push([t / 120, run.state.z, line.steer, line.check ?? 0, line.brake ? 1 : 0, ...__plan(c, run.state)]); if (process.env.PLAN) { const [a, b] = process.env.PLAN.split("-").map(Number); if (t / 120 >= a && t / 120 <= b && t % 5 === 0) { const m = (run.state as any).mechanics; plans.push({ t: t / 120, d: .92 * Math.sin(m.bank.angle), rate: m.bank.speed, high: m.pelvisY - (m.skis[0].y + m.skis[1].y) / 2, arcs: line.ahead, plan: m.plan }); } } } const m = (run.state as any).mechanics; lean = Math.max(lean, Math.abs(m.bank.angle)); t++; F += (run.state.normalForceLeft + run.state.normalForceRight); }
    if (plans.length) writeFileSync("/tmp/claude-0/s/390654887040/scratchpad/real/lay/plans.json", JSON.stringify(plans));
    if (out.length) writeFileSync(`${process.env.OUT ?? "/tmp/claude-0/s/390654887040/scratchpad/real/lay/t"}-${name}-${seed}.trace.json`, JSON.stringify(out.map(r => r.map(x => +(+x).toFixed(4))))); if (views.length) writeFileSync(`${process.env.OUT}-${name}-${seed}.plan.json`, JSON.stringify(views.map(q => q.map(x => +(+x).toFixed(4)))));
    run.race.gateStatus.forEach((g, i) => { if (g === "missed") missed.push(i + 1); });
    if (process.env.MARGINS) { const q = run.margins.filter(x => Number.isFinite(x)).sort((a, b) => a - b), at = (f: number) => q[Math.floor(f * (q.length - 1))].toFixed(2); console.log(`| margins ${name} ${seed}: 5% ${at(.05)} 25% ${at(.25)} 50% ${at(.5)} 75% ${at(.75)} 95% ${at(.95)} | missed ${missed.map(i => `${i}:${run.margins[i - 1]?.toFixed(2)}`).join(" ")}`); }
    console.log(`|   ${d} ${name} ${run.race.phase} ${run.state.crashCause ?? ""} t ${(t / 120).toFixed(1)} s, passed ${run.race.gateStatus.filter(g => g === "passed").length}/${c.gates.length} missed [${missed.join(",")}] mean ${(run.speeds.reduce((a, b) => a + b, 0) / run.speeds.length).toFixed(0)} top ${(run.top * 3.6).toFixed(0)} km/h, lean ${(lean * 57.3).toFixed(0)}, nearest pole ${Math.min(...run.margins.filter(Number.isFinite)).toFixed(2)}`);
  }
}, 600000);
