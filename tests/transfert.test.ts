import { mkdirSync, writeFileSync } from "node:fs";
import { expect, it } from "vitest";
import { COURSES, courseCenterX, gradient, EQUIPMENT } from "../src/game/course";
import { FIXED_DT, initialState, stepPhysics } from "../src/game/physics";
import { PlayerSteer, type EdgeControl } from "../src/game/player-steer";
import { sampleSnowSurface, snowHold } from "../src/game/surface";
import type { Course, Weather } from "../src/game/types";
import { loadCourse } from "./drawn-run";

const turn = (steer: number, brake = false) => ({ steer, brake, tuck: false, jump: false });
const speeds = { SL: [8, 13], GS: [13, 19], SG: [17, 25], DH: [21, 30] };

it("discards old keyboard lock after steering with an analog axis", () => {
  const driver = new PlayerSteer(), s = initialState();
  const sample = (value: number, analog = false) =>
    driver.apply(turn(value), analog, "manual", s, COURSES.SG, 0, FIXED_DT, "SG");
  for (let i = 0; i < 65; i++) sample(1);
  expect(sample(1).steer).toBe(1);
  expect(sample(-.5, true).steer).toBeLessThan(0);
  expect(sample(0).steer).toBe(0);
  expect(sample(-1).steer).toBeCloseTo(-.1);
});

it("leaves edge dosage and its release to the racer", () => {
  const driver = new PlayerSteer(), s = initialState();
  for (const command of [1, -1, 0]) {
    const input = turn(command);
    const c = driver.apply(input, false, "racer", s, COURSES.SG, 0, FIXED_DT, "SG");
    expect(c.transfer).toBeUndefined();
    expect(input).toEqual(turn(command));
  }
});

it("never overrides braking, a jump, an opposing command or a flight", () => {
  for (const [height, brake, jump, transfer] of [
    [0, true, false, 1], [0, false, true, 1], [0, false, false, -1], [1, false, false, 1],
  ] as const) {
    const input = { ...turn(1, brake), jump };
    const a = { ...initialState(), vz: 13, height }, b = { ...a };
    for (let i = 0; i < 16; i++) {
      stepPhysics(a, input, EQUIPMENT.SL, COURSES.SL, FIXED_DT);
      stepPhysics(b, { ...input, transfer }, EQUIPMENT.SL, COURSES.SL, FIXED_DT);
    }
    if (height) expect(b.normalForceLeft + b.normalForceRight).toBe(0);
    expect(b).toEqual(a);
  }
});

/** Measure the skier on real slopes, without resetting speed or heading after
 * launch. All signed channels point into the old turn until they cross zero. */
function reverse(c: Course, speed: number, sign: number, weather: Weather, mode: EdgeControl, brake: boolean, z: number) {
  const d = c.id, s = initialState(), driver = new PlayerSteer();
  s.z = z;
  s.x = courseCenterX(z, c);
  s.heading = Math.atan2(courseCenterX(z + 1, c) - courseCenterX(z - 1, c), 2);
  s.vz = speed * Math.cos(s.heading);
  s.vx = speed * Math.sin(s.heading);
  const [gx, gz] = gradient(s.x, s.z, c);
  s.verticalSpeed = gx * s.vx + gz * s.vz;
  s.snowHold = snowHold(weather);

  const ticks: { command: number; load: number; edge: number; a: number; force: number; v: number; slip: number }[] = [];
  let old = 0;
  for (let i = -65; i < 96; i++) {
    const next = c.gates.findIndex(g => g.z >= s.z);
    const control = driver.apply(turn(i < 0 ? sign : -sign, i < 0 && brake), false, mode, s, c, next, FIXED_DT, d);
    const snow = sampleSnowSurface(s.x, s.z, c, weather);
    const { vx, vz } = s;
    stepPhysics(s, control, EQUIPMENT[d], c, FIXED_DT, snow.grip, snow.ice, snow.depth);
    const load = sign * (s.normalForceLeft - s.normalForceRight);
    if (i < 0) { old = load; continue; }
    const v = Math.hypot(s.vx, s.vz);
    const a = (s.vx * vz - s.vz * vx) / Math.max(1, v) / FIXED_DT;
    ticks.push({ command: sign * control.steer, load, edge: sign * s.edge, a: sign * a, force: s.pressure, v, slip: s.slip });
  }

  // Four consecutive steps exclude momentary crossings on an uneven surface.
  function time(key: "command" | "load" | "edge" | "a", threshold: number) {
    const first = ticks.findIndex((_, k) =>
      k + 3 < ticks.length && ticks.slice(k, k + 4).every(u => u[key] < -threshold));
    return first < 0 ? Infinity : first + 1;
  }
  return {
    d, z, mode, speed, sign, weather, brake, old: Math.round(old),
    cmd: time("command", 0), edge: time("edge", 0), transfer: time("load", 10), curve: time("a", .35),
    speedAtTurn: +ticks[0].v.toFixed(2), exitSpeed: +ticks[71].v.toFixed(2),
    peak: +Math.max(...ticks.map(t => t.force)).toFixed(2), slip: +Math.max(...ticks.map(t => t.slip)).toFixed(2),
    loss: ticks.filter(t => t.force < .02).length, crash: s.crashCause,
  };
}

it.each(["SL", "GS", "SG", "DH"] as const)("reverses on the measured %s course", async d => {
  const c = await loadCourse(d);
  const full = process.env.MEASURE_TRANSFERS === "1";
  const results: ReturnType<typeof reverse>[] = [];
  const starts = full && d === "SL" ? [125, 55, 200, 350, 460] : [125];
  for (const z of starts) {
    for (const mode of ["player", "manual"] as const)
      for (const speed of speeds[d])
        for (const sign of [-1, 1])
          for (const weather of ["clear", "overcast", "snow"] as const)
            for (const brake of [false, true]) {
              if (!full && (weather !== "clear" || brake !== (sign > 0))) continue;
              if (z !== 125 && weather === "overcast") continue;
              results.push(reverse(c, speed, sign, weather, mode, brake, z));
            }
  }
  if (full) {
    mkdirSync("test-results", { recursive: true });
    writeFileSync("test-results/transferts-" + d + ".json", JSON.stringify(results, null, 2));
  }
  for (const r of results) {
    const testCase = JSON.stringify(r);
    expect(r.crash, testCase).toBeUndefined();
    expect(r.cmd, testCase).toBeLessThanOrEqual(4);
    expect(r.edge, testCase).toBeLessThanOrEqual(30);
    expect(r.curve, testCase).toBeLessThanOrEqual(36);
    expect(r.transfer, testCase).toBeLessThanOrEqual(r.z === 125 ? 60 : 72);
    expect(r.exitSpeed, testCase).toBeGreaterThan(0);
    expect(r.peak, testCase).toBeLessThan(d === "SL" ? 4 : 5);
    expect(r.loss, testCase).toBe(0);
  }
}, 60000);
