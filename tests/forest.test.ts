import * as pc from "playcanvas";
import { beforeAll, describe, expect, it } from "vitest";
import { readGlb } from "../scripts/read_glb.mjs";
import { courseEdgeDistance } from "../src/game/course";
import type { Course, Discipline } from "../src/game/types";
import { activeVenetoTerrain } from "../src/game/veneto-terrain";
import { Forest, NEAR_RANGE } from "../src/render/forest/forest";
import { ATLAS_SIZE, LOOKS, lookOf } from "../src/render/forest/looks";
import { plantForest, type Tree } from "../src/render/forest/plan";
import { FOREST_CHUNKS } from "../src/render/forest/shader";
import { loadCourse } from "./drawn-run";
import { nullApp } from "./null-app";

const { g, rows, size } = readGlb("public/assets/forest/forest.glb");
/** The trees of the file: places, normals, light and triangles. */
const file = new Map<string, { v: number[][]; n: number[][]; c: number[][]; f: number[] }>(g.nodes.map((node: { name: string; mesh: number }) => {
  const { attributes: a, indices } = g.meshes[node.mesh].primitives[0];
  return [node.name, { v: rows(a.POSITION), n: rows(a.NORMAL), c: rows(a.COLOR_0), f: rows(indices).flat() }];
}));
const mean = (list: number[]) => list.reduce((a, b) => a + b, 0) / list.length;

describe("the trees of the file (docs/FORET.md)", () => {
  it("holds a budget of download and of triangles", () => {
    expect(size).toBeLessThan(5.6e6);
    expect([...file.keys()].sort()).toEqual(LOOKS.map(l => l.name).sort());
    for (const [name, m] of file) expect(m.f.length / 3, name).toBeLessThan(9000);
  });

  it("has the measures that are given for it: a buried foot, its height, the crown of a mountain tree", () => {
    for (const look of LOOKS) {
      const y = file.get(look.name)!.v.map(v => v[1]), wide = 2 * look.radius / look.height;
      expect(Math.max(...y), look.name).toBeCloseTo(look.height, 1);
      expect(Math.min(...y), look.name).toBeLessThan(-.4);
      expect(wide, look.name).toBeGreaterThan(.2);
      expect(wide, look.name).toBeLessThan(look.name.startsWith("pine") ? .62 : .4);
    }
  });

  // Turned over, the branches showed their snow from below and their dark side to the sky.
  it("shows the snow from above: each face is turned like its normals", () => {
    for (const [name, m] of file) {
      let wrong = 0;
      for (let k = 0; k < m.f.length; k += 3) {
        const at = [m.f[k], m.f[k + 1], m.f[k + 2]], [a, b, c] = at.map(i => m.v[i]), e = b.map((v, i) => v - a[i]), h = c.map((v, i) => v - a[i]);
        const face = [e[1] * h[2] - e[2] * h[1], e[2] * h[0] - e[0] * h[2], e[0] * h[1] - e[1] * h[0]];
        if (at.reduce((s, i) => s + face[0] * m.n[i][0] + face[1] * m.n[i][1] + face[2] * m.n[i][2], 0) < 0) wrong++;
      }
      expect(wrong / (m.f.length / 3), name).toBeLessThan(.01);
    }
  });

  // Light of the sky at each point of a crown, against that of an open place turned the same way, calculated by Blender
  // (scripts/forest/light.py). It is the fourth number of the colour: the first three stay for the tint.
  it("darkens the inside of the crowns, that of the bare larches less than that of the evergreens", () => {
    for (const [name, m] of file) {
      const radius = Math.max(...m.v.map(v => Math.hypot(v[0], v[2]))), height = Math.max(...m.v.map(v => v[1]));
      // Half way up, near the trunk and at the ends of the branches.
      const share = (from: number, to: number) => mean(m.c.filter((_, i) => m.v[i][1] > .15 * height && m.v[i][1] < .55 * height &&
        Math.hypot(m.v[i][0], m.v[i][2]) >= from * radius && Math.hypot(m.v[i][0], m.v[i][2]) < to * radius).map(c => c[3] / 255));
      expect(share(0, .15), name).toBeLessThan(.8 * share(.5, 1));
      const light = mean(m.c.map(c => c[3] / 255));
      if (name.startsWith("larch")) expect(light, name).toBeGreaterThan(.66);
      else expect(light, name).toBeLessThan(.62);
      expect(m.c.every(c => c[0] === 255 && c[1] === 255 && c[2] === 255), name).toBe(true);
    }
  });

  it("gives each distant tree a place of its own in the picture, at its proportions", () => {
    const seen: [number, number, number, number][] = [];
    for (const { name, w, h: tall, top, foot, width, pictures } of LOOKS) for (const { x, y: at } of pictures) {
      const h = Math.abs(tall), y = Math.min(at, at + tall);
      expect(x + w <= ATLAS_SIZE && y + h <= ATLAS_SIZE, name).toBe(true);
      for (const [a, b, c, d] of seen) expect(x + w <= a || a + c <= x || y + h <= b || b + d <= y, name).toBe(true);
      seen.push([x, y, w, h]);
      expect((top - foot) / width, name).toBeCloseTo(h / w, 2);
    }
  });

  // The smaller sizes of the picture mix the rows: the foot of one tree showed as a dark dash over the top of another.
  it("never puts the foot of a tree over the top of another in the picture", () => {
    const tops = LOOKS.flatMap(l => l.pictures.map(p => p.y)), feet = LOOKS.flatMap(l => l.pictures.map(p => p.y + l.h));
    expect(new Set(LOOKS.map(l => Math.sign(l.h)))).toEqual(new Set([-1, 1]));
    for (const top of tops) expect(Math.min(...feet.map(foot => Math.abs(foot - top)))).toBeGreaterThan(500);
  });

  it("says the same to WebGL and to WebGPU", () => {
    const words = (s: string) => new Set(s.match(/\d+\.\d+|forest_\w+/g));
    for (const { glsl, wgsl } of Object.values(FOREST_CHUNKS)) expect(words(wgsl)).toEqual(words(glsl));
  });
});

describe("the forest of the measured courses", () => {
  const ids: Discipline[] = ["SL", "GS", "SG", "DH"];
  const woods = new Map<Discipline, { trees: Tree[]; course: Course; center: (z: number) => number; misplaced: number; high: number[] }>();
  beforeAll(async () => {
    for (const id of ids) {
      const course = await loadCourse(id), land = activeVenetoTerrain()!, trees = plantForest(course, "high");
      const misplaced = trees.filter(t => courseEdgeDistance(t.x, t.z, course) < 3 || Math.abs(land.height(t.x, t.z) - t.y) > 1e-6 ||
        ((t.z < 30 || t.z > course.length - 55) && Math.abs(t.x - land.center(t.z)) < 90)).length;
      woods.set(id, { trees, course, center: z => land.center(z), misplaced, high: trees.map(t => t.y + land.meta.startElevation) });
    }
  }, 120000);

  it("stands on the snow, off the piste, the start and the finish", () => {
    for (const id of ids) {
      const { trees, misplaced } = woods.get(id)!, heights = trees.map(t => t.height);
      expect(misplaced, id).toBe(0);
      expect(trees.length, id).toBeGreaterThan(8000);
      // The whole ground drawn near the piste, down to the trees of the mountains behind: 68,000 at Wengen (docs/MONTAGNES.md).
      expect(trees.length, id).toBeLessThan(75000);
      expect(heights.reduce((a, b) => Math.min(a, b)), id).toBeGreaterThan(1.5);
      expect(heights.reduce((a, b) => Math.max(a, b)), id).toBeLessThan(33);
    }
  });

  it("has four kinds of trees, and more larches higher up", () => {
    const { trees, high } = woods.get("SG")!, middle = [...high].sort((a, b) => a - b)[high.length >> 1];
    const share = (up: boolean) => mean(trees.filter((_, i) => high[i] > middle === up).map(t => +(t.kind === "larch")));
    expect(share(true)).toBeGreaterThan(share(false) * 1.2);
    expect(new Set(trees.map(t => t.kind))).toEqual(new Set(["spruce", "snowySpruce", "pine", "larch"]));
  });

  /** The forest on a screen that shows nothing. */
  function draw(id: Discipline, quality: "low" | "high") {
    const app = nullApp(), meshes = new Map<string, pc.Mesh>(), { trees, center, course } = woods.get(id)!;
    for (const [name, m] of file) { const mesh = new pc.Mesh(app.graphicsDevice); mesh.setPositions(m.v.flat()); mesh.setIndices(m.f); mesh.update(); meshes.set(name, mesh); }
    const forest = new Forest(app, trees, quality, meshes, new pc.StandardMaterial(), [-.8, .65, .6], z => [center(z), z]), parts = forest.root.render!.meshInstances;
    return { app, forest, trees, center, course, far: parts.filter(m => m.material!.name === "Distant conifers"), near: parts.filter(m => m.material!.name === "Conifers branch by branch") };
  }
  const floats = (m: pc.MeshInstance) => new Float32Array((m.instancingData as unknown as { vertexBuffer: { storage: ArrayBuffer } }).vertexBuffer.storage);

  it("draws each tree once: its branches near the camera, its picture further on", () => {
    for (const id of ids) {
      const { app, forest, trees, center, course, far, near } = draw(id, "high");
      let most = 0;
      for (const [share, turn, height] of [[.1, 0, 3], [.35, .6, 3], [.5, -2.6, 30], [.62, 1.2, 3], [.8, 0, 8], [.95, 3, 3]]) {
        const z = share * course.length, x = center(z), material = far[0].material!, key = (a: number, b: number) => `${a.toFixed(2)} ${b.toFixed(2)}`;
        forest.update(new pc.Vec3(x, height, z), new pc.Vec3(Math.sin(turn), -.2, Math.cos(turn)), .77);
        const [eye, look] = ["forest_eye", "forest_look"].map(name => (material.getParameter(name) as { data: Float32Array }).data);
        // Those that the shader of the distant trees leaves out, by the same sum.
        const left: string[] = [], drawn: string[] = [];
        let shown = 0;
        for (const m of far) {
          const d = floats(m);
          for (let i = 0; i < d.length; i += 16) {
            const dx = d[i] - eye[0], dz = d[i + 2] - eye[1], l = Math.hypot(dx, dz);
            if (l < eye[2] && dx * look[0] + dz * look[1] > eye[3] * l - 9) left.push(key(d[i], d[i + 2])); else shown++;
          }
        }
        for (const m of near) if (m.visible) { const d = floats(m); for (let n = 0; n < m.instancingCount; n++) drawn.push(key(d[n * 16 + 12], d[n * 16 + 14])); }
        expect(drawn.sort(), id).toEqual(left.sort());
        expect(shown + drawn.length, id).toBe(trees.length);
        most = Math.max(most, forest.detail.triangles);
      }
      expect(NEAR_RANGE.high).toBeLessThan(80);
      expect(most, id).toBeGreaterThan(0);
      expect(most, id).toBeLessThan(900000);
      forest.destroy(); app.destroy();
    }
  }, 120000);

  it("keeps its batches within their bounds, so that the forest behind the camera is not drawn", () => {
    const { app, forest, far, near } = draw("SG", "low");
    expect(near.length).toBe(0);
    expect(far.length).toBeGreaterThan(8);
    for (const m of far) {
      const d = floats(m), low = m.aabb.getMin(), high = m.aabb.getMax();
      expect(m.cull).toBe(true);
      expect(high.z - low.z).toBeLessThan(230);
      let out = 0;
      for (let i = 0; i < d.length; i += 16) if (d[i] < low.x || d[i] > high.x || d[i + 2] < low.z || d[i + 2] > high.z || d[i + 1] + d[i + 3] * d[i + 10] > high.y) out++;
      expect(out).toBe(0);
    }
    forest.destroy(); app.destroy();
  }, 60000);

  it("gives a tree the same look at every race", () => {
    for (const t of woods.get("SL")!.trees.slice(0, 500)) {
      const { look, picture } = lookOf(t.kind, t.seed);
      expect(LOOKS[look].pictures[picture]).toBeDefined();
      expect(LOOKS[look].name.startsWith({ spruce: "spruce", snowySpruce: "snowy", pine: "pine", larch: "larch" }[t.kind])).toBe(true);
    }
  });
});
