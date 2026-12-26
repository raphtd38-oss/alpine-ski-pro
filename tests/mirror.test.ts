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

const record = async (id: "SL" | "SG" = "SL") => {
  await loadCourse(id); const frames: Frame[] = [];
  drawnRun(id, f => { frames.push(JSON.parse(JSON.stringify(f))); }, { stride: 2, until: 9 });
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
    expect([m.athlete!.legs[0].bend, m.athlete!.legs[0].twist]).toEqual([f.athlete!.legs[1].bend, -f.athlete!.legs[1].twist!]);
    // Twice the other side is the first one again.
    expect(mirrored(m)).toEqual(f);
  });

  it("can be told of a picture that says less", () => {
    const f: Frame = { t: 3, x: 2, z: 40, heading: .2, edge: -.3, height: 0, tuck: 0, fallen: 0 };
    expect(mirrored(f)).toEqual({ ...f, x: -2, heading: -.2, edge: .3 });
  });

  it.each(["SL", "SG"] as const)("shows the same racer in %s, left and right exchanged", async id => {
    const one = new Body(EQUIPMENT[id]), other = new Body(EQUIPMENT[id]), course = await loadCourse(id), gaps: number[] = []; let last = 0;
    // The gates he looks at are on the other side too.
    const turned = { ...course, gates: course.gates.map(g => ({ ...g, x: -g.x, heading: -(g.heading ?? 0), turnSide: -turnSide(g) as -1 | 1 })) };
    for (const f of await record(id)) {
      const m = mirrored(f), a = bonesOf(one.pose(f, course, f.t - last, flat(f))), b = bonesOf(other.pose(m, turned, f.t - last, flat(m)));
      last = f.t;
      if (f.t < 2) continue;
      gaps.push(Math.max(...Object.keys(a).map(name => {
        const twin = name.endsWith("L") ? name.slice(0, -1) + "R" : name.endsWith("R") ? name.slice(0, -1) + "L" : name, [x, y, z] = a[name as keyof typeof a].at;
        return size(sub([-x, y, z] as V3, b[twin as keyof typeof b].at));
      })));
    }
    // Knees and arms are placed one after the other, and make way for each
    // other: now and then one goes another way round. All else is the same.
    gaps.sort((a, b) => a - b);
    expect(gaps[Math.floor(gaps.length * .5)]).toBeLessThan(.001); expect(gaps[Math.floor(gaps.length * .75)]).toBeLessThan(.005); expect(gaps.at(-1)).toBeLessThan(.15);
  });
});
