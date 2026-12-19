import { beforeAll, afterAll, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { COURSES, EQUIPMENT, configureVenetoCourse, courseCenterX, gradient } from "../src/game/course";
import { FIXED_DT, initialState, stepPhysics } from "../src/game/physics";
import { startGateImpulseFraction, startPose } from "../src/game/start-gate";
import { SteerShaper } from "../src/game/steer-shaping";
import { sampleSnowSurface } from "../src/game/surface";
import { angleDiff, type SkierState } from "../src/game/types";
import { interpolateAthlete } from "../src/game/athlete/anatomy";

beforeAll(async () => {
  vi.stubGlobal("fetch", async (url: URL) => {
    const b = readFileSync(url);
    return {
      ok: true,
      arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength),
      json: async () => JSON.parse(b.toString()),
    };
  });
  await configureVenetoCourse(new URL("../public/terrain/", import.meta.url));
});
afterAll(() => {
  vi.unstubAllGlobals();
});

function tick(s: SkierState, keyboard: SteerShaper, steer = 0, push = false) {
  const snow = sampleSnowSurface(s.x, s.z, COURSES.SG, "clear");
  const controls = keyboard.apply(
    { steer, tuck: false, brake: false, jump: false, push },
    false,
    Math.hypot(s.vx, s.vz),
    FIXED_DT,
  );
  stepPhysics(s, controls, EQUIPMENT.SG, COURSES.SG, FIXED_DT, snow.grip, snow.ice, snow.depth);
}

it("starts from rest down the Cortina ramp with two loaded poles and one wand impulse", () => {
  const s = Object.assign(initialState(), startPose("SG")),
    keyboard = new SteerShaper();
  expect(Math.hypot(s.vx, s.vz)).toBe(0);
  expect([s.skiYawLeft, s.skiYawRight]).toEqual([s.heading, s.heading]);
  const impulses: number[] = [];
  let loaded = 0;
  for (let i = 1; i <= 480; i++) {
    const { x, z } = s;
    tick(s, keyboard, 0, (i - 1) * FIXED_DT < 2.6);
    if (s.mechanics!.skis.every((ski) => ski.poleForce > 10)) loaded++;
    const fraction = startGateImpulseFraction("SG", z, s.z, x, s.x);
    if (fraction !== null) impulses.push((i - 1 + fraction) * FIXED_DT);
  }
  expect(loaded).toBeGreaterThan(30);
  expect(impulses).toHaveLength(1);
  expect(impulses[0]).toBeGreaterThan(0.25);
  expect(impulses[0]).toBeLessThan(0.7);
  expect(Math.hypot(s.vx, s.vz) * 3.6).toBeGreaterThan(24);
  expect(s.crashCause).toBeUndefined();
});

it("preserves the solved joint pose between physics ticks and for recorded frames", () => {
  const s = Object.assign(initialState(), startPose("SG")),
    keyboard = new SteerShaper();
  tick(s, keyboard, 0, true);
  const a = s.athlete!;
  tick(s, keyboard, 0, true);
  const b = s.athlete!;
  const pose = interpolateAthlete(a, b, 0.5)!.pose!;
  for (const key of ["flex", "swing"] as const) {
    expect(pose[key]).toBeCloseTo((a.pose![key]! + b.pose![key]!) / 2, 8);
  }
  const old = { ...a, pose: { ...a.pose!, swing: undefined } };
  expect(interpolateAthlete(old, old, 0.5)!.pose!.swing).toBeUndefined();
});

it("releases the old edge and redirects actual travel in 60 unassisted SG reversals", () => {
  const release: number[] = [],
    travel: number[] = [],
    overshoot: number[] = [];
  for (const z of [100, 270, 440, 620, 780, 915, 1100, 1290, 1510, 1660]) {
    const c = COURSES.SG,
      x = courseCenterX(z, c);
    const heading = Math.atan2(courseCenterX(z + 1, c) - courseCenterX(z - 1, c), 2);
    const [gx, gz] = gradient(x, z, c);
    for (const speed of [16, 21, 26])
      for (const side of [-1, 1]) {
        const vx = speed * Math.sin(heading),
          vz = speed * Math.cos(heading);
        const s = { ...initialState(), x, z, heading, vx, vz, verticalSpeed: gx * vx + gz * vz };
        const keyboard = new SteerShaper();
        for (let i = 0; i < 36; i++) tick(s, keyboard);
        for (let i = 0; i < 84; i++) tick(s, keyboard, side);
        const start = Math.atan2(s.vx, s.vz);
        let edgeTick = 121,
          turnTick = 121,
          peak = 0;
        for (let i = 1; i <= 120; i++) {
          tick(s, keyboard, -side);
          const delta = angleDiff(Math.atan2(s.vx, s.vz), start) * side;
          if (s.edge * side <= 0) edgeTick = Math.min(edgeTick, i);
          // Wait until velocity passes the heading at reversal by 0.01 radians.
          if (delta < -0.01) turnTick = Math.min(turnTick, i);
          peak = Math.max(peak, delta);
        }
        release.push(edgeTick);
        travel.push(turnTick);
        overshoot.push((peak * 180) / Math.PI);
      }
  }
  const ordered = travel.sort((a, b) => a - b);
  expect(release).toHaveLength(60);
  expect(Math.max(...release)).toBeLessThanOrEqual(24);
  expect(ordered[53]).toBeLessThanOrEqual(65);
  expect(ordered[59]).toBeLessThanOrEqual(120);
  expect(Math.max(...overshoot)).toBeLessThan(5);
});
