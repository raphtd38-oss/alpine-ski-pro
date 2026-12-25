import { beforeAll, describe, expect, it } from "vitest";
import { EQUIPMENT } from "../src/game/course";
import { RAD, STANCE_HALF } from "../src/game/athlete/anatomy";
import { massOf } from "../src/game/athlete/posture";
import type { Course } from "../src/game/types";
import { RacerAudit } from "../src/render/racer/audit";
import { Body, bootsOf, stageOf } from "../src/render/racer/body";
import { shaftOf, skiHeight } from "../src/render/racer/clear";
import { bonesOf } from "../src/render/racer/figure";
import { distance, size, sub, unturned, type V3 } from "../src/render/racer/space";
import { WARM_UP_LOOP, waitingFrame, waitingStance, warmUp, type WarmUpBeat } from "../src/render/start-warm-up";
import { loadCourse } from "./drawn-run";

/* The racer who waits in the start house, bib 41 (docs/CABANE_DEPART.md): the
 * same posture and the same body as in the game, without an engine. */

const RATE = 60;
/** Ends of his limbs. */
const NAMES = ["head", "chest", "handL", "handR", "foreL", "foreR", "shinL", "shinR"];
/** Whatever would show a jump or somebody who falls over. */
interface Look {
  t: number; beat: WarmUpBeat; pelvis: number;
  /** Centre of mass toward +x and ahead of the middle of his boots (m). */
  mass: [number, number];
  /** Lowest point of each ski over the snow, and its boot from its place at rest (m). */
  skis: number[]; swung: number[];
  /** Lean of each shin over its ski, along and across it (deg). */
  shins: [number, number][];
  /** From the end of each pole to its hole (m). */
  poles: number[];
  /** Places of the ends of his limbs and of his skis (m). */
  at: V3[];
}

describe.each(["SL", "GS", "SG", "DH"] as const)("bib 41 warms up in %s", id => {
  const equipment = EQUIPMENT[id], audit = new RacerAudit(), looks: Look[] = [];
  let course: Course;
  /** Seconds of the loop from the first to the last picture where that holds. */
  const spans = (holds: (l: Look) => boolean) => looks.reduce<[number, number][]>((all, l, k) => { if (holds(l)) { if (k && holds(looks[k - 1])) all.at(-1)![1] = l.t; else all.push([l.t, l.t]); } return all; }, []);
  const at = (t: number) => looks[Math.round(t * RATE)];

  beforeAll(async () => {
    course = await loadCourse(id);
    const stance = waitingStance(course), body = new Body(equipment), stage = stageOf(stance.frame, course);
    let still: V3[] | undefined;
    // Once round, and a second into the next time.
    for (let k = 0; k <= (WARM_UP_LOOP + 1) * RATE; k++) {
      const t = k / RATE, { beat, frame } = waitingFrame(stance, t, equipment), figure = body.pose(frame, course, 1 / RATE, stage), bones = bonesOf(figure);
      const mass = massOf(frame.athlete!.pose!, bootsOf(frame, frame.athlete!)), boots = figure.mounts.map(m => m.at); still ??= boots;
      audit.sample(figure, equipment, stage.ground, t, [true, true]);
      looks.push({ t, beat, pelvis: bones.pelvis.at[1], mass: [mass[0], mass[2]], skis: figure.mounts.map(m => skiHeight(m, stage.ground, equipment)), swung: boots.map((b, i) => b[2] - still![i][2]),
        shins: figure.legs.map((l, i) => { const d = unturned(figure.mounts[i].turn, sub(l.knee, l.ankle)); return [Math.atan2(d[2], d[1]) / RAD, Math.atan2(d[0], d[1]) / RAD]; }),
        poles: figure.arms.map((a, i) => distance(shaftOf(equipment === EQUIPMENT.SL, i, a).at(-1)!, stage.toBody(stance.tips[i]))), at: [...NAMES.map(n => bones[n].at), ...boots] });
    }
  });

  it("keeps every joint in its range and goes through nothing", () => {
    expect(audit.samples).toBe((WARM_UP_LOOP + 1) * RATE + 1);
    expect(audit.violations.slice(0, 5)).toEqual([]);
    for (const l of looks) for (const [i, [along, across]] of l.shins.entries()) {
      // A shin has little room in a racing boot.
      expect(along, `shin ${i} at ${l.t}`).toBeGreaterThan(8); expect(along, `shin ${i} at ${l.t}`).toBeLessThan(28);
      expect(Math.abs(across), `shin ${i} at ${l.t}`).toBeLessThan(5);
    }
  });

  it("holds two poles that stand in the snow", () => { for (const l of looks) expect(Math.max(...l.poles), `at ${l.t}`).toBeLessThan(.002); });

  it("bends twice, loosens both legs and shifts his weight", () => {
    expect([...new Set(looks.map(l => l.beat))].sort()).toEqual(["knees", "left-leg", "right-leg", "stand", "weight"]);
    // Upright he measures the same again, and a bend is one that is seen.
    const high = at(0).pelvis, low = Math.min(...looks.map(l => l.pelvis)); expect(high - low).toBeGreaterThan(.12); expect(high - low).toBeLessThan(.25);
    const bends = spans(l => l.beat === "knees" && l.pelvis < high - .08); expect(bends).toHaveLength(2);
    for (const i of [0, 1]) {
      const up = spans(l => l.skis[i] > .005 && l.t < WARM_UP_LOOP); expect(up, `ski ${i}`).toHaveLength(1);
      const seen = looks.filter(l => l.t >= up[0][0] && l.t <= up[0][1]);
      expect(Math.max(...seen.map(l => l.swung[i])), `ski ${i}`).toBeGreaterThan(.25);
      expect(seen.every(l => l.skis[1 - i] < .002 && l.skis[1 - i] > -.002), `ski ${1 - i}`).toBe(true);
    }
    const shift = looks.filter(l => l.beat === "weight").map(l => l.mass[0]); expect(Math.min(...shift)).toBeLessThan(-.05); expect(Math.max(...shift)).toBeGreaterThan(.05);
  });

  it("never puts a ski through the snow", () => {
    expect(Math.min(...looks.flatMap(l => l.skis))).toBeGreaterThan(-.002);
    // The whole ski is off it once it swings: a tail that drags would catch.
    for (const i of [0, 1]) for (const [from, to] of spans(l => l.skis[i] > .005)) expect(Math.min(...looks.filter(l => l.t > from + .15 && l.t < to - .15).map(l => l.skis[i])), `ski ${i}`).toBeGreaterThan(.015);
  });

  it("stands on what holds him up", () => {
    for (const l of looks) {
      const [aside, ahead] = l.mass; expect(ahead, `at ${l.t}`).toBeGreaterThan(-.05); expect(ahead, `at ${l.t}`).toBeLessThan(.16);
      expect(Math.abs(aside), `at ${l.t}`).toBeLessThan(STANCE_HALF);
    }
    for (const i of [0, 1]) for (const [from, to] of spans(l => l.skis[i] > .005)) {
      const on = i ? -1 : 1, over = (l: Look) => on * l.mass[0] / STANCE_HALF, up = looks.filter(l => l.t > from + .25 && l.t < to - .25);
      // His weight leaves first, and comes back last.
      expect(over(at(from)), `ski ${i} at ${from}`).toBeGreaterThan(.12); expect(over(at(from)), `ski ${i} at ${from}`).toBeLessThan(.5);
      expect(over(at(Math.max(0, from - .25))), `ski ${i}`).toBeLessThan(.05); expect(over(at(to)), `ski ${i} at ${to}`).toBeGreaterThan(.12);
      for (const l of up) expect(over(l), `ski ${i} at ${l.t}`).toBeGreaterThan(.5);
    }
  });

  it("shows a swing, two bends and the other leg in the shot that films him, both skis flat when they are measured", () => {
    const shot = looks.filter(l => l.t >= 2 && l.t < 4.6).map(l => l.beat).filter((b, k, all) => b !== all[k - 1] && b !== "stand"); expect(shot).toEqual(["left-leg", "knees", "right-leg"]);
    for (const t of [.083, 2.583, 3.583]) for (const [i, h] of at(t).skis.entries()) { expect(Math.abs(h), `ski ${i} at ${t}`).toBeLessThan(.002); expect(Math.abs(at(t).swung[i]), `ski ${i} at ${t}`).toBeLessThan(.001); }
    expect(at(.083).pelvis - at(3.583).pelvis).toBeGreaterThan(.05);
  });

  it("moves without a jump, from one time round to the next too", () => {
    const pace = looks.slice(1).map((l, k) => l.at.map((p, n) => sub(p, looks[k].at[n]).map(x => x * RATE) as unknown as V3));
    expect(Math.max(...pace.flat().map(size))).toBeLessThan(2.2);
    expect(Math.max(...pace.slice(1).flatMap((l, k) => l.map((v, n) => size(sub(v, pace[k][n])) * RATE)))).toBeLessThan(35);
    // The limbs of a body that was never drawn settle in half a second.
    for (let k = RATE / 2; k <= RATE; k++) for (const [n, p] of looks[k].at.entries()) expect(distance(p, looks[k + WARM_UP_LOOP * RATE].at[n]), `${n} at ${k}`).toBeLessThan(.003);
  });

  it("is the same again for a replay, wherever it starts", () => {
    const stance = waitingStance(course), stage = stageOf(stance.frame, course);
    for (const from of [1.5, 3.2, 4.9, 9]) {
      const body = new Body(equipment);
      for (let k = 0; k <= RATE; k++) {
        const t = from + k / RATE, bones = bonesOf(body.pose(waitingFrame(stance, t, equipment).frame, course, 1 / RATE, stage));
        for (const [n, name] of NAMES.entries()) expect(distance(bones[name].at, at(t).at[n]), `${name}, ${k} pictures after ${from}`).toBeLessThan(k >= RATE / 2 || /head|chest/.test(name) ? .003 : /shin/.test(name) ? .015 : .10);
      }
    }
  });

  it("stands still in a sensible posture whatever time it is given", () => {
    const { tips, course: way } = waitingStance(course);
    for (const t of [-12, 90000, NaN, Infinity, -Infinity]) {
      const { athlete, yaw } = warmUp(t, equipment, tips, way), numbers = [athlete.hip, athlete.trunk, ...yaw, ...athlete.gaze!, ...Object.values(athlete.pose!), ...athlete.legs.flatMap(l => [l.heave, l.pitch, l.bend, l.cuff ?? 0, l.ahead ?? 0])];
      expect(numbers.every(Number.isFinite), `at ${t}`).toBe(true);
      expect(athlete.hip).toBeGreaterThan(.7); expect(athlete.hip).toBeLessThan(1.1);
    }
    expect(warmUp(3.1, equipment, tips, way)).toEqual(warmUp(3.1, equipment, tips, way));
  });
});
