// Milestone 2: the measured Cortina course (LiDAR Veneto 5 m, ESA WorldCover
// 10 m, regional relief) and its 43-gate Super-G. See docs/JALON2_CORTINA.md.
import { beforeAll, describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { COURSES, EQUIPMENT, configureVenetoCourse, courseEdgeDistance, courseHalfWidth } from "../src/game/course";
import { activeVenetoTerrain } from "../src/game/veneto-terrain";
import { activeCortinaSurroundings, CORRIDOR_LIMITS } from "../src/game/cortina-surroundings";
import { CORTINA_SG_SET } from "../src/game/cortina-superg-set";
import { gateSpacing } from "../src/game/course-v4";
import { gateWorld } from "../src/game/gate-frame";
import { initialState, FIXED_DT, stepPhysics } from "../src/game/physics";
import { Race } from "../src/game/race";
import { PoleSimulation } from "../src/game/poles";
import { raceLineControls } from "../src/game/race-line-driver";
import { sampleSnowSurface } from "../src/game/surface";
import { startGateImpulseFraction } from "../src/game/start-gate";

/** Women's Olympic Super-G, Cortina, 12 Feb 2026: winner 1:23.41 (FIS codex 5183). */
const REAL_WINNER_S = 83.41;

beforeAll(async () => {
  (globalThis as any).fetch = async (u: URL) => {
    const b = readFileSync(u);
    return { ok: true, arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength),
      json: async () => JSON.parse(b.toString()) };
  };
  await configureVenetoCourse(new URL("../public/terrain/", import.meta.url));
});

function descent(style: "reference" | "cautious" | "fast") {
  const course = COURSES.SG, race = new Race(course, "SG"), poles = new PoleSimulation(course), s = initialState();
  race.start(true); while (race.phase === "countdown") race.tickCountdown(FIXED_DT);
  let vmax = 0;
  for (let tick = 0; tick < 24000 && race.phase === "racing"; tick++) {
    const prev = { ...s };
    const control = raceLineControls(s, course, race.nextGate);
    const v = Math.hypot(s.vx, s.vz);
    // Same three styles as tests/browser/veneto-lidar.spec.ts.
    if (style === "cautious" && v > 22) { control.tuck = false; control.brake = true; }
    if (style === "fast" && v < 27 && !control.brake && Math.abs(control.steer) < .5) control.tuck = true;
    const snow = sampleSnowSurface(s.x, s.z, course, "clear");
    stepPhysics(s, { ...control, push: control.push || race.launchTime < 2.6 }, EQUIPMENT.SG, course, FIXED_DT, snow.grip, snow.ice, snow.depth);
    race.launchTime += FIXED_DT;
    const f = startGateImpulseFraction("SG", prev.z, s.z, prev.x, s.x);
    if (f !== null) race.openStartGate(f, FIXED_DT);
    poles.update(prev, s, FIXED_DT);
    if (poles.lastBannerCrash) race.registerBannerCrash(poles.lastBannerGate);
    race.update(prev, s, FIXED_DT, control.tuck);
    vmax = Math.max(vmax, Math.hypot(s.vx, s.vz));
  }
  return { valid: race.result?.valid ?? false, time: race.result?.time ?? Infinity,
    passed: race.gateStatus.filter(g => g === "passed").length, vmaxKmh: vmax * 3.6 };
}

describe("Measured Cortina Super-G (milestone 2)", () => {
  it("bounds the nets by the measured forest edges", () => {
    const c = COURSES.SG, t = activeVenetoTerrain()!, env = activeCortinaSurroundings()!;
    let inside = 0, bounded = 0, checked = 0;
    for (let z = 0; z <= c.length; z += 10) for (const side of [-1, 1]) {
      const half = courseHalfWidth(z, side, c);
      expect(half).toBeGreaterThanOrEqual(CORRIDOR_LIMITS.min);
      expect(half).toBeLessThanOrEqual(CORRIDOR_LIMITS.max);
      if (half >= CORRIDOR_LIMITS.max - .5 || half <= CORRIDOR_LIMITS.min + .5) continue;
      // Between the limits the net stands in the clear, with the forest just beyond.
      const dz = 2, m = (t.center(z + dz) - t.center(z - dz)) / (2 * dz), n = Math.hypot(1, m);
      const at = (r: number) => env.forest(...t.unproject(t.center(z) + side * r / n, z - side * r * m / n));
      checked++;
      if (at(half - 2) <= .5) inside++;
      if ([4, 8, 12, 16].some(d => at(half + d) > .5)) bounded++;
    }
    expect(checked).toBeGreaterThan(60);
    expect(inside / checked).toBeGreaterThan(.95);
    // Measured: 0.67 (smoothing keeps the nets straight where the edge is ragged).
    expect(bounded / checked).toBeGreaterThan(.6);
  });

  it("sets the 2026 count: 43 gates, 39 direction changes, FIS spacing, inside the nets", () => {
    const c = COURSES.SG, gates = c.gates;
    expect(gates).toHaveLength(43);
    expect(gates.filter(g => g.turning)).toHaveLength(39);
    expect(gates.every(g => g.width >= 6 && g.width <= 8)).toBe(true);
    expect(gateSpacing(gates).slice(1).every(g => g.turningPoleDistanceM! >= CORTINA_SG_SET.minTurningPoleGapM)).toBe(true);
    for (const g of gates) for (const side of [-1, 1]) {
      const pole = gateWorld(g, side * g.width / 2, 0);
      expect(courseEdgeDistance(pole.x, pole.z, c)).toBeLessThan(-(CORTINA_SG_SET.netClearanceM - 1));
    }
    expect(c.length).toBeCloseTo(activeVenetoTerrain()!.finishZ, 6);
  });

  it("joins the regional Dolomites relief to the LiDAR without a step", () => {
    const t = activeVenetoTerrain()!, env = activeCortinaSurroundings()!, m = t.meta;
    const [i0, j0, i1, j1] = env.meta.lidarInner;
    const lidar = (e: number, n: number) => {
      const [x, z] = t.project(e, n); return t.height(x, z) + m.startElevation;
    };
    // The regional cells bordering the rendered LiDAR rectangle share its
    // vertices: every regional node on its edge is a native LiDAR node (the
    // inner nodes are raw LiDAR; only the race lane, far inside, is groomed).
    let worst = 0;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      if (i !== i0 && i !== i1 && j !== j0 && j !== j1) continue;
      const p = env.node(i, j);
      worst = Math.max(worst, Math.abs(p.h - lidar(p.e, p.n)));
    }
    expect(worst).toBeLessThan(.051); // decimetre storage
    // The rectangle lies on whole 50 m cells, inside the 5 m LiDAR raster.
    expect(env.node(i0, j0).e).toBeCloseTo(m.east, 6);
    expect(env.node(i0, j0).n).toBeCloseTo(m.north, 6);
    expect(env.node(i1, j1).e).toBeLessThanOrEqual(m.east + 5 * (m.columns - 1));
    expect(env.node(i1, j1).n).toBeGreaterThanOrEqual(m.north - 5 * (m.rows - 1));
    // Just outside, the blend leaves no step with the LiDAR edge.
    const steps: number[] = [];
    for (let i = i0; i <= i1; i++) steps.push(Math.abs(env.node(i, j0 - 1).h - env.node(i, j0).h),
      Math.abs(env.node(i, j1 + 1).h - env.node(i, j1).h));
    steps.sort((a, b) => a - b);
    expect(steps[Math.floor(steps.length / 2)]).toBeLessThan(25); // one 50 m cell of ~25 % slope
    expect(Math.max(...[0, 1, 2, 3].map(i => env.elevation(m.start[0] + 4000 * i, m.start[1] + 12000)))).toBeGreaterThan(2400);
  });

  it("is raced clean at race speed by the three test styles", () => {
    const runs = (["reference", "cautious", "fast"] as const).map(descent);
    for (const r of runs) {
      expect(r.valid).toBe(true);
      expect(r.passed).toBe(43);
    }
    const reference = runs[0];
    // The test driver caps lateral acceleration at 0.6 g (race-line-driver.ts),
    // so it stays slower than the 2026 winner; within 25 % of 1:23.41.
    expect(reference.time).toBeLessThan(REAL_WINNER_S * 1.25);
    expect(reference.time).toBeGreaterThan(REAL_WINNER_S * .9);
    expect(reference.vmaxKmh).toBeGreaterThan(85);
  }, 120000);
});
