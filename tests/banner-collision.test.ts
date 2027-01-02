import { describe, expect, it } from "vitest";
import {
  BANNER_CRASH_THRESHOLD, BANNER_PANEL_WIDTH_M,
  detectBannerContact,
} from "../src/game/banner-contact";
import { PANEL_RELEASE_NS, PoleSimulation } from "../src/game/poles";
import { TOTAL_MASS } from "../src/game/athlete/dynamics";
import { initialState, FIXED_DT, stepPhysics } from "../src/game/physics";
import { COURSES, EQUIPMENT } from "../src/game/course";
import { Race } from "../src/game/race";

const gate = { id: 0, x: 0, z: 10, width: 7.6 };
const course = { ...COURSES.SG, length: 100, gates: [gate] };
const poleX = gate.width / 2;
const crossing = (x: number, height = 0) => ({
  before: { ...initialState(), x, z: 9, height, vx: 0, vz: 24 },
  after: { ...initialState(), x, z: 11, height, vx: 0, vz: 24 },
});

describe("Banner contact / passability at 30% depth", () => {
  it("retains a fully OPEN racing corridor", () => {
    const {before,after} = crossing(0);
    expect(detectBannerContact(before,after,gate)).toBeNull();
  });

  it("bends a near-pole brush and a 29% fabric intrusion, but no fall", () => {
    for(const x of [poleX - 0.25, poleX + BANNER_PANEL_WIDTH_M * 0.29]) {
      const {before,after}=crossing(x);
      const hit=detectBannerContact(before,after,gate);
      expect(hit).not.toBeNull();
      expect(hit?.crash).toBe(false);
    }
  });

  it("requires a crash above 30% intrusion on EITHER side", () => {
    expect(BANNER_CRASH_THRESHOLD).toBe(0.30);
    for (const side of [-1,1]) {
      const shallow = crossing(side * (poleX + BANNER_PANEL_WIDTH_M * 0.30));
      const deep = crossing(side * (poleX + BANNER_PANEL_WIDTH_M * 0.31));
      expect(detectBannerContact(shallow.before,shallow.after,gate)?.crash).toBe(false);
      expect(detectBannerContact(deep.before,deep.after,gate)?.crash).toBe(true);
    }
  });

  it("does not trigger if the racer jumps completely above the textile", () => {
    const {before,after}=crossing(poleX+0.7, 2.8);
    expect(detectBannerContact(before,after,gate)).toBeNull();
  });

  it("a light hit bends the panel without a fall", () => {
    // Both shafts go down and stand up again: tests/piquets.test.ts.
    const sim = new PoleSimulation(course);
    const {before,after}=crossing(poleX + 0.25);
    sim.update(before,after,FIXED_DT);
    expect(sim.lastBannerHit).toBe(true);
    expect(sim.lastBannerCrash).toBe(false);
    expect(after.gateCrashElapsed).toBe(-1);
    expect(sim.poles[1].impacts).toBe(1);
  });

  it("opens under a deep hit, which marks a race miss and throws him without stopping him", () => {
    const sim = new PoleSimulation(course);
    const race=new Race(course,"SG");
    race.phase="racing";
    const {before,after}=crossing(poleX+0.65);
    sim.update(before,after,FIXED_DT);
    expect(sim.lastBannerCrash).toBe(true);
    // A panel comes off at 70 N·s at most, less than a metre a second for him.
    expect(after.z).toBe(11);
    expect(after.vz).toBeLessThan(24);
    expect(after.vz).toBeGreaterThan(24-PANEL_RELEASE_NS/TOTAL_MASS-1e-6);
    expect(after.fallen).toBeGreaterThan(2.8);
    expect(after.gateCrashElapsed).toBeGreaterThanOrEqual(0);
    expect(after.crashCause).toBe("banner");
    race.registerBannerCrash(sim.lastBannerGate);
    race.update(before,after,FIXED_DT,false);
    expect(race.gateStatus).toEqual(["missed"]);
    expect(race.missed).toBe(1);
    race.registerBannerCrash(gate.id);
    expect(race.missed).toBe(1);
  });

  it("the severe impact timeline is run by 120Hz physics not render FPS", () => {
    const s={...initialState(), crashCause:"banner" as const, gateCrashElapsed:.10, gateCrashSide:1, fallen:2.0};
    stepPhysics(s,{steer:0,tuck:false,brake:false,jump:false},EQUIPMENT.SG,COURSES.SG,FIXED_DT);
    expect(s.gateCrashElapsed).toBeCloseTo(.10+FIXED_DT,6);
  });
});

