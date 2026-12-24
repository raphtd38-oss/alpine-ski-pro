import { describe, expect, it } from "vitest";
import { BENT, BONES, STRAIGHT } from "../src/render/racer/figure";
import { gapBetween, type V3 } from "../src/render/racer/space";
import { SECTION } from "../src/render/race-ski";
import { readGlb } from "../scripts/read_glb.mjs";

const { g, rows } = readGlb("public/assets/racer/racer.glb"), skin = g.skins[0], bind = rows(skin.inverseBindMatrices);
/** Vertices of a mesh that hang on one bone, in its frame, as the engine puts them. */
function on(bone: string, mesh: string) {
  const primitive = g.meshes[g.nodes.find((n: { name: string }) => n.name === mesh).mesh].primitives[0];
  const at = rows(primitive.attributes.POSITION), joints = rows(primitive.attributes.JOINTS_0), weights = rows(primitive.attributes.WEIGHTS_0), out: V3[] = [];
  at.forEach((v, k) => {
    const j = joints[k][weights[k].indexOf(255)]; if (j === undefined || g.nodes[skin.joints[j]].name !== bone) return;
    const m = bind[j]; out.push([0, 1, 2].map(r => m[r] * v[0] + m[4 + r] * v[1] + m[8 + r] * v[2] + m[12 + r]) as unknown as V3);
  });
  return out;
}

describe("the model of the racer (docs/SKIEUR.md)", () => {
  it("has the bones the solver moves, and nothing else", () => {
    expect(skin.joints.map((j: number) => g.nodes[j].name)).toEqual(BONES);
  });

  it("holds the poles the solver keeps clear of the body", () => {
    for (const [mesh, line] of [["shaft-bent", BENT], ["shaft-straight", STRAIGHT]] as const) for (const side of ["R", "L"]) {
      const shaft = on("pole" + side, mesh), way = line.map(([x, y, z]) => [side === "R" ? -x : x, y, z] as V3);
      const off = (p: V3) => Math.min(...way.slice(1).map((b, n) => gapBetween(p, p, way[n], b)[0]));
      const bare = shaft.filter(p => p[1] < -.1 && p[1] > -1.04);
      expect(bare.length).toBeGreaterThan(300);
      // A thin tube round the line of the solver, all the way down.
      for (const p of bare) { expect(off(p)).toBeGreaterThan(.004); expect(off(p)).toBeLessThan(.0125); }
      for (let y = -.15; y > -1.05; y -= .1) expect(bare.some(p => Math.abs(p[1] - y) < .05), `${mesh} at ${y.toFixed(2)}`).toBe(true);
      expect(Math.min(...shaft.map(p => p[1]))).toBeCloseTo(way.at(-1)![1], 3);
    }
  });

  it("has every mesh and material the game dresses it with", () => {
    const named = (list: { name: string }[], name: string) => list.some(n => n.name === name);
    for (const name of ["suit", "bib", "gear", "lens", "shaft-bent", "shaft-straight", "slalom"]) expect(named(g.nodes, name), name).toBe(true);
    for (const name of ["suit", "suit other", "gear", "gear other", "bib", "lens", "ski", "ski other"]) expect(named(g.materials, name), name).toBe(true);
  });

  it("has skis whose letters read the right way round, from above and from below", () => {
    // The sheet reads from the tail to the tip: its upper rows are on the left
    // of the ski seen from above, and on its right seen from below.
    const slope = (up: number) => { const face = SECTION.filter(c => c.n[1] * up > .99).sort((a, b) => a.x - b.x); expect(face).toHaveLength(2); return face[1].v - face[0].v; };
    expect(slope(1)).toBeCloseTo(-.49, 1); expect(slope(-1)).toBeCloseTo(.37, 1);
  });

  it("holds the leg of the suit on the boot, so that the hem never sinks into the cuff", () => {
    const place = (name: string) => g.nodes.find((n: { name: string }) => n.name === name).translation as V3;
    const p = g.meshes[g.nodes.find((n: { name: string }) => n.name === "suit").mesh].primitives[0].attributes;
    const at = rows(p.POSITION), joints = rows(p.JOINTS_0), weights = rows(p.WEIGHTS_0);
    for (const side of ["L", "R"]) {
      const a = place("cuff" + side), k = place("shin" + side), long = Math.hypot(...k.map((v, i) => v - a[i])), cuff = skin.joints.findIndex((j: number) => g.nodes[j].name === "cuff" + side);
      const low = at.map((v, i) => i).filter(i => Math.sign(at[i][0]) === Math.sign(a[0]) && [0, 1, 2].reduce((d, c) => d + (at[i][c] - a[c]) * (k[c] - a[c]) / long, 0) < .09);
      expect(low.length).toBeGreaterThan(40);
      for (const i of low) expect(joints[i].reduce((w: number, j: number, c: number) => w + (j === cuff ? weights[i][c] : 0), 0)).toBe(255);
    }
  });
});
