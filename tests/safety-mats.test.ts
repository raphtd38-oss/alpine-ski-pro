import { beforeAll, describe, expect, it } from "vitest";
import { readGlb } from "../scripts/read_glb.mjs";
import { terrainHeight } from "../src/game/course";
import { finishCompound } from "../src/game/finish-compound";
import { fromStartFrame } from "../src/game/start-gate";
import type { Course } from "../src/game/types";
import { finishPublic, startPublic } from "../src/render/people/places";
import { banksOf, finishRow, MAT, PRINT, RAMP_SCALE, rampRows, rowOf, setMats, type MatShape, type Placed, type Row } from "../src/render/safety-mats";
import { START_HOUSE_DIMENSIONS } from "../src/render/worldcup-start-compound";
import { loadCourse } from "./drawn-run";

type V3 = readonly [number, number, number];
const { g, rows, size } = readGlb("public/assets/start/mats.glb");
const parts: { name: string; attributes: Record<string, number>; indices: number }[] = g.meshes.map((m: { name: string; primitives: { attributes: Record<string, number>; indices: number }[] }) => ({ name: m.name, ...m.primitives[0] }));
const shapes: MatShape[] = parts.map(({ attributes: a, indices }) => ({ positions: rows(a.POSITION).flat(), normals: rows(a.NORMAL).flat(),
  uvs: rows(a.TEXCOORD_0).flat(), panels: rows(a.TEXCOORD_1).flat(), indices: rows(indices).flat() }));
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], minus = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const { halfWidth, frontZ } = START_HOUSE_DIMENSIONS;

describe("the safety mats (docs/MATELAS.md)", () => {
  it("are two small models with a place for the print of the event", () => {
    expect(parts.map(p => p.name)).toEqual(["mat 0", "mat 1"]);
    expect(size).toBeLessThan(300e3);
    for (const [k, { attributes }] of parts.entries()) {
      // The game sets them itself: plain numbers, in metres.
      for (const a of ["POSITION", "NORMAL", "TEXCOORD_0", "TEXCOORD_1"]) expect(g.accessors[attributes[a]].componentType, a).toBe(5126);
      const { positions, normals, panels, uvs, indices } = shapes[k];
      expect(indices.length / 3).toBeLessThan(300);
      const span = (j: number) => { const v = Array.from(positions).filter((_, i) => i % 3 === j); return Math.max(...v) - Math.min(...v); };
      expect(span(0)).toBeCloseTo(MAT.pitch, 1); expect(span(1)).toBeCloseTo(MAT.height, 1); expect(span(2)).toBeGreaterThan(MAT.depth);
      expect(Math.min(...Array.from(uvs), ...Array.from(panels))).toBeGreaterThanOrEqual(0); expect(Math.max(...Array.from(uvs), ...Array.from(panels))).toBeLessThanOrEqual(1);
      // Front, top, back, right and left panels look where the print expects them.
      const ways: V3[] = [[0, 0, 1], [0, 1, 0], [0, 0, -1], [1, 0, 0], [-1, 0, 0]], seen = ways.map(() => 0);
      for (let i = 0; i < normals.length / 3; i++) {
        const panel = Math.floor(panels[i * 2 + 1] * 5), n: V3 = [normals[i * 3], normals[i * 3 + 1], normals[i * 3 + 2]];
        expect(dot(n, ways[panel])).toBeGreaterThan(.2); seen[panel]++;
      }
      expect(Math.min(...seen)).toBeGreaterThan(8);
    }
  });

  describe.each(["SL", "GS", "SG", "DH"] as const)("%s", id => {
    let course: Course, sets: { name: string; row: Row; mats: Placed[]; scale: number; ground: (x: number, z: number) => number }[];
    beforeAll(async () => {
      course = await loadCourse(id);
      const onRamp = (x: number, z: number) => terrainHeight(...fromStartFrame(id, x, z), course), ground = (x: number, z: number) => terrainHeight(x, z, course);
      sets = [...rampRows(halfWidth, frontZ).map(row => ({ name: "start ramp", row, scale: RAMP_SCALE, ground: onRamp })), { name: "finish", row: finishRow(finishCompound(course)), scale: 1, ground }]
        .map(set => ({ ...set, mats: setMats(set.row, set.ground, set.scale) }));
    });

    it("stand end to end along their line, their faces to the racers", () => {
      for (const { name, row: { line }, mats, scale } of sets) {
        const long = line.slice(1).reduce((s, p, k) => s + Math.hypot(p[0] - line[k][0], p[1] - line[k][1]), 0);
        const off = ([x, , z]: V3) => Math.min(...line.slice(1).map((b, k) => { const a = line[k], d = [b[0] - a[0], b[1] - a[1]], f = Math.max(0, Math.min(1, ((x - a[0]) * d[0] + (z - a[1]) * d[1]) / (d[0] ** 2 + d[1] ** 2 || 1))); return Math.hypot(x - a[0] - d[0] * f, z - a[1] - d[1] * f); }));
        let covered = 0;
        mats.forEach((mat, k) => {
          const between = minus(mat.to.at, mat.from.at); covered += Math.hypot(between[0], between[2]);
          expect(Math.hypot(...between), `${name}, length of ${k}`).toBeCloseTo(MAT.pitch * scale, 2);
          if (k) expect(mat.from).toEqual(mats[k - 1].to);
          expect(off(mat.from.at), `${name}, ${k} on its line`).toBeLessThan(k ? .02 : .30);
          // The racers are on the left of the line, and read its mats from their left to their right.
          expect(mat.z[0] * between[2] - mat.z[2] * between[0]).toBeGreaterThan(.95 * Math.hypot(between[0], between[2])); expect(dot(mat.x, between)).toBeLessThan(0);
        });
        // Less than a mat is missing, slopes included.
        expect(long - covered, name).toBeLessThan(MAT.pitch * scale * 1.35);
      }
      // Away from the lane of the racer at the start, and round the whole runout.
      for (const { mats } of sets.slice(0, 2)) for (const { at, z } of mats) { expect(at[0] * z[0]).toBeLessThan(0); expect(Math.abs(at[0])).toBeGreaterThan(halfWidth + .3); }
      const { line, end } = finishCompound(course);
      for (const { at, z } of sets[2].mats) expect(dot([line.x - at[0], 0, Math.min(0, line.z + end - 14 - at[2])], z)).toBeGreaterThan(0);
    });

    it("press on each other without crossing, with no gap under them", () => {
      for (const { name, mats, scale, ground } of sets) {
        const { positions, normals, indices } = rowOf(shapes, mats, scale); let n = 0;
        expect(Math.max(...indices.slice(-800))).toBe(positions.length / 3 - 1);
        mats.forEach((mat, k) => {
          const shape = shapes[k % shapes.length], foot: number[] = []; let top = Infinity;
          for (let i = 0; i < shape.positions.length / 3; i++, n++) {
            const p: V3 = [positions[n * 3], positions[n * 3 + 1], positions[n * 3 + 2]], over = p[1] - ground(p[0], p[2]);
            expect(dot(minus(p, mat.from.at), mat.from.along), `${name}, ${k} into the one before`).toBeGreaterThan(0);
            expect(dot(minus(p, mat.to.at), mat.to.along), `${name}, ${k} into the next one`).toBeLessThan(0);
            expect(Math.hypot(normals[n * 3], normals[n * 3 + 1], normals[n * 3 + 2])).toBeCloseTo(1, 1);
            if (shape.positions[i * 3 + 1] < .03) foot.push(over);
            if (shape.positions[i * 3 + 1] > 1.12) top = Math.min(top, over);
          }
          expect(Math.max(...foot), `${name}, ${k} over the snow`).toBeLessThan(.02); expect(Math.min(...foot), `${name}, ${k} deep in it`).toBeGreaterThan(-.40);
          expect(top, `${name}, height of ${k}`).toBeGreaterThan(.72);
        });
      }
    });

    it("carry one print after the other, which the racers can read", () => {
      for (const { mats, scale } of sets) {
        const { print } = rowOf(shapes, mats, scale), cells = PRINT.columns * PRINT.rows; let n = 0, last = -1;
        mats.forEach((_, k) => {
          const { panels } = shapes[k % shapes.length], u: number[] = [], v: number[] = [];
          for (let i = 0; i < panels.length / 2; i++, n++) {
            const x = print[n * 2] * PRINT.width, y = print[n * 2 + 1] * PRINT.height;
            if (panels[i * 2 + 1] < .2) { u.push(x); v.push(y); } else expect(y).toBeGreaterThan(PRINT.rows * PRINT.cell[1]);
          }
          const cell = Math.round(Math.min(...u) / PRINT.cell[0]) + PRINT.columns * Math.round(Math.min(...v) / PRINT.cell[1]);
          expect(Math.max(...u) - Math.min(...u)).toBeCloseTo(PRINT.cell[0], 0); expect(Math.max(...v)).toBeLessThanOrEqual(PRINT.rows * PRINT.cell[1] + .01);
          // The next mat of the row stands on the left of this one.
          if (k) expect((cell + 1) % cells).toBe(last);
          last = cell;
        });
      }
    });

    it("have snow against them on both sides, that lies on the snow around it", () => {
      for (const { name, mats, scale, ground } of sets) {
        const { positions, normals, indices } = banksOf(mats, ground, scale); let deepest = 0;
        for (let k = 0; k < positions.length; k += 3) {
          const over = positions[k + 1] - ground(positions[k], positions[k + 2]); deepest = Math.max(deepest, over);
          expect(over, name).toBeGreaterThan(-.06); expect(over, name).toBeLessThan(.36);
          expect(normals[k + 1], `${name}: seen from above`).toBeGreaterThan(.2);
        }
        expect(deepest, name).toBeGreaterThan(.12); expect(indices.length / 3).toBeLessThan(mats.length * 200);
      }
    });

    it("leave the public room to stand behind them", () => {
      const ramp = startPublic(course, sets[0].ground, halfWidth, frontZ), finish = finishPublic(course, finishCompound(course), "ultra");
      let near = 0;
      for (const [people, rowsOf] of [[ramp, sets.slice(0, 2)], [finish, sets.slice(2)]] as const) for (const { place } of people) for (const { mats, scale, name } of rowsOf) for (const mat of mats) {
        // The public of the ramp is placed in the world, its mats in the start frame.
        const world = (p: V3): V3 => { if (name === "finish") return p; const [x, z] = fromStartFrame(id, p[0], p[2]); return [x, p[1], z]; };
        const o = world(mat.at), ahead = minus(world([mat.at[0] + mat.z[0], 0, mat.at[2] + mat.z[2]]), [o[0], 0, o[2]]), side = minus(world([mat.at[0] + mat.x[0], 0, mat.at[2] + mat.x[2]]), [o[0], 0, o[2]]);
        const d: V3 = [place.x - o[0], 0, place.z - o[2]]; if (Math.hypot(d[0], d[2]) > 3) continue;
        near++;
        const behind = -dot(d, ahead) - MAT.depth * scale / 2, along = Math.abs(dot(d, side)) - MAT.pitch * scale / 2;
        expect(Math.max(behind, along), name).toBeGreaterThan(.3);
      }
      expect(near).toBeGreaterThan(20);
    });
  });
});
