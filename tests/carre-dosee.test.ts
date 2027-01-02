// « Prise de carre » : the player gives the side and the moment, the racer sets
// as much edge as the turn needs (docs/VITESSE_REELLE.md).
import { beforeAll, describe, expect, it } from "vitest";
import { COURSES } from "../src/game/course";
import { EdgeDosage, FINISH_S, GROWTH_S, LEAST_EDGE, PATIENCE_S } from "../src/game/edge-dosage";
import { FIXED_DT } from "../src/game/physics";
import { ARROW_RATE, PlayerSteer, SteerEase } from "../src/game/player-steer";
import { FOR_A_PLAYER, raceLineControls } from "../src/game/race-line-driver";
import type { Controls, Discipline, SkierState } from "../src/game/types";
import { loadCourse } from "./drawn-run";
import { SimulatedRun } from "./simulated-player";

const DISCIPLINES = ["SL", "GS", "SG", "DH"] as const;
const arrow = (steer: number, more: Partial<Controls> = {}): Controls => ({ steer, tuck: false, brake: false, jump: false, ...more });

/** States of the test racer all along the course, with the gate he is heading to. */
async function alongTheCourse(d: Discipline) {
  await loadCourse(d);
  const run = new SimulatedRun(d, { device: "racer", reaction: 0, error: 0, seed: 1 }), at: { s: SkierState; gate: number; asked: number }[] = [];
  while (run.running) {
    run.step();
    if (at.length * 30 < run.speeds.length * 12 && run.race.time > 3)
      at.push({ s: structuredClone(run.state), gate: run.race.nextGate, asked: raceLineControls(run.state, COURSES[d], run.race.nextGate).steer });
  }
  return at;
}

describe.each(DISCIPLINES)("edge set by the racer (%s)", d => {
  let states: Awaited<ReturnType<typeof alongTheCourse>>;
  beforeAll(async () => { states = await alongTheCourse(d); }, 60000);

  it("always turns to the side pressed, at once, and as much as the course asks for", () => {
    let turns = 0;
    for (const { s, gate, asked } of states) for (const side of [-1, 1]) {
      const { steer } = new EdgeDosage().apply(arrow(side), s, COURSES[d], gate, FIXED_DT);
      expect(steer * side).toBeGreaterThanOrEqual(LEAST_EDGE);
      expect(steer * side).toBeLessThanOrEqual(1);
      if (side * asked > LEAST_EDGE) { turns++; expect(steer).toBeCloseTo(asked, 6); }
      else expect(steer * side).toBeCloseTo(LEAST_EDGE, 6);
    }
    expect(turns).toBeGreaterThan(20);
  });

  // Held through a turn the course does ask for, but a gentle one, the arrow grew
  // to full lock after 0.6 s: a careful downhill racer cut inside onto the pole.
  it("gives the gentle turn the course asks for, however long the arrow is held", () => {
    let gentle = 0;
    for (const { s, gate } of states) {
      const asked = raceLineControls(s, COURSES[d], gate, FOR_A_PLAYER[d]).steer, side = Math.sign(asked), edge = new EdgeDosage();
      if (Math.abs(asked) < .12 || Math.abs(asked) > LEAST_EDGE) continue;
      let steer = 0; gentle++;
      for (let t = 0; t < 2 * (PATIENCE_S + GROWTH_S); t += FIXED_DT) steer = edge.apply(arrow(side), s, COURSES[d], gate, FIXED_DT).steer;
      expect(steer * side).toBeCloseTo(LEAST_EDGE, 6);
    }
    expect(gentle).toBeGreaterThan(5);
  });
  // An arrow let go a tenth too soon laid the skis flat at once in the middle of
  // the turn: late slalom players missed twice as many gates.
  it("finishes the turn after the arrow is let go, no longer and no further than the course asks", () => {
    let turns = 0;
    for (const { s, gate } of states) {
      const asked = raceLineControls(s, COURSES[d], gate, FOR_A_PLAYER[d]).steer, side = Math.sign(asked);
      if (Math.abs(asked) < .4) continue;
      turns++;
      const edge = new EdgeDosage(), held = edge.apply(arrow(side), s, COURSES[d], gate, FIXED_DT).steer * side;
      let before = held;
      for (let t = FIXED_DT; t < FINISH_S - FIXED_DT / 2; t += FIXED_DT) {
        const now = edge.apply(arrow(0), s, COURSES[d], gate, FIXED_DT).steer * side;
        expect(now).toBeCloseTo(held * (1 - t / FINISH_S), 6); expect(now).toBeLessThan(before);
        before = now;
      }
      expect(edge.apply(arrow(0), s, COURSES[d], gate, FIXED_DT).steer).toBeCloseTo(0, 6);
      // A turn the course does not ask for ends with the arrow.
      const against = new EdgeDosage(); against.apply(arrow(-side), s, COURSES[d], gate, FIXED_DT);
      expect(against.apply(arrow(0), s, COURSES[d], gate, FIXED_DT).steer).toBeCloseTo(0, 6);
    }
    expect(turns).toBeGreaterThan(10);
  });
  it("turns nothing without the player, nor more than he gives", () => {
    for (const { s, gate } of states) {
      expect(new EdgeDosage().apply(arrow(0), s, COURSES[d], gate, FIXED_DT).steer).toBe(0);
      for (const given of [-.1, .15, .4]) {
        const { steer } = new EdgeDosage().apply(arrow(given), s, COURSES[d], gate, FIXED_DT);
        expect(Math.sign(steer)).toBe(Math.sign(given));
        expect(Math.abs(steer)).toBeLessThanOrEqual(Math.abs(given) + 1e-9);
      }
    }
  });
});

describe("the player has the last word", () => {
  it("gives full lock to an arrow held where the course asks for nothing", async () => {
    await loadCourse("GS");
    const run = new SimulatedRun("GS", { device: "racer", reaction: 0, error: 0, seed: 1 });
    while (run.race.time < 8) run.step();
    const s = run.state, away = -Math.sign(raceLineControls(s, COURSES.GS, run.race.nextGate).steer || 1);
    const dosage = new EdgeDosage(), edges: number[] = [];
    for (let t = 0; t < PATIENCE_S + GROWTH_S + .1; t += FIXED_DT) edges.push(dosage.apply(arrow(away), s, COURSES.GS, run.race.nextGate, FIXED_DT).steer * away);
    const at = (t: number) => edges[Math.round(t / FIXED_DT)];
    expect(at(0)).toBeCloseTo(LEAST_EDGE, 6);
    expect(at(PATIENCE_S - .05)).toBeCloseTo(LEAST_EDGE, 6);
    expect(at(PATIENCE_S + GROWTH_S / 2)).toBeCloseTo((1 + LEAST_EDGE) / 2, 1);
    expect(edges.at(-1)).toBe(1);
    // It never goes down while the arrow is held.
    for (let i = 1; i < edges.length; i++) expect(edges[i]).toBeGreaterThanOrEqual(edges[i - 1] - 1e-9);
    // Let go of, or pressed the other way, it starts again.
    dosage.apply(arrow(0), s, COURSES.GS, run.race.nextGate, FIXED_DT);
    expect(dosage.apply(arrow(away), s, COURSES.GS, run.race.nextGate, FIXED_DT).steer * away).toBeCloseTo(LEAST_EDGE, 6);
  });

  it("leaves him his own edge with « Directe »", async () => {
    await loadCourse("SL");
    const run = new SimulatedRun("SL", { device: "racer", reaction: 0, error: 0, seed: 1 });
    while (run.race.time < 8) run.step();
    const s = run.state, gate = run.race.nextGate;
    const direct = new PlayerSteer();
    let steer = 0;
    for (let i = 0; i < 60; i++) steer = direct.apply(arrow(1), false, "player", s, COURSES.SL, gate, FIXED_DT, "SL").steer;
    expect(steer).toBe(1);
  });
});

// Full lock with the brake threw them inside the gates: of 16 who skied well
// below the pace of the race, 7 passed every gate of the slalom and of the
// super-G, against 16 with the edge set by the racer.
describe.each(DISCIPLINES)("a careful player who brakes (%s)", d => {
  // With turns as wide as real ones a slalom gate comes every 0.9 s: this
  // player, 0.28 s late and never quite on time, misses one in about twelve
  // hundred (60 runs). One is allowed to him over his four slaloms, 244 gates.
  it("stays on his line and passes every gate", async () => {
    await loadCourse(d);
    const missed: string[] = [];
    for (const seed of [1, 2, 3, 4]) {
      const run = new SimulatedRun(d, { device: "keys", reaction: .28, error: .05, timing: .08, pace: .6, seed });
      while (run.running) run.step();
      expect(run.race.phase, `seed ${seed}: ${run.state.crashCause}`).toBe("finished");
      run.race.gateStatus.forEach((g, i) => { if (g === "missed") missed.push(`seed ${seed}, gate ${i + 1}`); });
    }
    expect(missed.length, missed.join("; ")).toBeLessThanOrEqual(d === "SL" ? 1 : 0);
  }, 60000);
});

describe("arrows", () => {
  it("reach any edge within a tenth of a second, and always get there", () => {
    const ease = new SteerEase();
    let v = 0, n = 0;
    while (v < 1 && n < 1000) { v = ease.apply(1, ARROW_RATE, FIXED_DT); n++; }
    expect(n * FIXED_DT).toBeLessThanOrEqual(.1);
    n = 0;
    while (v > -1 && n < 1000) { v = ease.apply(-1, ARROW_RATE, FIXED_DT); n++; }
    expect(n * FIXED_DT).toBeLessThanOrEqual(.18);
    for (let i = 0; i < 30; i++) v = ease.apply(0, ARROW_RATE, FIXED_DT);
    expect(v).toBe(0);
  });
});
