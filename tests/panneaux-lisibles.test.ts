import { expect, it } from "vitest";
import { readFileSync } from "fs";
import * as pc from "playcanvas";
import { configureMeasuredCourse } from "../src/game/course";
import { RealisticSuperGGate } from "../src/render/realistic-gates";

(globalThis as { fetch: unknown }).fetch = async (u: URL) => { const b = readFileSync(u);
  return { ok: true, arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), json: async () => JSON.parse(b.toString()) }; };

// The racer comes from uphill: the name on a panel must read from left to right
// for them, on the pair of poles to their left as on the one to their right.
it("prints every gate panel the right way round for the racer", async () => {
  const canvas = { width: 1, height: 1, addEventListener() {}, removeEventListener() {} } as unknown as HTMLCanvasElement;
  const app = new pc.AppBase(canvas), options = new pc.AppOptions(), device = new pc.NullGraphicsDevice(canvas);
  options.graphicsDevice = device; options.componentSystems = [pc.RenderComponentSystem]; app.init(options);
  const material = new pc.StandardMaterial(), mirrored: string[] = []; let seen = 0;
  for (const d of ["GS", "SG", "DH"] as const) {
    const course = await configureMeasuredCourse(new URL("../public/terrain/", import.meta.url), d);
    for (const gate of course.gates) {
      const rig = new RealisticSuperGGate(device, app.root, course, gate, material, material, material, "low");
      for (const panel of rig.entity.find(n => n.name === "Gate textile flag") as pc.Entity[]) {
        const mesh = panel.render!.meshInstances[0].mesh!, at: number[] = [], uv: number[] = [];
        mesh.getPositions(at); mesh.getUvs(0, uv);
        const edge = (u: number) => { const i = uv.findIndex((v, k) => k % 2 === 0 && Math.abs(v - u) < 1e-6) / 2;
          return panel.getWorldTransform().transformPoint(new pc.Vec3(at[i * 3], at[i * 3 + 1], at[i * 3 + 2])); };
        const from = edge(0), to = edge(1), heading = gate.heading ?? 0;
        // Facing down the gate, the right hand is (-cos, sin) of its heading.
        const right = -(to.x - from.x) * Math.cos(heading) + (to.z - from.z) * Math.sin(heading);
        seen++; if (right < .3) mirrored.push(`${d} gate ${gate.id + 1}`);
      }
    }
  }
  expect(seen).toBeGreaterThan(200);
  expect(mirrored, "panels whose name reads backwards").toEqual([]);
});
