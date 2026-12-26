import { test } from "vitest";
import { biarcLine, carvedLine } from "../src/game/racing-line";
test("line", () => {
  const pts = [{ x: 0, z: 0 }, ...Array.from({ length: 8 }, (_, i) => ({ x: (i % 2 ? 1 : -1) * 4.5, z: 30 + 25.2 * i })), { x: 0, z: 240 }];
  const b = biarcLine(pts);
  for (const [roll, early] of [[.3, 0], [.5, 0], [.6, .06], [.8, .09], [1, 0]]) {
    const t0 = performance.now(), l = carvedLine(pts, { roll, early }), ms = performance.now() - t0, a = l.knots[4], c = l.knots[5];
    const miss = Math.max(...pts.map((p, i) => Math.hypot(p.x - l.samples[l.knots[i]].x, p.z - l.samples[l.knots[i]].z)));
    const k: string[] = []; for (let i = 0; i <= 10; i++) k.push(l.samples[Math.round(a + (c - a) * i / 10)].curvature.toFixed(4));
    const mid = l.samples.slice(l.knots[3], l.knots[6]);
    console.log(`| roll ${roll} early ${early}: ${ms.toFixed(1)} ms miss ${miss.toExponential(1)} most bend ${Math.max(...mid.map(q => Math.abs(q.curvature))).toFixed(4)} (biarc ${Math.abs(b.samples[b.knots[4]].curvature).toFixed(4)}) swing ${(Math.max(...mid.map(q => q.x)) - Math.min(...mid.map(q => q.x))).toFixed(2)} | ${k.join(" ")}`);
  }
});
