import { describe, expect, it } from "vitest";
import { readGlb } from "../scripts/read_glb.mjs";
import { EQUIPMENT } from "../src/game/course";
import { ALPINE_START_GATE } from "../src/game/start-gate";
import { physioPass, START_STAFF } from "../src/render/start-human-actors";
import { placed, RACK, rackSkis, skiShape } from "../src/render/start-objects";
import { START_HOUSE_DIMENSIONS } from "../src/render/worldcup-start-compound";

type V3 = readonly [number, number, number];
const { g, rows, size } = readGlb("public/assets/start/hut.glb");
/** The groups of the file: corners in metres on their own axes, their place on the painted sheet, and triangles. */
const file = new Map<string, { v: V3[]; uv: number[][]; f: number[]; material: string }>(g.nodes.map((node: { name: string; mesh: number; scale?: V3; translation?: V3 }) => {
  const { attributes: a, indices, material } = g.meshes[node.mesh].primitives[0], packed = g.accessors[a.POSITION].componentType === 5123;
  return [node.name, { v: rows(a.POSITION).map((p: number[]) => packed ? p.map((x, k) => x / 65535 * node.scale![k] + node.translation![k]) : p), uv: rows(a.TEXCOORD_0).map((p: number[]) => p.map(x => g.accessors[a.TEXCOORD_0].componentType === 5123 ? x / 65535 : x)), f: rows(indices).flat(), material: g.materials[material].name }];
}));
const of = (name: string) => file.get(name)!.v;
const span = (v: V3[], k: number) => [Math.min(...v.map(p => p[k])), Math.max(...v.map(p => p[k]))];
/** What a skier or somebody of the staff could walk into, all heights included. */
const inside = ["set", "poles", "slalom poles"];

describe("the objects of the start house (docs/CABANE_DEPART.md)", () => {
  it("hold a budget of download and of triangles", () => {
    expect([...file.keys()].sort()).toEqual(["binding", "gate", "helmet", "poles", "roofcam", "set", "shade", "slalom poles", "visor", "wand"]);
    expect(size).toBeLessThan(2.6e6);
    const triangles = (name: string) => file.get(name)!.f.length / 3;
    expect(triangles("set")).toBeLessThan(35000);
    expect(triangles("gate") + triangles("wand")).toBeLessThan(2500);
    expect(triangles("binding")).toBeLessThan(700);
    for (const [name, { v, f }] of file) expect(Math.max(...f), name).toBeLessThan(v.length);
  });

  it("every face has its own place on the painted sheet", () => {
    // A face without any would show the colour of something else: cuffs and collars were full of splinters of wood.
    let lost = 0, whole = 0;
    for (const [name, { v, uv, f, material }] of file) if (material === "hut") for (let k = 0; k < f.length; k += 3) {
      const [a, b, c] = [f[k], f[k + 1], f[k + 2]], e = v[b].map((x, i) => x - v[a][i]), h = v[c].map((x, i) => x - v[a][i]);
      const real = Math.hypot(e[1] * h[2] - e[2] * h[1], e[2] * h[0] - e[0] * h[2], e[0] * h[1] - e[1] * h[0]) / 2;
      const drawn = Math.abs((uv[b][0] - uv[a][0]) * (uv[c][1] - uv[a][1]) - (uv[b][1] - uv[a][1]) * (uv[c][0] - uv[a][0])) / 2 * 2048 ** 2;
      whole += real; if (real > 1e-6 && drawn < real * 30 ** 2) { lost += real; expect(real, name).toBeLessThan(2e-4); }
    }
    expect(whole).toBeGreaterThan(20);
    expect(lost).toBeLessThan(1e-3);
  });

  it("the wand drawn is the one of the physics, inside the rules it follows", () => {
    const { wandLength, height, postX } = ALPINE_START_GATE, [tip, root] = span(of("wand"), 0), [low, high] = span(of("wand"), 1);
    // The arm runs from its hinge towards the racer, level, as long as the one that is timed.
    expect(-tip).toBeCloseTo(wandLength, 2);
    expect(Math.max(-low, high)).toBeLessThan(.06);
    expect(-tip).toBeGreaterThanOrEqual(.5); expect(-tip).toBeLessThanOrEqual(.8);
    expect(height).toBeGreaterThanOrEqual(.35); expect(height).toBeLessThanOrEqual(.5);
    // Its post stands beyond the hinge, never on the side the racer comes through.
    const gate = of("gate"), post = gate.filter(p => p[1] > .02 && p[1] < .32);
    expect(span(post, 0)[0]).toBeGreaterThan(.03); expect(span(gate, 0)[0]).toBeGreaterThan(-.03);
    expect(root).toBeLessThan(span(gate, 0)[1]);
    expect(span(gate, 1)[1]).toBeGreaterThan(height); expect(span(gate, 1)[1]).toBeLessThan(height + .12);
    expect(postX).toBeGreaterThan(.6);
  });

  it("nothing goes through the walls or the floor, nor stands in the way of the racer", () => {
    const { halfWidth, backZ, frontZ } = START_HOUSE_DIMENSIONS;
    for (const name of inside) for (const [x, y, z] of of(name)) {
      expect(Math.abs(x), name).toBeLessThan(halfWidth - .04);
      expect(z, name).toBeGreaterThan(backZ + .05); expect(z, name).toBeLessThan(frontZ);
      expect(y, name).toBeGreaterThan(name === "set" ? -.006 : -.06);
      expect(y, name).toBeLessThan(2.6);
      // The lane between the door posts, and the aisle behind the racer.
      expect(Math.abs(x), name).toBeGreaterThan(1.13);
    }
  });

  it("the staff stand and walk clear of the furniture", () => {
    const solid = inside.flatMap(of).filter(p => p[1] > .05 && p[1] < 1.9), near = (x: number, z: number) => Math.min(...solid.map(p => Math.hypot(p[0] - x, p[2] - z)));
    for (const { who, x, z } of START_STAFF) expect(near(x, z), who).toBeGreaterThan(.25);
    for (let phase = -12; phase < 0; phase += .1) { const pass = physioPass(phase); if (pass) expect(near(pass.x, pass.z), `physio at ${pass.x}`).toBeGreaterThan(.25); }
  });

  describe.each(["SL", "GS", "SG", "DH"] as const)("the rack in %s", id => {
    const e = EQUIPMENT[id], shape = skiShape(e), pairs = rackSkis(e), corners = (s: typeof pairs[number]["stand"], from: ArrayLike<number>) => Array.from({ length: from.length / 3 }, (_, k) => placed(s, from[3 * k], from[3 * k + 1], from[3 * k + 2]));
    const binding = Float32Array.from(of("binding").flat());
    const mid = (p: V3) => (p[0] - RACK.x + RACK.lean * p[1]) / Math.hypot(1, RACK.lean);

    it("holds the skis of the discipline two by two, base to base, on its sill", () => {
      expect(pairs).toHaveLength(10);
      for (let k = 0; k < pairs.length; k += 2) {
        const [room, wall] = [corners(pairs[k].stand, shape.positions), corners(pairs[k + 1].stand, shape.positions)];
        expect(Math.min(...room.map(mid))).toBeGreaterThan(-1e-3); expect(Math.max(...wall.map(mid))).toBeLessThan(1e-3);
        // Two bases that touch, tails on the rubber, tips above.
        expect(Math.min(...room.map(mid)) - Math.max(...wall.map(mid))).toBeLessThan(.003);
        for (const ski of [room, wall]) {
          const [low, high] = span(ski, 1);
          expect(low).toBeGreaterThan(RACK.sill - .004); expect(low).toBeLessThan(RACK.sill + .02);
          expect(high - low).toBeCloseTo(e.length * Math.cos(Math.atan(RACK.lean)), 1);
          expect(span(ski, 0)[0]).toBeGreaterThan(-START_HOUSE_DIMENSIONS.halfWidth + .06);
        }
      }
    });
    it("keeps every pair in its place, clear of the bars and of the next one", () => {
      const all = pairs.map(({ stand }) => [...corners(stand, shape.positions), ...corners(stand, binding)]);
      for (let k = 2; k < all.length; k += 2) expect(span(all[k], 2)[0] - span(all[k - 2], 2)[1]).toBeGreaterThan(.02);
      // The two bars they lean on, read at their free end in the file.
      for (const height of [.36, 1.455]) {
        const bar = of("set").filter(p => p[0] < -3.3 && p[2] < -.9495 && Math.abs(p[1] - height) < .02), [x0, x1] = span(bar, 0), [y0, y1] = span(bar, 1);
        const away = Math.min(...all.flat().map(p => Math.hypot(p[0] - (x0 + x1) / 2, p[1] - (y0 + y1) / 2))) - (y1 - y0) / 2;
        expect(away).toBeGreaterThan(-.001); expect(away).toBeLessThan(.03);
      }
    });
  });
});
