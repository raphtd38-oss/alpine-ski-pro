import { describe, expect, it, beforeAll } from "vitest";
import { readFileSync } from "fs";
import { COURSES, EQUIPMENT, configureMeasuredCourse, courseCenterX, courseHalfWidth, terrainHeight, measuredTerrain } from "../src/game/course";
import { initialState, FIXED_DT, stepPhysics } from "../src/game/physics";
import { Race } from "../src/game/race";
import { PoleSimulation } from "../src/game/poles";
import { raceLineControls } from "../src/game/race-line-driver";
import { sampleSnowSurface } from "../src/game/surface";
import { hasStartHouse, startPose, startGateImpulseFraction } from "../src/game/start-gate";
import { turningPole } from "../src/game/gate-geometry";
import { gateWorld } from "../src/game/gate-frame";
import { GATE_SETS } from "../src/game/measured-gate-sets";
import { MEASURED_SITES } from "../src/game/veneto-terrain";
import type { Discipline, Gate } from "../src/game/types";

/** Replaces the beta-scene acceptance tests removed with src/slalom-preview.ts
 * and src/speed-preview.ts (tests/gs-dh.test.ts, slalom-clean-runs,
 * slalom-session): the same checks (own terrain, own skis, FIS gate set,
 * every gate passed by a driven run with unmodified physics) now run on the
 * measured courses of the main game. */
globalThis.fetch = (async (url: URL) => {
  const bytes = readFileSync("public/terrain/" + String(url).split("/").pop());
  return { ok: true, json: async () => JSON.parse(bytes.toString()),
    arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) };
}) as unknown as typeof fetch;
const base = new URL("http://localhost/terrain/");

/** Test-only racer: the inspector race-line driver with a speed cap. It has
 * the player's four inputs; no state, gate or terrain is altered. */
function descent(d: Discipline, cap?: number) {
  const course = COURSES[d], race = new Race(course, d), poles = new PoleSimulation(course);
  const s = Object.assign(initialState(), startPose(d));
  race.start(true); while (race.phase === "countdown") race.tickCountdown(FIXED_DT);
  let vmax = 0;
  for (let tick = 0; tick < 40000 && race.phase === "racing"; tick++) {
    const prev = { ...s }, control = raceLineControls(s, course, race.nextGate);
    const v = Math.hypot(s.vx, s.vz);
    if (cap !== undefined && v > cap) { control.tuck = false; control.brake = true; }
    const snow = sampleSnowSurface(s.x, s.z, course, "clear");
    stepPhysics(s, { ...control, push: control.push || race.launchTime < 2.6 }, EQUIPMENT[d], course, FIXED_DT, snow.grip, snow.ice, snow.depth, d);
    race.launchTime += FIXED_DT;
    const f = startGateImpulseFraction(d, prev.z, s.z, prev.x, s.x);
    if (f !== null) race.openStartGate(f, FIXED_DT);
    poles.update(prev, s, FIXED_DT);
    if (poles.lastBannerCrash) race.registerBannerCrash(poles.lastBannerGate);
    race.update(prev, s, FIXED_DT, control.tuck);
    vmax = Math.max(vmax, v);
  }
  const result = { valid: race.result?.valid ?? false, time: race.result?.time ?? Infinity,
    passed: race.gateStatus.filter(g => g === "passed").length, gates: course.gates.length,
    startGate: race.startGateImpulseTime !== null, vmaxKmh: +(vmax * 3.6).toFixed(1) };
  console.info("Measured course run", JSON.stringify({ d, cap, ...result }));
  return result;
}

const geometry = {
  // FIS ICR: SL gates 4-6 m, 6-13 m between turning poles, 30-35 % of the
  // vertical drop +/- 3 direction changes; GS gates 4-8 m, turning poles at
  // least 10 m apart, 11-15 % direction changes; DH gates at least 8 m.
  SL: { width: [4, 6], pole: [6, 13], changes: [.27, .38], dropM: 214 },
  GS: { width: [4, 8], pole: [10, Infinity], changes: [.11, .15], dropM: 420 },
  DH: { width: [8, 12], pole: [30, Infinity], changes: [0, 1], dropM: 527 },
} as const;

for (const d of ["SL", "GS", "DH"] as const) describe(`Measured ${d} course`, () => {
  beforeAll(async () => { await configureMeasuredCourse(base, d); });
  it("is set on its own measured site with a timed start house", () => {
    const c = COURSES[d], t = measuredTerrain(c)!, site = MEASURED_SITES[c.site!];
    expect(t.site).toBe(c.site);
    expect(t.meta.startElevation).toBeCloseTo(site.startElevation, 6);
    expect(-terrainHeight(courseCenterX(c.length, c), c.length, c)).toBeCloseTo(geometry[d].dropM, 0);
    expect(hasStartHouse(d)).toBe(true);
    expect(EQUIPMENT[d].id).toBe(d);
  });
  it("follows the FIS gate geometry of the reference race", () => {
    const c = COURSES[d], g = geometry[d], spec = GATE_SETS[d];
    expect(c.gates).toHaveLength(spec.gates);
    const turns = c.gates.filter(x => x.turning !== false).length;
    expect(turns).toBe(spec.directionChanges);
    const share = turns / g.dropM;
    expect(share).toBeGreaterThanOrEqual(g.changes[0]);
    expect(share).toBeLessThanOrEqual(g.changes[1]);
    for (const [i, gate] of c.gates.entries()) {
      expect(gate.width).toBeGreaterThanOrEqual(g.width[0]);
      expect(gate.width).toBeLessThanOrEqual(g.width[1]);
      expect(Number.isFinite(gate.heading)).toBe(true);
      expect(gate.gateKind === "slalom").toBe(d === "SL");
      if (i) expect(gate.z).toBeGreaterThan(c.gates[i - 1].z);
      // Both poles stay inside the measured nets.
      for (const side of [-1, 1]) {
        const p = gateWorld(gate, side * gate.width / 2, 0);
        const local = p.x - courseCenterX(p.z, c);
        expect(Math.abs(local)).toBeLessThan(courseHalfWidth(p.z, local, c) * 1.6);
      }
    }
    // ICR 801.2.3 exceptions (added after the PR 97 review, which asked for
    // the hairpins, vertical combinations and delayed gates of a World Cup
    // slalom, ICR 803.2): gates of one combination stand 0.75-1 m apart and
    // are checked in tests/trace-fis.test.ts; a delayed gate is 13-18 m from
    // the previous turning pole. Every other pair keeps the 6-13 m rule.
    const combined = (a: Gate, b: Gate) => !!a.vertical && !!b.vertical && a.combination?.index === b.combination?.index;
    // Measured on the snow, as a setter's tape does: on the Planai, up to 28°
    // steep, two poles stand a tenth further apart than on a map.
    const apart = c.gates.map((gate, i) => {
      if (!i) return 0;
      const a = turningPole(c.gates[i - 1]), b = turningPole(gate);
      return Math.hypot(b.x - a.x, b.z - a.z, terrainHeight(b.x, b.z, c) - terrainHeight(a.x, a.z, c));
    });
    const spacing = apart.slice(1).filter((_, i) => !combined(c.gates[i], c.gates[i + 1])
      && !(d === "SL" && c.gates[i + 1].combination?.kind === "delay"));
    expect(Math.min(...spacing)).toBeGreaterThanOrEqual(g.pole[0]);
    expect(Math.max(...spacing)).toBeLessThanOrEqual(g.pole[1]);
    for (const [i, gate] of c.gates.entries()) if (i && gate.combination?.kind === "delay" && d === "SL") {
      expect(apart[i]).toBeGreaterThanOrEqual(13);
      expect(apart[i]).toBeLessThanOrEqual(18);
    }
  });
});

describe("Measured courses: every gate passed with unmodified physics", () => {
  // Reference run times (docs/CARTES_MESUREES.md): SL Schladming 2026 about
  // 57 s per run, GS Adelboden 2026 about 75.6 s per run. The current
  // physics holds these sets at the speeds below (SL turns at 2.5-3 g, a
  // DH landing above about 85 km/h and full World Cup speed need milestone 3).
  const runs: [Discipline, number | undefined, number, number][] = [
    ["SL", 7, 60, 95], ["SL", 8, 50, 90],
    ["GS", undefined, 65, 110], ["GS", 18, 65, 110],
    ["DH", 20, 90, 160], ["DH", 22, 85, 150],
  ];
  for (const [d, cap, lo, hi] of runs) it(`${d} ${cap === undefined ? "racing" : `capped at ${cap} m/s`}`, async () => {
    await configureMeasuredCourse(base, d);
    const r = descent(d, cap);
    expect(r.startGate).toBe(true);
    expect(r.passed).toBe(r.gates);
    expect(r.valid).toBe(true);
    expect(r.time).toBeGreaterThan(lo);
    expect(r.time).toBeLessThan(hi);
  }, 120000);
});
