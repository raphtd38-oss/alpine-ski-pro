import { expect, it } from "vitest";
import { COURSES } from "../src/game/course";
import type { Frame } from "../src/game/types";
import { RacerPhysiology } from "../src/render/racer-physiology";

const f: Frame = {t: 3, startPhase: 3, x: 0, z: 280, heading: 0, edge: .8, tuck: 1,
  height: 0, fallen: 0, speed: 27, normalForceLeft: 1100, normalForceRight: 230};

it("maps contact forces to opposite GLB axes and eases physiological activation in seconds", () => {
  const run = (hz: number) => {
    const racer = new RacerPhysiology();
    let s = racer.sample(f, COURSES.SG, [70, 40]);
    expect(s.supportN).toEqual([230, 1100]);
    expect(s.quadriceps[1]).toBeGreaterThan(s.quadriceps[0]);
    for (let i=1; i<=hz; i++) s = racer.sample({...f, t:3+i/hz, height:.2}, COURSES.SG, [72, 68]);
    return s;
  };
  const low = run(30), high = run(120);
  expect(low.supportN).toEqual([0,0]);
  expect(low.quadriceps[1]).toBeCloseTo(high.quadriceps[1], 6);
  expect(high.quadriceps[1]).toBeLessThan(.05);
});
it("holds a paused pose and reads an archived frame with no force channels", () => {
  const r = new RacerPhysiology(), old = {...f, normalForceLeft:undefined, normalForceRight:undefined};
  const pose = r.sample(old, COURSES.SG, [34,34]);
  expect(r.sample(old, COURSES.SG, [34,34])).toEqual(pose);
  expect(pose.supportN.every(Number.isFinite)).toBe(true);
  expect(Math.abs(pose.gazeDeg)).toBeLessThanOrEqual(23);
});
