import { describe, it, expect } from "vitest";
import { initialState, stepPhysics, FIXED_DT } from "../src/game/physics";
import { COURSES, EQUIPMENT, courseCenterX } from "../src/game/course";
import { beginMajorCrash, RETIREMENT_SECONDS } from "../src/game/crash";
import { PoleSimulation, straddledPole } from "../src/game/poles";
import { Race } from "../src/game/race";
import { turnSide } from "../src/game/gate-geometry";
import { STANCE_HALF } from "../src/game/athlete/anatomy";
import { slideVelocity, suitFriction, SUIT_SNOW_FRICTION, LYING_BODY_DRAG_M2 } from "../src/game/crash-slide";
import type { Gate } from "../src/game/types";

// Milestone 5 (docs/JALON5_COLLISIONS.md): a pole between the feet is a
// straddle and a missed gate; a brush beside the boots never makes a fall;
// a fallen body slides under Coulomb friction of the suit and air drag.

const G = 9.81, AIR = 1.05, MASS = 88;
const single = (gate: Partial<Gate> = {}) => ({ ...COURSES.SG, gates: [{ id: 0, x: 0, z: 10, width: 7.6, ...gate }], length: 100 });
const poleX = (g: Gate) => turnSide(g) * g.width / 2;

/** Straight pass at constant velocity; `offset` = skier centre to turning
 * pole, positive toward the inside of the opening. */
function pass(course: ReturnType<typeof single>, offset: number, speed: number) {
  const g = course.gates[0], sim = new PoleSimulation(course);
  let a = { ...initialState(), x: poleX(g) - turnSide(g) * offset, z: 8, vz: speed };
  let straddle = -1, worst: string | undefined;
  for (let i = 0; i < 60; i++) {
    const b = { ...a, z: a.z + a.vz * FIXED_DT, x: a.x + a.vx * FIXED_DT };
    sim.update(a, b, FIXED_DT);
    if (sim.lastStraddleGate >= 0) straddle = sim.lastStraddleGate;
    if (sim.lastContactLevel === "violent" || (sim.lastContactLevel && !worst)) worst = sim.lastContactLevel;
    a = b;
    if (a.crashCause) break;
  }
  return { state: a, straddle, worst, loss: 1 - Math.hypot(a.vx, a.vz) / speed };
}

describe("straddle (enfourchement)", () => {
  it("detects a pole passing between the boots, not beside them or under a jump", () => {
    const at = (x: number, z: number, height = 0) => ({ x, z, heading: 0, height });
    expect(straddledPole(at(0, 9.9), at(0, 10.1), .1, 10)).toBeCloseTo(.1, 6);
    expect(straddledPole(at(0, 9.9), at(0, 10.1), -.18, 10)).toBeCloseTo(-.18, 6);
    expect(straddledPole(at(0, 9.9), at(0, 10.1), STANCE_HALF + .01, 10)).toBeNull();
    expect(straddledPole(at(0, 9.9), at(0, 9.95), 0, 10)).toBeNull();          // pole still ahead
    expect(straddledPole(at(0, 9.9), at(0, 10.1, 1.7), 0, 10)).toBeNull();     // airborne over it
  });

  it("a speed-gate pole between the feet is a fall at every racing speed", () => {
    const course = single();
    for (const speed of [10, 18, 26, 34])
      for (const offset of [-STANCE_HALF + .03, -.1, 0, .1, STANCE_HALF - .03]) {
        const r = pass(course, offset, speed);
        expect(r.straddle, `${speed} m/s, ${offset} m`).toBe(0);
        expect(r.state.crashCause, `${speed} m/s, ${offset} m`).toBe("pole");
      }
  });

  it("a slalom pole between the feet is knocked down without a fall but the gate is missed", () => {
    const course = single({ gateKind: "slalom", width: 4.5 });
    for (const speed of [8, 12, 16]) {
      const r = pass(course, 0, speed);
      expect(r.straddle).toBe(0);
      expect(r.state.crashCause).toBeUndefined();
    }
  });

  it("the race judges a straddled gate missed once, even after the centre crossed it", () => {
    const course = { ...COURSES.SG, gates: [{ id: 0, x: 0, z: 10, width: 7.6 }, { id: 1, x: 0, z: 40, width: 7.6 }], length: 100 };
    const race = new Race(course, "SG");
    race.registerStraddle(0);
    expect(race.missed).toBe(0);                                     // not racing yet
    race.phase = "racing";
    race.registerStraddle(0);
    expect(race.gateStatus).toEqual(["missed", "pending"]);
    expect(race.missed).toBe(1);
    expect(race.nextGate).toBe(1);
    race.registerStraddle(0);
    expect(race.missed).toBe(1);
    race.gateStatus[1] = "passed"; race.nextGate = 2;
    race.registerStraddle(1);
    expect(race.gateStatus[1]).toBe("missed");
    expect(race.missed).toBe(2);
    expect(race.nextGate).toBe(2);
  });
});

describe("brush (effleurement) is never a fall", () => {
  it("boots clear of the pole by 2 cm to 60 cm: no fall at any speed, little speed lost", () => {
    const course = single();
    for (const speed of [8, 14, 20, 26, 32, 36])
      for (const clearance of [.02, .05, .1, .2, .35, .6]) {
        const r = pass(course, STANCE_HALF + clearance, speed);
        expect(r.state.crashCause, `${speed} m/s, ${clearance} m`).toBeUndefined();
        expect(r.straddle).toBe(-1);
        expect(r.worst).not.toBe("violent");
        expect(r.loss, `${speed} m/s, ${clearance} m`).toBeLessThan(.02);
      }
  });
});

describe("physical slide of a fallen body", () => {
  const step = (v: number, slope: number, ice = 0, depth = 0) =>
    slideVelocity(0, v, 0, -Math.tan(slope), ice, depth, 0, FIXED_DT).vz;       // +z is downhill
  const dragOf = (surface: number) => .5 * AIR * LYING_BODY_DRAG_M2 * surface ** 2 / MASS;

  it("decelerates by μ g + drag on the flat, less on ice, more in soft snow", () => {
    const v = 20, dv = (v - step(v, 0)) / FIXED_DT;
    expect(dv).toBeCloseTo(SUIT_SNOW_FRICTION * G + dragOf(v), 6);
    expect(suitFriction(1, 0)).toBeLessThan(SUIT_SNOW_FRICTION);
    expect(suitFriction(0, 1)).toBeGreaterThan(SUIT_SNOW_FRICTION);
  });

  it("follows a = g (sin θ − μ cos θ) − drag along the fall line, projected on the plan", () => {
    for (const deg of [10, 15, 25, 35]) {
      const th = deg * Math.PI / 180, vh = 15, vs = vh / Math.cos(th);
      const a = G * (Math.sin(th) - SUIT_SNOW_FRICTION * Math.cos(th)) - dragOf(vs);
      // Within O(dt): drag is evaluated after the gravity increment.
      expect((step(vh, th) - vh) / FIXED_DT, `${deg}°`).toBeCloseTo(a * Math.cos(th), 2);
    }
  });

  it("stays at rest inside the friction cone and slides again beyond it, to the terminal speed", () => {
    const cone = Math.atan(SUIT_SNOW_FRICTION);
    let v = 0;
    for (let i = 0; i < 1200; i++) v = step(v, cone - .01);
    expect(v).toBe(0);
    const th = cone + .1;
    for (let i = 0; i < 120 * 120; i++) v = step(v, th);
    const terminal = Math.sqrt(2 * MASS * G * (Math.sin(th) - SUIT_SNOW_FRICTION * Math.cos(th)) / (AIR * LYING_BODY_DRAG_M2));
    expect(v / Math.cos(th)).toBeCloseTo(terminal, 1);
  });

  it("friction never reverses a slide across the slope", () => {
    let v = { vx: 6, vz: 0 };
    for (let i = 0; i < 600; i++) {
      v = slideVelocity(v.vx, v.vz, 0, 0, 0, 0, 0, FIXED_DT);
      expect(v.vx).toBeGreaterThanOrEqual(0);
    }
    expect(v.vx).toBe(0);
  });
});

describe("end of a run after a fall", () => {
  it("gives the retirement 4 s after the fall while the body slides on", () => {
    const course = COURSES.SL, race = new Race(course, "SL");
    race.phase = "racing"; race.startGateOpened = true; race.launchTime = 2;
    // The steepest straight of the slalom, where a body keeps sliding.
    const z = 200;
    const s = { ...initialState(), z, x: courseCenterX(z, course), vx: 0, vz: 12 };
    beginMajorCrash(s, "edge", 1, .7);
    let shown = NaN, time = NaN;
    for (let i = 1; i <= 120 * 8; i++) {
      const before = { ...s };
      stepPhysics(s, { steer: 0, tuck: false, brake: false, jump: false }, EQUIPMENT.SL, course, FIXED_DT, 1, .6, 0);
      race.update(before, s, FIXED_DT, false);
      if (race.result && Number.isNaN(shown)) { shown = i * FIXED_DT; time = race.result.time; }
    }
    expect(shown).toBeCloseTo(RETIREMENT_SECONDS, 1);
    expect(race.result).toMatchObject({ valid: false, retirement: "edge" });
    // Four seconds later the body still slides, and the result has not moved.
    expect(race.phase).toBe("racing");
    expect(Math.hypot(s.vx, s.vz)).toBeGreaterThan(.6);
    expect(race.result!.time).toBe(time);
    expect(race.frames.at(-1)!.t).toBeGreaterThan(shown + 3);
  });
});
