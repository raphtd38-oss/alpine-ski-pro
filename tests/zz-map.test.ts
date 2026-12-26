import { it, vi } from "vitest";
import { appendFileSync } from "node:fs";
import { EQUIPMENT } from "../src/game/course";
import { initialState, FIXED_DT, stepPhysics } from "../src/game/physics";
import { raceSet } from "../src/game/race-sets";
import { raceLineControls } from "../src/game/race-line-driver";
import { measuredRacingLine } from "../src/game/race-spline";
import { nearestSample, indexAtZ } from "../src/game/racing-line";
import type { Discipline } from "../src/game/types";
let slope = .3;
vi.mock("../src/game/course", async (orig) => ({ ...(await orig() as any), terrainHeight: (_x: number, z: number) => -slope * z, gradient: () => [0, -slope] }));
/** Map of the regular sets a racer can hold: D, SLOPES, DIST, OFF (comma lists), V start speed, N gates. One line of json per set, into OUT. */
const list = (k: string, or: string) => (process.env[k] ?? or).split(",").map(Number), D = (process.env.D ?? "SL") as Discipline, N = +(process.env.N ?? 16);
it("map", { timeout: 600000 }, () => {
  for (const deg of list("SLOPES", "21")) for (const l of list("DIST", "10")) for (const h of list("OFF", "3")) {
    const w = { SL: 4.5, GS: 6, SG: 7, DH: 9 }[D]; slope = Math.tan(deg * Math.PI / 180);
    const c = Math.cos(deg * Math.PI / 180), dz = Math.sqrt(l * l - h * h) * c, rows: number[][] = [];
    for (let i = 0; i < N; i++) { const sg = i % 2 ? -1 : 1, k = [.6][i] ?? 1, pole = sg * h / 2 * k; rows.push([pole + sg * w / 2, 30 + dz * (i + 1), w, 0, -sg, 1, 0]); }
    const course: any = { id: D, length: 30 + dz * (N + 1.5), width: 1e4, gates: raceSet(D, rows) }, s: any = initialState(), line = measuredRacingLine(course.gates, course.length);
    const st = line.samples[indexAtZ(line, 30 - .2 * dz)], V = +(process.env.V ?? 11); s.x = st.x; s.z = st.z; s.heading = s.skiYawLeft = s.skiYawRight = st.heading; s.vx = V * Math.sin(st.heading); s.vz = V * c * Math.cos(st.heading); let gate = 0, missed = 0, off = 0, n = 0, v = 0, drift = 0, brake = 0, force = 0, t0 = 0, v1 = 0, lean = 0; const clear: number[] = [], spread: number[] = [0];
    let i = 0;
    for (; i < 120 * 90 && s.z < rows[N - 1][1] + 1 && !s.crashCause; i++) {
      const oz = s.z, ox = s.x, input = raceLineControls(s, course, Math.min(gate, N - 1));
      stepPhysics(s, input, EQUIPMENT[D], course, FIXED_DT, 1, .3, 0, D);
      if (gate < N && s.z >= rows[gate][1]) { const t = (rows[gate][1] - oz) / (s.z - oz), x = ox + t * (s.x - ox), sg = -rows[gate][4], pole = rows[gate][0] - sg * w / 2, m = sg * (x - pole); if (m < 0 || m > w) missed++; clear.push(m); gate++; if (gate === 5) t0 = i; }
      if (gate >= 5) { const near = line.samples[nearestSample(line, s.x, s.z, indexAtZ(line, s.z - 12), indexAtZ(line, s.z + 12))]; n++; const u = Math.hypot(s.vx, s.vz / c); v += u; v1 = u; off = Math.max(off, Math.hypot(s.x - near.x, s.z - near.z)); drift += (input.check ?? 0); brake += input.brake ? 1 : 0; force += s.pressure; if (s.height <= 0) { const w = Math.abs(s.skiYawLeft - s.skiYawRight) * 57.3; spread.push(w); } lean = Math.max(lean, Math.abs(s.mechanics.bank.angle)); }
    }
    const row = { D, deg, l, h, missed: missed + (N - gate), crash: s.crashCause ?? "", v: +(v / n).toFixed(1), end: +v1.toFixed(1), drift: +(drift / n).toFixed(2), brake: +(brake / n).toFixed(2), off: +off.toFixed(2), turn: +((i - t0) * FIXED_DT / Math.max(1, gate - 5)).toFixed(2), lean: Math.round(lean * 57.3), sp: +spread.sort((a, b) => a - b)[Math.floor(.95 * (spread.length - 1))].toFixed(1), clear: +Math.min(...clear.slice(4)).toFixed(2) };
    appendFileSync(process.env.OUT!, JSON.stringify(row) + "\n");
  }
});
