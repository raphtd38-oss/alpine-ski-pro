import { beforeAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import * as C from "../src/game/course";
import { beside, finishCompound, RUNOUT_HALF_M, STAND } from "../src/game/finish-compound";
import { finishGeometry } from "../src/game/finish-timing";
import { finishBoardLook, stepFinishRunout } from "../src/game/finish-runout";
import { FIXED_DT, initialState } from "../src/game/physics";
import { angleDiff } from "../src/game/types";

// The finish area is laid out on the measured terrain of the four sites
// (docs/JALON7_AMBIANCE.md): nothing solid may stand where a racer slides.
beforeAll(() => {
  (globalThis as { fetch: unknown }).fetch = async (url: URL) => {
    const b = readFileSync(url);
    return { ok: true, arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), json: async () => JSON.parse(b.toString()) };
  };
});
const base = new URL("../public/terrain/", import.meta.url);
const speeds = { SG: 30, GS: 22, SL: 14, DH: 36 } as const;
for (const id of ["SG", "GS", "SL", "DH"] as const) describe(`finish area ${id}`, () => {
  beforeAll(async () => { if (id === "SG") await C.configureVenetoCourse(base); else await C.configureMeasuredCourse(base, id); }, 60000);

  it("the padded fence stands beyond every skier's stopping place", () => {
    const c = C.COURSES[id], f = finishCompound(c), g = finishGeometry(c);
    for (const speed of [speeds[id] * .7, speeds[id]]) for (const heading of [-.25, 0, .25]) for (const x of [-11, 0, 11]) {
      const s = Object.assign(initialState(), { x: g.x + x, z: g.z + .2, vx: speed * Math.sin(heading), vz: speed * Math.cos(heading), heading });
      for (let t = 0; t < 16; t += FIXED_DT) {
        const stopped = stepFinishRunout(s, c, C.EQUIPMENT[id], FIXED_DT, t);
        const u = s.x - g.x, v = s.z - g.z, label = JSON.stringify({ speed, heading, x, u, v });
        expect(v, label).toBeLessThan(f.end - 6);
        expect(f.lane(v, Math.sign(u) || 1) - Math.abs(u), label).toBeGreaterThan(2);
        // The stage of the best time stands on their side of it.
        expect(beside(f.corner, u, v), label).toBeGreaterThan(8);
        if (stopped || s.fallen > 0) break;
      }
    }
  }, 60000);
  it("stands, screen and tents stay outside the fence and above the snow", () => {
    const f = finishCompound(C.COURSES[id]);
    expect(Math.abs(f.screen.u)).toBeGreaterThan(RUNOUT_HALF_M);
    for (const b of [...f.sideStand, ...f.endStand]) {
      expect(b.drop).toBeLessThan(9);
      for (let row = 0; row < STAND.rows; row++) for (const s of [-.5, 0, .5]) {
        const d = row * STAND.rowDepth, u = b.u - Math.sin(b.facing) * d + Math.cos(b.facing) * s * STAND.width;
        const v = b.v - Math.cos(b.facing) * d - Math.sin(b.facing) * s * STAND.width;
        expect(b.level + row * STAND.rowRise).toBeGreaterThan(f.ground(u, v));
        expect(v > f.end || Math.abs(u) > f.lane(v, Math.sign(u)), JSON.stringify({ u, v })).toBe(true);
      }
    }
    // One closed line from net to net.
    const path = f.barrier();
    for (let k = 1; k < path.length; k++) expect(Math.hypot(path[k][0] - path[k - 1][0], path[k][1] - path[k - 1][1])).toBeLessThan(2);
    expect(path[0][0]).toBeLessThan(0); expect(path.at(-1)![0]).toBeGreaterThan(0);
  });
  it("the racer's look goes to the giant screen", () => {
    const c = C.COURSES[id], f = finishCompound(c), at = { x: f.line.x, z: f.line.z + 30 };
    const to = Math.atan2(f.screen.u, f.screen.v - 30);
    expect(finishBoardLook({ ...at, heading: to }, c)).toBeCloseTo(0, 5);
    expect(Math.sign(finishBoardLook({ ...at, heading: to - .3 }, c))).toBe(Math.sign(angleDiff(to, to - .3)));
  });
});
