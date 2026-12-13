// Milestone 2: the measured Cortina course (LiDAR Veneto 5 m, ESA WorldCover
// 10 m, regional relief) and its 43-gate Super-G. See docs/JALON2_CORTINA.md.
import { beforeAll, describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { COURSES, EQUIPMENT, configureVenetoCourse, courseEdgeDistance, courseHalfWidth } from "../src/game/course";
import { activeVenetoTerrain, START_PLATFORM } from "../src/game/veneto-terrain";
import { activeCortinaSurroundings, CORRIDOR_LIMITS } from "../src/game/cortina-surroundings";
import { CORTINA_SG_SET } from "../src/game/cortina-superg-set";
import { gateSpacing } from "../src/game/course-v4";
import { gateWorld } from "../src/game/gate-frame";
import { initialState, FIXED_DT, stepPhysics } from "../src/game/physics";
import { Race } from "../src/game/race";
import { PoleSimulation } from "../src/game/poles";
import { raceLineControls } from "../src/game/race-line-driver";
import { sampleSnowSurface } from "../src/game/surface";
import { ALPINE_START_GATE, fromStartFrame, startGateImpulseFraction, startHeading, startPose, toStartFrame } from "../src/game/start-gate";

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
  // The racer waits in the start house, which faces the measured piste.
  const course = COURSES.SG, race = new Race(course, "SG"), poles = new PoleSimulation(course),
    s = Object.assign(initialState(), startPose("SG"));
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
  it("bounds the nets by the measured forest edges and rock walls", () => {
    const c = COURSES.SG, t = activeVenetoTerrain()!, env = activeCortinaSurroundings()!, L = CORRIDOR_LIMITS;
    let inside = 0, bounded = 0, checked = 0, walls = 0;
    for (let z = 0; z <= c.length; z += 10) for (const side of [-1, 1]) {
      const half = courseHalfWidth(z, side, c);
      expect(half).toBeGreaterThanOrEqual(L.wallMin);
      expect(half).toBeLessThanOrEqual(L.max);
      const dz = 2, m = (t.center(z + dz) - t.center(z - dz)) / (2 * dz), n = Math.hypot(1, m);
      const point = (r: number, zz = z): [number, number] => [t.center(zz) + side * r / n, zz - side * r * m / n];
      const forest = (r: number) => env.forest(...t.unproject(...point(r)));
      // A rock wall: the measured relief rising steeper than 45 deg away from the piste.
      const wallNear = (zz: number) => Array.from({ length: 13 }, (_, i) => half + i).some(r =>
        (t.height(...point(r + 2, zz)) - t.height(...point(r - 2, zz))) / 4 > L.wallGrade);
      if (half < L.min - .5) {
        // Only a rock wall brings the nets this close (the envelope is smoothed over 40 m).
        walls++;
        expect([-20, -10, 0, 10, 20].some(d => wallNear(z + d)), `z ${z} side ${side} half ${half}`).toBe(true);
        continue;
      }
      if (half >= L.max - .5 || half <= L.min + .5) continue;
      // Between the limits the net stands in the clear, with the forest or a wall just beyond.
      checked++;
      if (forest(half - 2) <= .5) inside++;
      if ([4, 8, 12, 16].some(d => forest(half + d) > .5) || wallNear(z)) bounded++;
    }
    expect(walls).toBeGreaterThan(5); // measured 11: the Tofane Schuss runs along a rock wall
    expect(checked).toBeGreaterThan(60);
    expect(inside / checked).toBeGreaterThan(.95);
    // Measured: 0.68 (smoothing keeps the nets straight where the edge is ragged).
    expect(bounded / checked).toBeGreaterThan(.6);
  });

  it("sets the 2026 count: 43 gates, 39 direction changes, FIS spacing, inside the nets", () => {
    const c = COURSES.SG, gates = c.gates;
    expect(gates).toHaveLength(43);
    expect(gates.filter(g => g.turning)).toHaveLength(39);
    expect(gates.every(g => g.width >= 6 && g.width <= 8)).toBe(true);
    // ICR 1001.3.4: 25 m between turning poles; ICR 1003.1.1: at least 15 m
    // before a delayed gate. (Before the PR 97 review this test asked 25 m
    // everywhere: the old set had no delayed gate. The course setter now
    // places one, as World Cup setters do; tests/trace-fis.test.ts checks
    // the same limits on the 3D distance along the snow.)
    const gap = (g: (typeof gates)[number]) => g.combination?.kind === "delay" ? 15 : CORTINA_SG_SET.minTurningPoleGapM;
    expect(gateSpacing(gates).slice(1).every((g, i) => g.turningPoleDistanceM! >= gap(gates[i + 1]))).toBe(true);
    // Stricter than FIS: no pair of poles of successive gates closer than
    // that distance, even when a gate is turned to follow a bend.
    for (let i = 1; i < gates.length; i++) for (const a of [-1, 1]) for (const b of [-1, 1]) {
      const p = gateWorld(gates[i - 1], a * gates[i - 1].width / 2, 0), q = gateWorld(gates[i], b * gates[i].width / 2, 0);
      expect(Math.hypot(p.x - q.x, p.z - q.z), `gates ${i} and ${i + 1}`).toBeGreaterThanOrEqual(gap(gates[i]));
    }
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

  it("faces the start house down the measured piste, on a level deck dug into the slope", () => {
    const t = activeVenetoTerrain()!, c = COURSES.SG, deg = 180 / Math.PI;
    // The measured axis leaves the start 41.6 deg off the start-finish chord.
    const axis = Math.atan2(t.center(20) - t.center(0), 20);
    expect(Math.abs(startHeading("SG") - axis) * deg).toBeLessThan(1);
    expect(startHeading("SG") * deg).toBeLessThan(-35);
    const [x, z] = fromStartFrame("SG", 1.5, 4);
    const [lateral, along] = toStartFrame("SG", x, z);
    expect(lateral).toBeCloseTo(1.5, 9);
    expect(along).toBeCloseTo(4, 9);
    // Level under the house (+/-4.05 m, -1.12..3.33 m) and the wand (4.05 m).
    const h = (l: number, a: number) => t.height(...fromStartFrame("SG", l, a));
    const deck = h(0, ALPINE_START_GATE.z);
    let lane = 0, house = 0;
    for (let a = -1.1; a <= 4.3; a += .1) for (let l = -4.05; l <= 4.05; l += .15) {
      const e = Math.abs(h(l, a) - deck);
      house = Math.max(house, e);
      if (Math.abs(l) <= 1.2) lane = Math.max(lane, e);
    }
    expect(lane).toBeLessThan(.02);
    expect(house).toBeLessThan(.15); // 5 m raster: the front corners start the ramp
    // Dug at most 2.5 m below the measured 2195 m start point.
    expect(-deck).toBeLessThanOrEqual(START_PLATFORM.maxCutM);
    expect(deck).toBeLessThan(0);
    // Then the start ramp: the natural 40-48 % slope from 8 m past the deck.
    for (let a = 9; a <= 25; a++) expect(h(0, a - .5) - h(0, a + .5)).toBeGreaterThan(.35);
    // The racer waits in the bay, and pushing down the start axis fires the wand.
    const p = startPose("SG");
    expect(Math.abs(toStartFrame("SG", p.x, p.z)[0])).toBeLessThan(1e-9);
    const ahead = fromStartFrame("SG", 0, ALPINE_START_GATE.z + 1);
    expect(startGateImpulseFraction("SG", p.z, ahead[1], p.x, ahead[0])).not.toBeNull();
    expect(c.gates[0].z).toBeGreaterThan(30);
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
