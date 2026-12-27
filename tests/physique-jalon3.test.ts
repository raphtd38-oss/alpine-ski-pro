// Milestone 3 (ski and snow physics) bench. See docs/JALON3_PHYSIQUE.md.
// Steady turns run on flat snow at a held speed; the jump test runs the
// measured Wengen downhill. Set OUT=path.json to save the measured values.
import { afterAll, describe, expect, it, vi } from "vitest";
import { readFileSync, writeFileSync } from "fs";
import { COURSES, EQUIPMENT, configureMeasuredCourse } from "../src/game/course";
import { initialState, FIXED_DT, stepPhysics } from "../src/game/physics";
import { Race } from "../src/game/race";
import { PoleSimulation } from "../src/game/poles";
import { raceLineControls } from "../src/game/race-line-driver";
import { sampleSnowSurface } from "../src/game/surface";
import { startPose, startGateImpulseFraction } from "../src/game/start-gate";
import type { Discipline } from "../src/game/types";

const flat = vi.hoisted(() => ({ on: false }));
vi.mock("../src/game/course", async (orig) => {
  const real: any = await orig();
  return { ...real,
    terrainHeight: (...a: any[]) => flat.on ? 0 : real.terrainHeight(...a),
    gradient: (...a: any[]) => flat.on ? [0, 0] : real.gradient(...a) };
});
globalThis.fetch = (async (url: URL) => {
  const bytes = readFileSync("public/terrain/" + String(url).split("/").pop());
  return { ok: true, json: async () => JSON.parse(bytes.toString()),
    arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) };
}) as unknown as typeof fetch;

const G = 9.81, DEG = 180 / Math.PI;
const FRICTION_ANGLE = Math.atan(.08);
const measured: Record<string, unknown> = {};
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** Steady turn on flat snow; the speed is held so the turn can settle. */
function steady(d: Discipline, v0: number, steer: number) {
  flat.on = true;
  const course: any = { id: d, length: 1e5, width: 1e4, gates: [] };
  const s: any = initialState(); s.z = 10; s.vz = v0;
  let lat = 0, edge = 0, slip = 0, outerShare = 0, inner = 0, outer = 0, n = 0;
  for (let i = 0; i < 600; i++) {
    stepPhysics(s, { steer: i < 120 ? 0 : steer, tuck: false, brake: false, jump: false }, EQUIPMENT[d], course, FIXED_DT, 1, .3, 0, d);
    const k = v0 / Math.hypot(s.vx, s.vz); s.vx *= k; s.vz *= k;
    if (i < 480) continue;
    const m = s.mechanics, o = m.skis[0].load > m.skis[1].load ? 0 : 1;
    const ux = s.vx / v0, uz = s.vz / v0, side = Math.sign(s.lateralAcceleration) || 1;
    // Force perpendicular to the velocity, positive toward the turn centre.
    const f = m.skis.map((ski: any) => ski.contacts.reduce((a: number, c: any) => a + (c.fx * uz - c.fz * ux) * side, 0));
    lat += s.lateralAcceleration; edge += Math.abs(m.skis[o].roll.angle - m.skis[o].neutralRoll);
    slip += Math.abs(wrap(s.heading - Math.atan2(s.vx, s.vz)));
    outerShare += m.skis[o].load / (m.skis[0].load + m.skis[1].load);
    outer += f[o]; inner += f[1 - o]; n++;
  }
  flat.on = false;
  lat = Math.abs(lat / n); edge /= n;
  const radius = v0 * v0 / lat, ideal = EQUIPMENT[d].radius * Math.cos(edge);
  return { d, v0, steer, g: +(lat / G).toFixed(2), radius: +radius.toFixed(1), ideal: +ideal.toFixed(1),
    ratio: +(radius / ideal).toFixed(2), edgeDeg: +(edge * DEG).toFixed(1), slipDeg: +(slip / n * DEG).toFixed(2),
    outerShare: +(outerShare / n).toFixed(2), innerOverOuter: +(inner / outer).toFixed(2) };
}

/** Radius of a real turn over the one of the sidecut at the same edge angle. A
 * giant slalom racer on 30 to 40 m skis edged at 67 to 69 degrees turns on 16.7
 * to 19.1 m (Sporri et al. 2016), half as wide again as the groove of the
 * sidecut alone; those of super-G and downhill are estimated from the forces
 * measured on racers (docs/VRAIS_VIRAGES.md). */
const ARC_OVER_SIDECUT: Record<Discipline, number> = { SL: 1, GS: 1.5, SG: 1.9, DH: 1.8 };

describe("Ski-snow contact (flat snow, held speed)", () => {
  it("carves on the arc of its sidecut and edge, as wide as real ones, with almost no slip", () => {
    // Faster than the turns the legs lead (docs/SLALOM_CLAVIER.md).
    const rows = ([["SL", 5], ["SL", 6], ["GS", 10], ["GS", 11], ["SG", 16], ["SG", 17], ["DH", 16], ["DH", 17]] as [Discipline, number][])
      .flatMap(([d, v]) => [.3, .45].map(st => steady(d, v, st)));
    measured.carving = rows;
    for (const r of rows) {
      expect(r.ratio / ARC_OVER_SIDECUT[r.d], `${r.d} ${r.v0} m/s steer ${r.steer}`).toBeGreaterThan(.9);
      expect(r.ratio / ARC_OVER_SIDECUT[r.d], `${r.d} ${r.v0} m/s steer ${r.steer}`).toBeLessThan(1.2);
      expect(r.slipDeg, `${r.d} ${r.v0} m/s steer ${r.steer}`).toBeLessThan(2);
    }
  }, 120000);

  it("orders the turn radius by the FIS sidecut at the same speed and steer", () => {
    const rows = (["SL", "GS", "SG", "DH"] as Discipline[]).map(d => steady(d, 9, .45));
    measured.sidecutOrder = rows;
    for (let i = 1; i < rows.length; i++) expect(rows[i].radius).toBeGreaterThan(rows[i - 1].radius);
  }, 60000);

  it("turns at World Cup lateral accelerations within the snow platform and 3 g", () => {
    const rows = ([["SL", 12.5, 1.7], ["GS", 20, 1.7], ["SG", 25, 1.6], ["DH", 28, 1.3]] as [Discipline, number, number][])
      .map(([d, v, min]) => ({ ...steady(d, v, 1), min }));
    measured.fullEdge = rows;
    for (const r of rows) {
      expect(r.g, `${r.d} at ${r.v0} m/s`).toBeGreaterThan(r.min);
      // Best athletes sustain about 3 g (Komissarov 2019, after LeMaster).
      expect(r.g, `${r.d} at ${r.v0} m/s`).toBeLessThan(3);
      // The edge platform cannot hold more than tan(edge + friction angle).
      expect(r.g).toBeLessThan(Math.tan(r.edgeDeg / DEG + FRICTION_ANGLE) * 1.05);
    }
    expect(rows[0].radius).toBeLessThan(10);
  }, 60000);

  it("balances on the outer ski; the inner ski does not brake the turn", () => {
    const rows = ([["SL", 11], ["SL", 13], ["GS", 20]] as [Discipline, number][]).map(([d, v]) => steady(d, v, 1));
    measured.outerSki = rows;
    for (const r of rows) {
      expect(r.g).toBeGreaterThan(1);
      expect(r.outerShare, `${r.d} at ${r.v0} m/s`).toBeGreaterThan(.7);
      expect(r.innerOverOuter, `${r.d} at ${r.v0} m/s`).toBeGreaterThan(-.1);
    }
  }, 60000);
});

/** A crest of the downhill, taken at 140 km/h (m down the course). */
const CREST = 740;

describe("Jumps on the measured Wengen downhill", () => {
  // He takes up the crests of the survey with his legs, as a trained racer does;
  // the jump key makes him spring off them (docs/RECEPTIONS.md).
  it("lands at full speed without a yaw kick and passes every gate", async () => {
    const d: Discipline = "DH";
    await configureMeasuredCourse(new URL("http://localhost/terrain/"), d);
    const course = COURSES[d], race = new Race(course, d), poles = new PoleSimulation(course);
    const s: any = Object.assign(initialState(), startPose(d));
    race.start(true); while (race.phase === "countdown") race.tickCountdown(FIXED_DT);
    let flights = 0, touchdownEdge = 0, flightSlip = 0, landingSlip = 0, vmax = 0, after = 0, longest = 0, airborne = 0, edgeNow = 0, air = 0;
    for (let tick = 0; tick < 40000 && race.phase === "racing"; tick++) {
      const prev = { ...s }, control = { ...raceLineControls(s, course, race.nextGate), jump: s.z > CREST && s.z < CREST + 20 };
      const snow = sampleSnowSurface(s.x, s.z, course, "clear");
      stepPhysics(s, { ...control, push: control.push || race.launchTime < 2.6 }, EQUIPMENT[d], course, FIXED_DT, snow.grip, snow.ice, snow.depth, d);
      race.launchTime += FIXED_DT;
      const f = startGateImpulseFraction(d, prev.z, s.z, prev.x, s.x);
      if (f !== null) race.openStartGate(f, FIXED_DT);
      poles.update(prev, s, FIXED_DT);
      if (poles.lastBannerCrash) race.registerBannerCrash(poles.lastBannerGate);
      race.update(prev, s, FIXED_DT, control.tuck);
      const m = s.mechanics, slip = Math.abs(wrap(s.heading - Math.atan2(s.vx, s.vz)));
      vmax = Math.max(vmax, Math.hypot(s.vx, s.vz));
      // Air time from the snow loads alone, so the bench also runs on older engines.
      air = m.skis[0].load + m.skis[1].load > 15 ? 0 : air + FIXED_DT;
      if (air > .3) {
        if (air - FIXED_DT <= .3) flights++;
        longest = Math.max(longest, air);
        flightSlip = Math.max(flightSlip, slip);
        after = .4 / FIXED_DT;
      } else if (after > 0) { after--; landingSlip = Math.max(landingSlip, slip); }
      // Edge angle of the skis when a flight longer than 0.3 s ends.
      if (air === 0 && airborne > .3) touchdownEdge = Math.max(touchdownEdge, edgeNow);
      airborne = air;
      edgeNow = Math.max(...m.skis.map((ski: any) => Math.abs(ski.roll.angle - ski.neutralRoll)));
    }
    const r = { valid: race.result?.valid ?? false, time: race.result?.time, passed: race.gateStatus.filter(g => g === "passed").length,
      gates: course.gates.length, flights, longestFlightS: +longest.toFixed(2), vmaxKmh: +(vmax * 3.6).toFixed(1),
      touchdownEdgeDeg: +(touchdownEdge * DEG).toFixed(1), flightSlipDeg: +(flightSlip * DEG).toFixed(1), landingSlipDeg: +(landingSlip * DEG).toFixed(1) };
    measured.wengen = r;
    expect(r.passed).toBe(r.gates);
    expect(r.valid).toBe(true);
    expect(r.vmaxKmh).toBeGreaterThan(110);
    expect(r.flights).toBeGreaterThan(0);
    // Skis flattened before touchdown, aligned with the flight, no yaw kick.
    expect(r.touchdownEdgeDeg).toBeLessThan(12);
    expect(r.flightSlipDeg).toBeLessThan(15);
    expect(r.landingSlipDeg).toBeLessThan(15);
  }, 120000);

  // Not a test: OUT=path.json saves the values measured above.
  afterAll(() => {
    if (process.env.OUT) writeFileSync(process.env.OUT, JSON.stringify(measured, null, 1));
  });
});
