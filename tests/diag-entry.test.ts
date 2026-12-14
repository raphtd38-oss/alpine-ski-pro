// Diagnostic bench (docs/JALON3_PHYSIQUE.md, « Virage pivoté »). Runs only with DIAG=1.
// Turn entry from a carve the other way: carve at -steer for 1 s, then the
// new turn at +steer, with or without braking; lateral acceleration and skid
// angle over the first 0.6 s of the new turn.
import { writeFileSync } from "fs";
import { it, vi } from "vitest";
import { tmpdir } from "os";
import { join } from "path";
import { EQUIPMENT } from "../src/game/course";
import { initialState, FIXED_DT, stepPhysics } from "../src/game/physics";
vi.mock("../src/game/course", async (orig) => {
  const real: any = await orig();
  return { ...real, terrainHeight: () => 0, gradient: () => [0, 0] };
});
const DEG = 180 / Math.PI, wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
it.runIf(process.env.DIAG === "1")("entry", () => {
  const out: string[] = [];
  for (const [d, v0] of [["SL", 7], ["SL", 9], ["GS", 14], ["DH", 16]] as any) for (const brake of [false, true]) {
    const course: any = { id: d, length: 1e5, width: 1e4, gates: [] };
    const s: any = initialState(); s.z = 10; s.vz = v0;
    const row: string[] = [];
    for (let i = 0; i < 300; i++) {
      const st = i < 60 ? 0 : i < 180 ? -.97 : .97;
      stepPhysics(s, { steer: st, tuck: false, brake: i >= 180 && brake, jump: false }, EQUIPMENT[d as "SL"], course, FIXED_DT, 1, .3, 0, d);
      const q = v0 / Math.hypot(s.vx, s.vz); s.vx *= q; s.vz *= q;
      if (i >= 180 && (i - 180) % 6 === 0 && i < 252) row.push(`${(s.lateralAcceleration / 9.81).toFixed(2)}/${(wrap(s.heading - Math.atan2(s.vx, s.vz)) * DEG).toFixed(0)}`);
    }
    out.push(`${d}${v0} ${brake ? "B" : "-"}  ${row.join(" ")}`);
  }
  writeFileSync(process.env.OUT ?? join(tmpdir(), "entry.txt"), out.join("\n") + "\n");
});
