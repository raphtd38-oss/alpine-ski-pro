import { describe, expect, it } from "vitest";
import { EQUIPMENT, courseCenterX, courseNetX, terrainHeight } from "../src/game/course";
import { beginMajorCrash } from "../src/game/crash";
import { FIXED_DT, initialState, stepPhysics } from "../src/game/physics";
import type { SkierState } from "../src/game/types";
import { RacerAudit } from "../src/render/racer/audit";
import { Body, stageOf } from "../src/render/racer/body";
import type { Figure } from "../src/render/racer/figure";
import { dice, frameOf, loadCourse } from "./drawn-run";

/* Falls that no racer chose: thrown into the net, sideways or head on, anywhere
 * on the piste and at any speed. The body of racer/fall.ts has to stay a body in
 * all of them (docs/SKIEUR.md), also when it starts from a posture nobody skis
 * in. The first falls named here are those which once broke it: a hip turned by
 * 97 degrees, and a racer who stayed squatting on his skis. */
const FALLS = {
  SL: [3, 101, 102, 231, 104, 105],
  GS: [34, 303, 101, 102, 103, 130],
  SG: [21, 159, 174, 183, 133, 304, 225, 263],
  DH: [234, 19, 24, 27, 53, 101],
} as const;

describe.each(["SL", "GS", "SG", "DH"] as const)("falls thrown any way in %s", id => {
  it("keep a whole body, and end lying down", async () => {
    const course = await loadCourse(id), ski = EQUIPMENT[id], step = 2 * FIXED_DT, none = { steer: 0, tuck: false, brake: false, jump: false };
    for (const seed of FALLS[id]) {
      const roll = dice(seed), z = 20 + 700 * roll(), side = roll() < .5 ? -1 : 1, cause = (["boundary", "edge", "pole"] as const)[seed % 3], centre = courseCenterX(z, course);
      const severity = .5 + .5 * roll(), quick = 8 + 24 * roll(), net = cause === "boundary";
      const state: SkierState = { ...initialState(), z, x: net ? centre + side * (Math.abs(courseNetX(z, side, course)) - .72) : centre, vx: net ? side * quick : (roll() - .5) * 36, vz: 8 + 22 * roll() };
      state.heading = Math.atan2(state.vx, state.vz) * roll();
      const body = new Body(ski), audit = new RacerAudit(), name = `${id} ${seed}, ${cause}`;
      for (let k = 0; k < 4; k++) stepPhysics(state, none, ski, course, FIXED_DT);
      let last: Figure = body.pose(structuredClone(frameOf(state, 0)), course, step), hips = 0;
      beginMajorCrash(state, cause, side, severity);
      // Five seconds, or more where he is still under way: a net takes a second to stop him (docs/FILETS_SOUPLES.md).
      for (let n = 1; n <= 5 / step || n <= 10 / step && Math.hypot(state.vx, state.vz) > 1; n++) {
        for (let k = 0; k < 2; k++) stepPhysics(state, none, ski, course, FIXED_DT);
        const f = structuredClone(frameOf(state, n * step)), stage = stageOf(f, course);
        last = body.pose(f, course, step, stage); audit.sample(last, ski, stage.ground, n * step, [false, false]);
        const [x, y, at] = stage.toWorld(last.pelvis.at); hips = y - terrainHeight(x, at, course);
      }
      expect(audit.violations.slice(0, 4).map(v => `${v.measure} ${v.detail ?? ""} ${v.value.toFixed(3)} at ${v.z.toFixed(2)} s`), name).toEqual([]);
      expect(hips, name).toBeLessThan(.5);
    }
  }, 120_000);
});
