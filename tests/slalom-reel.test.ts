// The slalom racer on the sets of two studies, and the slalom of the game beside
// a real one (docs/SLALOM_REEL.md). He used to need 1.27 s for a turn that the
// racers measured by Spörri et al. ski in 0.90 s, and the gates of the game stood
// two thirds as far out of line as theirs.
import { describe, expect, it } from "vitest";
import { COURSES } from "../src/game/course";
import { turningPole } from "../src/game/gate-geometry";
import { drawnRun, loadCourse } from "./drawn-run";
import { skiRegularSet } from "./regular-course";

describe("the slalom racer on the sets of the studies", () => {
  it("turns as fast as the racers, and presses as hard on the snow", () => {
    // Spörri et al. 2016: 26°, 10 m from gate to gate, 3 m out of line, 0.90 ±
    // 0.04 s a turn. Mean force of a whole turn: 1.74 ± 0.10 body weights.
    const turns = skiRegularSet("SL", { slope: 26, distance: 10, offset: 3 }, 9);
    expect(turns.fell).toBe(false); expect(turns.missed).toBe(0);
    expect(Math.abs(turns.time - .9)).toBeLessThan(.05); expect(Math.abs(turns.force() - 1.74)).toBeLessThan(.1);
  });
  it("lays his skis over as far", () => {
    // Reid et al. 2020: 19°, 13 m from gate to gate, 71 ± 2° (66 ± 2° at 10 m).
    const turns = skiRegularSet("SL", { slope: 19, distance: 13, offset: 3 }, 9);
    expect(turns.missed).toBe(0); expect(turns.edge).toBeGreaterThan(64); expect(turns.edge).toBeLessThan(75);
  });
});

describe("the slalom of the game", () => {
  it("is as far out of line and as fast as a real one", async () => {
    const course = await loadCourse("SL"), poles = COURSES.SL.gates.map(turningPole), out: number[] = [];
    for (let i = 1; i + 1 < poles.length; i++) {
      const [a, b, c] = [poles[i - 1], poles[i], poles[i + 1]];
      out.push(Math.abs((b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x)) / Math.hypot(c.x - a.x, c.z - a.z));
    }
    const mean = out.reduce((a, b) => a + b, 0) / out.length;
    expect(mean).toBeGreaterThan(2.3); expect(mean).toBeLessThan(3.3);
    // Schladming 2026: 64 gates, 1:53.80 for the two runs of the winner, 0.89 s a gate.
    const race = drawnRun("SL", () => {});
    expect(race.gateStatus.every(g => g === "passed")).toBe(true);
    expect(Math.abs(race.time / course.gates.length - .89)).toBeLessThan(.045);
  }, 60_000);
});
