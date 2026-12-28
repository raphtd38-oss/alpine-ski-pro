import { it, expect } from "vitest";
import { axisResponse, normalizeControls } from "../src/game/bindings";
import { FrameBudget, normalizeGraphics } from "../src/game/graphics";
import { assistStrength, ASSIST_LEVELS } from "../src/game/assist-level";
import { combinePilotControls } from "../src/game/pilot-assist";
import { FIXED_DT, initialState, stepPhysics } from "../src/game/physics";
import { COURSES, EQUIPMENT } from "../src/game/course";
import { PlayerSteer } from "../src/game/player-steer";
import { loadCourse } from "./drawn-run";
import { play } from "./simulated-player";

it("maps a stick continuously, rejecting corrupt settings and duplicate shortcuts", () => {
  expect(normalizeControls({ bindings: { left: "KeyC" } }).bindings).toEqual(
    {},
  );
  expect(normalizeControls({ bindings: { left: "KeyJ" } }).bindings.left).toBe(
    "KeyJ",
  );
  expect(normalizeControls({ deadZone: 101, sensitivity: NaN })).toMatchObject({
    deadZone: 12,
    sensitivity: 100,
  });
  for (const sign of [-1, 1]) {
    expect(axisResponse(sign * 0.12, 0.12, 100)).toBe(0);
    expect(Math.abs(axisResponse(sign * 0.121, 0.12, 100))).toBeLessThan(0.002);
    expect(axisResponse(sign, 0.4, 50)).toBe(sign);
  }
});
it("caps presentation without discarding updates", () => {
  for (const rate of [30, 60, 90, 120]) {
    const budget = new FrameBudget();
    const draws = Array.from({ length: 1440 }, () =>
      budget.render(1 / 144, rate),
    ).filter(Boolean).length;
    expect(Math.abs(draws - rate * 10)).toBeLessThanOrEqual(1);
  }
  expect(normalizeGraphics({ preset: "minimum" })).toMatchObject({
    aa: false,
    scale: 50,
    shadows: 0,
  });
  expect(normalizeGraphics({ preset: "custom", scale: 9000 })?.scale).toBe(100);
});
it("keeps light steering assistance proportional without binary braking", () => {
  expect(ASSIST_LEVELS.map((l) => assistStrength(l.id))).toEqual([
    0, 0.05, 0.25, 0.5, 0.6, 0.75, 0.9, 1,
  ]);
  const c = combinePilotControls(
    { steer: 0, tuck: false, brake: false, jump: false },
    {
      risk: 1,
      brake: true,
      tuck: false,
      airborne: false,
      overspeed: true,
      steer: 1,
    },
    "light",
  );
  expect(c.steer).toBe(0.05);
  expect(c.brake).toBe(false);
});
it("measures a direct SG key reversal at 120 Hz", () => {
  const player = new PlayerSteer(),
    s = initialState();
  s.z = 180;
  s.vz = 19;
  const step = (steer: number) => {
    const c = player.apply(
      { steer, tuck: false, brake: false, jump: false },
      false,
      "player",
      s,
      COURSES.SG,
      0,
      FIXED_DT,
      "SG",
    );
    stepPhysics(s, c, EQUIPMENT.SG, COURSES.SG, FIXED_DT);
    return c.steer;
  };
  for (let i = 0; i < 65; i++) step(1);
  let opposite = 0;
  for (let i = 1; i <= 30; i++) if (step(-1) < 0 && !opposite) opposite = i;
  console.log(
    "SG reversal",
    opposite,
    "ticks",
    s.normalForceLeft,
    s.normalForceRight,
    Math.hypot(s.vx, s.vz),
  );
  expect(opposite).toBeGreaterThan(0);
  expect(opposite).toBeLessThanOrEqual(7);
  expect(s.normalForceLeft).toBeGreaterThanOrEqual(0);
  expect(s.normalForceRight).toBeGreaterThanOrEqual(0);
});
it.each(["SL", "GS", "SG", "DH"] as const)(
  "automatic %s uses the regular solver through the finish",
  async (d) => {
    const course = await loadCourse(d);
    const run = play(d, {
      device: "keys",
      assist: "automatic",
      judgeStraddles: true,
      reaction: 0.28,
      error: 0.05,
      seed: 1,
    });
    console.log("Auto", d, run.passed, course.gates.length, run.time);
    expect(run.finished).toBe(true);
    expect(run.passed).toBe(course.gates.length);
  },
  60000,
);
it("manual control does not consult the next gate or request automatic checks", () => {
  const state = initialState(),
    driver = new PlayerSteer();
  const course = {
    ...COURSES.SG,
    get gates(): never {
      throw Error("Read course gates");
    },
  };
  const c = driver.apply(
    { steer: -1, tuck: false, jump: false, brake: false },
    false,
    "manual",
    state,
    course,
    0,
    FIXED_DT,
    "SG",
  );
  expect(c.steer).toBeLessThan(0);
  expect(c.check).toBeUndefined();
});
