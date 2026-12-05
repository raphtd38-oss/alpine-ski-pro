import { expect, it } from "vitest";
import { COURSES, EQUIPMENT, courseCenterX, terrainHeight } from "../src/game/course";
import { FIXED_DT, initialState, stepPhysics } from "../src/game/physics";
import { CORTINA_DENTINO, SUPER_G_ROLLERS } from "../src/game/superg";

const course = COURSES.SG;
function grade(z: number) {
  const section = (s: number) => terrainHeight(courseCenterX(s, course), s, course);
  return (section(z - .5) - section(z + .5)) * 100;
}

it("retains the official endpoint drop, a sustained Schuss and a braking runout", () => {
  expect(terrainHeight(0, 0, course) - terrainHeight(0, course.length, course))
    .toBeCloseTo(635, 4);
  const upper = Array.from({length: 57}, (_, i) => grade(103 + i));
  expect(upper.filter(g => g >= 64).length).toBeGreaterThan(25);
  expect(Math.max(...upper)).toBeLessThan(80);
  expect(grade(course.length + 94)).toBeLessThan(3);
  expect(Math.abs(grade(course.length - .5) - grade(course.length + .5))).toBeLessThan(1.5);
});

it.each([SUPER_G_ROLLERS[0], CORTINA_DENTINO])("naturally takes off and lands: $name", crest => {
  const z = crest.z - 29;
  const state = {...initialState(), x: courseCenterX(z, course), z, vz: 29};
  let top = 0, flightFrames = 0;
  let landed = false;
  for (let i = 0; i < 430 && state.z < crest.z + 75; i++) {
    const above = state.height > 0;
    stepPhysics(state, {steer: 0, tuck: true, brake: false, jump: false},
      EQUIPMENT.SG, course, FIXED_DT);
    top = Math.max(top, state.height);
    if (state.height > .04) flightFrames++;
    if (above && state.height === 0) landed = true;
  }
  expect(top).toBeGreaterThan(.45);
  expect(flightFrames * FIXED_DT).toBeGreaterThan(.24);
  expect(landed).toBe(true);
});
