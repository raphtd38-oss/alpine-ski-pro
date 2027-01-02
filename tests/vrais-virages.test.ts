// The turns of the game beside those measured on World Cup racers
// (docs/VRAIS_VIRAGES.md). Gates: Gilgien et al. 2015. Force of the snow, length
// and number of the turns: Gilgien et al. 2018. No such figures were found for
// slalom. The bounds leave out what the game does not reach yet: its courses
// still turn less than the measured ones.
import { beforeAll, describe, expect, it } from "vitest";
import { COURSES, EQUIPMENT } from "../src/game/course";
import { turningPole } from "../src/game/gate-geometry";
import { FIXED_DT, initialState, stepPhysics } from "../src/game/physics";
import type { Course, Discipline } from "../src/game/types";
import { loadCourse } from "./drawn-run";
import { turnsOf, type Turns } from "./turn-cycles";

const MEASURED = {
  GS: { gap: [26.24, 2.25], offset: [7.47, 2.93], force: 1.46, cycle: [1.47, .41], turning: .928, tenths: [.79, .86, 1.21, 1.62, 1.86, 2.00, 2.01, 1.86, 1.60, 1.15] },
  SG: { gap: [49.48, 5.69], offset: [12.39, 10.13], force: 1.42, cycle: [2.28, .73], turning: .794, tenths: [.85, 1.13, 1.49, 1.65, 1.68, 1.70, 1.64, 1.55, 1.42, 1.09] },
  DH: { gap: [79.10, 37.27], offset: [28.96, 26.88], force: 1.21, cycle: null, turning: .548, tenths: null },
} as const;
const mean = (a: readonly number[]) => a.reduce((x, y) => x + y, 0) / a.length;
const spread = (a: readonly number[]) => Math.sqrt(mean(a.map(v => (v - mean(a)) ** 2)));

/** From turning pole to turning pole, and how far each one stands out of the line between its neighbours (m). */
function gatesOf(id: Discipline) {
  const poles = COURSES[id].gates.map(turningPole), gaps: number[] = [], offsets: number[] = [];
  for (let i = 1; i + 1 < poles.length; i++) {
    const [a, b, c] = [poles[i - 1], poles[i], poles[i + 1]];
    gaps.push(Math.hypot(b.x - a.x, b.z - a.z)); offsets.push(Math.abs((b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x)) / Math.hypot(c.x - a.x, c.z - a.z));
  }
  return { gaps, offsets };
}

describe.each(["GS", "SG", "DH"] as const)("a %s beside the measured ones", id => {
  const real = MEASURED[id];
  let turns: Turns;
  beforeAll(async () => { await loadCourse(id); turns = turnsOf(id); console.log(`${id} turns ${JSON.stringify(turns, (_, v) => typeof v === "number" ? +v.toFixed(2) : v)}`); }, 60_000);

  it("sets its gates as far apart, and out of line", () => {
    const { gaps, offsets } = gatesOf(id);
    expect(Math.abs(mean(gaps) - real.gap[0])).toBeLessThan(real.gap[1]); expect(spread(gaps)).toBeLessThan(1.1 * real.gap[1]);
    expect(Math.abs(mean(offsets) - real.offset[0])).toBeLessThan(real.offset[1]);
  });
  it("presses as hard on the snow, over the run and all through a turn", () => {
    expect(Math.abs(turns.median - real.force)).toBeLessThan(.15);
    if (real.tenths) expect(Math.sqrt(mean(turns.tenths.map((f, i) => (f - real.tenths![i]) ** 2)))).toBeLessThan(.2);
    // The skis are light from one turn to the next, and most loaded in the middle.
    expect(turns.tenths[0]).toBeLessThan(1.05); expect(Math.max(...turns.tenths.slice(3, 8))).toBeGreaterThan(1.25 * turns.tenths[0]);
  });
  it("turns as long, for about as much of the run", () => {
    if (real.cycle) expect(Math.abs(turns.cycle - real.cycle[0])).toBeLessThan(real.cycle[1]);
    expect(Math.abs(turns.turning - real.turning)).toBeLessThan(.15);
  });
});

describe("a slalom", () => {
  // Spörri et al. measured 1.9 to 2.1 body weights on average over the turns of
  // gates 3 and 4.5 m out of line; these stand 2.35 m out of it on average.
  it("lifts its skis from turn to turn and loads them past twice the weight", async () => {
    await loadCourse("SL");
    const turns = turnsOf("SL"); console.log(`SL turns ${JSON.stringify(turns, (_, v) => typeof v === "number" ? +v.toFixed(2) : v)}`);
    expect(mean(gatesOf("SL").offsets)).toBeGreaterThan(2.2);
    expect(turns.count).toBeGreaterThanOrEqual(56); expect(turns.tenths[1]).toBeLessThan(.8); expect(Math.max(...turns.tenths)).toBeGreaterThan(2);
  }, 60_000);
});

describe("slow skis", () => {
  /** Radius (m) of a turn at full lock on flat snow, the speed held. */
  function radiusAt(d: Discipline, v: number) {
    const course = { id: "GS", name: "", subtitle: "", length: 1e5, width: 1e4, grade: 0, gates: [] } as unknown as Course, s = initialState();
    s.z = 10; s.vz = v;
    let turned = 0, ticks = 0, way = 0;
    for (let i = 0; i < 480; i++) {
      stepPhysics(s, { steer: i < 60 ? 0 : 1, tuck: false, brake: false, jump: false }, EQUIPMENT[d], course, FIXED_DT, 1, .3, 0, d);
      const k = v / Math.hypot(s.vx, s.vz), now = Math.atan2(s.vx, s.vz); s.vx *= k; s.vz *= k;
      if (i >= 300) { turned += Math.abs(Math.atan2(Math.sin(now - way), Math.cos(now - way))); ticks++; }
      way = now;
    }
    return v * ticks * FIXED_DT / turned;
  }
  // Carving alone they needed 10, 32, 62 and 67 m at 14 km/h: a racer who had
  // braked or had just left the start could no longer reach the next gate.
  it.each([["SL", 6], ["GS", 9], ["SG", 9], ["DH", 11]] as const)("turn with the legs in %s (within %i m at 4 m/s)", (d, most) => {
    expect(radiusAt(d, 4)).toBeLessThan(most);
  });
});
