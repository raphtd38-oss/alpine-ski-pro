// Probe: what the racing line asks for on a regular set.
import { it, vi } from "vitest";
import { raceSet } from "../src/game/race-sets";
import { measuredRacingLine, measuredRacingPath } from "../src/game/race-spline";
import type { Discipline } from "../src/game/types";
let slope = .3;
vi.mock("../src/game/course", async (orig) => ({ ...(await orig() as any), terrainHeight: (_x: number, z: number) => -slope * z, gradient: () => [0, -slope] }));
const SETS: Record<string, [Discipline, number, number, number, number, number]> = {
  SLa: ["SL", 10, 3, 19, 11.5, 4.5], SLb: ["SL", 13, 5, 19, 11.5, 4.5], GS: ["GS", 26.24, 7.47, 17.8, 17.75, 6], SG: ["SG", 49.48, 12.39, 16.6, 23.82, 7], DH: ["DH", 79.1, 28.96, 13.6, 25.61, 9],
};
it("line", () => {
  for (const name of (process.env.D ?? "SLa").split(",")) {
    const [d, l, h, deg, , w] = SETS[name]; slope = Math.tan(deg * Math.PI / 180); const c = Math.cos(deg * Math.PI / 180), dz = Math.sqrt(l * l - h * h) * c, rows: number[][] = [], N = 12;
    for (let i = 0; i < N; i++) { const sg = i % 2 ? -1 : 1, pole = sg * h / 2; rows.push([pole + sg * w / 2, 30 + dz * (i + 1), w, 0, -sg, 1, 0]); }
    const L = measuredRacingLine(raceSet(d, rows) as any, 30 + dz * (N + 1.5));
    const from = rows[6][1], to = rows[8][1], part = L.samples.filter(q => q.z >= from && q.z <= to), k = part.map(q => Math.abs((q as any).curvature));
    const at = (z: number) => L.samples.reduce((a, b) => Math.abs(b.z - z) < Math.abs(a.z - z) ? b : a);
    console.log(name, "keys", Object.keys(part[0]).join(","), "swing", (Math.max(...part.map(q => q.x)) - Math.min(...part.map(q => q.x))).toFixed(2), "x at gates", [6, 7, 8].map(i => at(rows[i][1]).x.toFixed(2)).join(" "), "poles", [6, 7, 8].map(i => (rows[i][0] + rows[i][4] * w / 2).toFixed(2)).join(" "),
      "kmax", Math.max(...k).toFixed(3), "R", (1 / Math.max(...k)).toFixed(2), "length of a turn", ((at(to).s - at(from).s) / 2).toFixed(2), "heading most", (Math.max(...part.map(q => Math.abs(q.heading))) * 57.3).toFixed(1),
      "\ncurvature along", part.filter((_, i) => i % Math.max(1, Math.round(part.length / 36)) === 0).map(q => (q as any).curvature.toFixed(2)).join(" "));
  }
});
