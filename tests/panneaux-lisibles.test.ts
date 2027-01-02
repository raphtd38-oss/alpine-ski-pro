import { expect, it } from "vitest";
import { readFileSync } from "fs";
import * as pc from "playcanvas";
import { configureMeasuredCourse } from "../src/game/course";
import { RealisticSuperGGate } from "../src/render/realistic-gates";

(globalThis as { fetch: unknown }).fetch = async (u: URL) => { const b = readFileSync(u);
  return { ok: true, arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), json: async () => JSON.parse(b.toString()) }; };

// The racer comes from uphill, and the cameras of the television look up at them: the name on a panel must read from left
// to right for both, on the pair of poles to the left as on the one to the right.
it("prints every gate panel the right way round for the racer, and for who looks from below", async () => {
  const canvas = { width: 1, height: 1, addEventListener() {}, removeEventListener() {} } as unknown as HTMLCanvasElement;
  const app = new pc.AppBase(canvas), options = new pc.AppOptions(), device = new pc.NullGraphicsDevice(canvas);
  options.graphicsDevice = device; options.componentSystems = [pc.RenderComponentSystem]; app.init(options);
  const material = new pc.StandardMaterial(), mirrored: string[] = [], bare: string[] = [], backwards = new Set<string>(), dark = new Set<string>(); let seen = 0;
  for (const d of ["GS", "SG", "DH"] as const) {
    const course = await configureMeasuredCourse(new URL("../public/terrain/", import.meta.url), d);
    for (const gate of course.gates) {
      const rig = new RealisticSuperGGate(device, app.root, course, gate, material, material, material, "low");
      for (const panel of rig.entity.find(n => n.name === "Gate textile flag") as pc.Entity[]) {
        const mesh = panel.render!.meshInstances[0].mesh!, at: number[] = [], uv: number[] = [], normals: number[] = [], index: number[] = [];
        mesh.getPositions(at); mesh.getUvs(0, uv); mesh.getNormals(normals); mesh.getIndices(index);
        const edge = (u: number) => { const i = uv.findIndex((v, k) => k % 2 === 0 && Math.abs(v - u) < 1e-6) / 2;
          return panel.getWorldTransform().transformPoint(new pc.Vec3(at[i * 3], at[i * 3 + 1], at[i * 3 + 2])); };
        const from = edge(0), to = edge(1), heading = gate.heading ?? 0;
        // Facing down the gate, the right hand is (-cos, sin) of its heading.
        const right = -(to.x - from.x) * Math.cos(heading) + (to.z - from.z) * Math.sin(heading);
        seen++; if (right < .3) mirrored.push(`${d} gate ${gate.id + 1}`);
        // Each triangle of the cloth shows its print to one side only: there, its columns go to the right of who reads.
        const corner = (i: number, from: readonly number[], n: number) => Array.from({ length: n }, (_, k) => from[i * n + k]), sides = { above: 0, below: 0 };
        for (let t = 0; t < index.length; t += 3) {
          const [a, b, c] = [0, 1, 2].map(k => corner(index[t + k], at, 3)), [ua, ub, uc] = [0, 1, 2].map(k => corner(index[t + k], uv, 2));
          const e = b.map((v, k) => v - a[k]), f = c.map((v, k) => v - a[k]), way = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]];
          if (Math.abs(way[2]) < .9 * Math.hypot(...way) || ua[0] === ub[0] && ub[0] === uc[0]) continue;
          // Who faces it has his right hand along `up` x its normal. Along a row of the cloth the print goes that way, and it has its top, v = 0, at the top.
          const points = [[a, ua], [b, ub], [c, uc]], pair = (same: number) => [[0, 1], [0, 2], [1, 2]].map(q => q.map(k => points[k])).find(([p, q]) => Math.abs(p[1][same] - q[1][same]) < 1e-6)!;
          const [p, q] = pair(1), [low, high] = pair(0), rightward = ((q[0][0] - p[0][0]) * way[2] - (q[0][2] - p[0][2]) * way[0]) * (q[1][0] - p[1][0]);
          if (rightward <= 0 || (high[0][1] - low[0][1]) * (high[1][1] - low[1][1]) >= 0) backwards.add(`${d} gate ${gate.id + 1}`);
          if (corner(index[t], normals, 3)[2] * way[2] <= 0) dark.add(`${d} gate ${gate.id + 1}`);
          sides[way[2] < 0 ? "above" : "below"]++;
        }
        if (!sides.above || sides.above !== sides.below) bare.push(`${d} gate ${gate.id + 1}: ${sides.above} and ${sides.below}`);
      }
    }
  }
  expect(seen).toBeGreaterThan(200);
  expect(mirrored, "panels whose name reads backwards").toEqual([]);
  expect([...backwards], "panels with a side whose name reads backwards").toEqual([]);
  expect([...dark], "panels lit from behind").toEqual([]);
  expect(bare, "panels that are not printed on both sides").toEqual([]);
});
