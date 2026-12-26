import { it, vi } from "vitest";
import { raceSet } from "../src/game/race-sets";
import { __plan } from "../src/game/race-line-driver";
import { measuredRacingLine } from "../src/game/race-spline";
import type { Discipline } from "../src/game/types";
let slope = .3;
vi.mock("../src/game/course", async (orig) => ({ ...(await orig() as any), terrainHeight: (_x: number, z: number) => -slope * z, gradient: () => [0, -slope] }));
/** Planned speeds along the line of regular sets: SETS=GS:25.7:8.1:25:17.2,… */
it("plan", () => {
  for (const name of (process.env.SETS ?? "GS:25.7:8.1:25:17.2").split(",")) {
    const [d, l, h, deg, v0] = name.split(":").map((x, i) => i ? +x : x) as [Discipline, number, number, number, number], w = { SL: 4.5, GS: 6, SG: 7, DH: 9 }[d], N = 18;
    slope = Math.tan(deg * Math.PI / 180);
    const c = Math.cos(deg * Math.PI / 180), dz = Math.sqrt(l * l - h * h) * c, rows: number[][] = [];
    for (let i = 0; i < N; i++) { const sg = i % 2 ? -1 : 1, k = [.6][i] ?? 1, pole = sg * h / 2 * k; rows.push([pole + sg * w / 2, 30 + dz * (i + 1), w, 0, -sg, 1, 0]); }
    const course: any = { id: d, length: 30 + dz * (N + 1.5), width: 1e4, gates: raceSet(d, rows) }, line = measuredRacingLine(course.gates, course.length);
    const from = +(process.env.FROM ?? 0), to = +(process.env.TO ?? 1e9), step = +(process.env.STEP ?? 4), out: string[] = [];
    let last = -1e9;
    for (const p of line.samples) { if (p.s < from || p.s > to || p.s < last + step) continue; last = p.s; const q = __plan(course, { x: p.x, z: p.z, vx: Math.sin(p.heading) * v0 * c, vz: Math.cos(p.heading) * v0 * c } as any) as number[]; out.push(`${p.s.toFixed(0)}: ${q[2].toFixed(1)}/${q[3].toFixed(1)} R${q[4] ? (1 / q[4]).toFixed(0) : "-"} fall ${q[5].toFixed(1)} net ${q[6].toFixed(1)} turn ${q[7]}`); }
    console.log("| " + name + "\n| " + out.join("\n| "));
  }
});
