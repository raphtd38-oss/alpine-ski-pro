import { describe, expect, it } from "vitest";
import { EQUIPMENT } from "../src/game/course";
import { turnSide } from "../src/game/gate-geometry";
import { mirrored } from "../src/game/mirror";
import type { Frame } from "../src/game/types";
import { Body, type Stage } from "../src/render/racer/body";
import { bonesOf } from "../src/render/racer/figure";
import { size, sub, type V3 } from "../src/render/racer/space";
import { drawnRun, loadCourse } from "./drawn-run";

/* A race recorded before the mountains were turned (docs/ENDROIT.md) is seen
 * on its other side: same times and heights, left and right exchanged. */

const record = async () => {
  await loadCourse("SL"); const frames: Frame[] = [];
  drawnRun("SL", f => { frames.push(JSON.parse(JSON.stringify(f))); }, { stride: 2, until: 9 });
  return frames;
};
/** Flat snow, for the racer alone. */
const flat = (f: Frame): Stage => ({ x: f.x, y: 0, z: f.z, heading: f.heading, ground: () => 0, toWorld: p => p, toBody: p => p });

describe("a recorded picture seen in a mirror", () => {
  it("is on the other side, at the same time and height", async () => {
    const f = (await record()).at(-1)!, m = mirrored(f);
    expect([m.t, m.z, m.height, m.speed, m.tuck]).toEqual([f.t, f.z, f.height, f.speed, f.tuck]);
    expect([m.x, m.vx, m.heading, m.edge]).toEqual([-f.x, -f.vx!, -f.heading, -f.edge]);
    expect([m.normalForceLeft, m.edgeLeft, m.skiYawRight]).toEqual([f.normalForceRight, -f.edgeRight!, -f.skiYawLeft!]);
    expect(m.athlete!.legs[0].bend).toBe(f.athlete!.legs[1].bend);
    // Twice the other side is the first one again.
    expect(mirrored(m)).toEqual(f);
  });

  it("can be told of a picture that says less", () => {
    const f: Frame = { t: 3, x: 2, z: 40, heading: .2, edge: -.3, height: 0, tuck: 0, fallen: 0 };
    expect(mirrored(f)).toEqual({ ...f, x: -2, heading: -.2, edge: .3 });
  });

  it("shows the same racer, left and right exchanged", async () => {
    const one = new Body(EQUIPMENT.SL), other = new Body(EQUIPMENT.SL), course = await loadCourse("SL"), arms: number[] = []; let last = 0, body = 0, worst = "";
    // The gates he looks at are on the other side too.
    const turned = { ...course, gates: course.gates.map(g => ({ ...g, x: -g.x, heading: -(g.heading ?? 0), turnSide: -turnSide(g) as -1 | 1 })) };
    for (const f of await record()) {
      const m = mirrored(f), a = bonesOf(one.pose(f, course, f.t - last, flat(f))), b = bonesOf(other.pose(m, turned, f.t - last, flat(m)));
      last = f.t;
      if (f.t < 2) continue;
      let arm = 0;
      for (const name of Object.keys(a)) {
        const twin = name.endsWith("L") ? name.slice(0, -1) + "R" : name.endsWith("R") ? name.slice(0, -1) + "L" : name;
        const [x, y, z] = a[name as keyof typeof a].at, d = size(sub([-x, y, z] as V3, b[twin as keyof typeof b].at));
        if (/^(elbow|fore|hand|pole)/.test(name)) arm = Math.max(arm, d);
        else if (d > body) { body = d; worst = `${name} at ${f.t.toFixed(2)} s`; }
      }
      arms.push(arm);
    }
    expect(body, worst).toBeLessThan(.01);
    // One arm is placed after the other and makes way for it: where they cross
    // in front of him, at a gate, he does so a little otherwise.
    arms.sort((a, b) => a - b);
    expect(arms[Math.floor(arms.length * .9)]).toBeLessThan(.001); expect(arms.at(-1)).toBeLessThan(.12);
  });
});
