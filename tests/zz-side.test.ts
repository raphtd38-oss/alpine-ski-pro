// Probe: what each gate asks: side, side slope across the line, slope along, radius of the arcs, room to the line.
import { it } from "vitest";
import { readFileSync } from "fs";
import { configureMeasuredCourse, gradient } from "../src/game/course";
import { raceSet } from "../src/game/race-sets";
import { turningPole, turnSide } from "../src/game/gate-geometry";
import { measuredRacingLine, measuredRacingPath } from "../src/game/race-spline";
import { biarcLine, nearestSample } from "../src/game/racing-line";
import type { Discipline } from "../src/game/types";
it("side", async () => {
  (globalThis as any).fetch = async (u: URL) => { const b = readFileSync(u); return { ok: true, arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), json: async () => JSON.parse(b.toString()) }; };
  const d = process.env.D as Discipline, c = await configureMeasuredCourse(new URL("../public/terrain/", import.meta.url), d);
  if (process.env.FROM !== "game") c.gates = raceSet(d, JSON.parse(readFileSync(process.env.FROM!, "utf8")));
  const L = measuredRacingLine(c.gates, c.length), B = biarcLine(measuredRacingPath(c.gates, c.length)), P = c.gates.map(g => turningPole(g)), out: string[] = [];
  for (let i = 1; i + 1 < c.gates.length; i++) {
    const g = c.gates[i], side = turnSide(g), a = P[i - 1], b = P[i + 1], len = Math.hypot(b.x - a.x, b.z - a.z), n = nearestSample(L, P[i].x, P[i].z), s = L.samples[n].s, h = L.samples[n].heading;
    const off = -side * ((P[i].x - a.x) * (b.z - a.z) - (P[i].z - a.z) * (b.x - a.x)) / len, before = Math.hypot(P[i].x - a.x, P[i].z - a.z), after = Math.hypot(b.x - P[i].x, b.z - P[i].z);
    const [gx, gz] = gradient(P[i].x, P[i].z, c), across = -side * (gx * Math.cos(h) - gz * Math.sin(h)), along = -(gx * Math.sin(h) + gz * Math.cos(h));
    let tight = 0, arcs = 0; for (const q of L.samples) if (Math.abs(q.s - s) < before * .5) tight = Math.max(tight, Math.abs(q.curvature));
    const nb = nearestSample(B, P[i].x, P[i].z), sb = B.samples[nb].s; for (const q of B.samples) if (q.s > sb - before / 2 && q.s < sb + after / 2) arcs = Math.max(arcs, Math.abs(q.curvature));
    out.push(`${i + 1}${g.turning ? "" : "*"} ${side > 0 ? "+" : "-"} z ${P[i].z.toFixed(0)} off ${off.toFixed(1)} before ${before.toFixed(1)} | slope ${(Math.atan(Math.hypot(gx, gz)) * 57.3).toFixed(0)}° down ${(Math.atan(along) * 57.3).toFixed(0)}° helps ${(across * 100).toFixed(0)} % | R arcs ${(1 / Math.max(.001, arcs)).toFixed(1)} line ${(1 / Math.max(.001, tight)).toFixed(1)}`);
  }
  for (const l of out) console.log(`| ${l}`);
}, 100000);
