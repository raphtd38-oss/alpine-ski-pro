import { beforeAll, describe, expect, it } from "vitest";
import { EQUIPMENT, terrainHeight } from "../src/game/course";
import { beginMajorCrash } from "../src/game/crash";
import { FIXED_DT, stepPhysics } from "../src/game/physics";
import type { Course, Discipline, Frame, SkierState } from "../src/game/types";
import { RacerAudit } from "../src/render/racer/audit";
import { Body, stageOf } from "../src/render/racer/body";
import { bonesOf, type Figure } from "../src/render/racer/figure";
import { size, sub } from "../src/render/racer/space";
import { dice, drawnRun, frameOf, loadCourse, type Player } from "./drawn-run";

/* What the drawn racer must hold in any discipline (docs/SKIEUR.md): the same
 * posture solver as in the game, on the measured course, without an engine.
 * One file per discipline, so that they run side by side. */

/** Ends of the limbs, whose moves show a jump first. */
const ENDS = ["head", "shinL", "shinR", "cuffL", "cuffR", "foreL", "foreR", "handL", "handR"];
/** Largest move (m) of a limb about the hips from a picture to the next. */
function moved(a: Figure, b: Figure) {
  const p = bonesOf(a), q = bonesOf(b);
  return Math.max(...ENDS.map(k => size(sub(sub(p[k].at, p.pelvis.at), sub(q[k].at, q.pelvis.at)))));
}
const apart = (a: Figure, b: Figure) => { const p = bonesOf(a), q = bonesOf(b); return Math.max(...Object.keys(p).map(k => size(sub(p[k].at, q[k].at)))); };
/** Said in a few words: what is wrong, and where. */
const wrong = (audit: RacerAudit) => audit.violations.slice(0, 6).map(v => `${v.measure} ${v.detail ?? ""} ${v.value.toFixed(4)} at ${v.z.toFixed(1)}`);
/** Draws and measures the racer over a run. */
function audited(id: Discipline, options: Parameters<typeof drawnRun>[2]) {
  const body = new Body(EQUIPMENT[id]), audit = new RacerAudit(); let before: Figure | undefined, jump = 0;
  const race = drawnRun(id, (f, course, dt) => {
    const stage = stageOf(f, course), figure = body.pose(f, course, dt, stage);
    audit.sample(figure, EQUIPMENT[id], stage.ground, f.z, f.athlete!.legs.map(l => !!l.tip));
    // Metres a second: an arm swings at 8 or so, a jump is far over it.
    if (before) jump = Math.max(jump, moved(figure, before) / Math.max(dt, 1 / 60));
    before = figure;
  }, options);
  return { audit, race, jump };
}
/** Someone who presses the keys at random (0), who follows the line with
 * mistakes (1), or who follows it with the keys alone (2). */
export function randomPlayer(seed: number): Player {
  const rnd = dice(seed), kind = seed % 3; let steer = 0, want = 0, off = 0, tuck = false, brake = false, jump = 0, until = 0;
  return (line, tick) => {
    if (tick >= until) { until = tick + 12 + Math.floor(rnd() * (kind ? 90 : 150)); want = Math.floor(rnd() * 3) - 1; tuck = rnd() < .45; brake = rnd() < .22; jump = rnd() < .12 ? 14 : 0; off = (rnd() - .5) * 1.6; }
    steer += Math.max(-FIXED_DT * 6, Math.min(FIXED_DT * 6, want - steer));
    const s = kind === 0 ? steer : kind === 1 ? Math.max(-1, Math.min(1, line.steer + off)) : Math.abs(line.steer) > .25 ? Math.sign(line.steer) : 0;
    return { ...line, steer: s, tuck: kind === 2 ? line.tuck : tuck, brake: kind === 2 ? line.brake : brake, jump: jump-- > 0 };
  };
}

export function checkRacer(id: Discipline) {
  describe(`the drawn racer in ${id} (docs/SKIEUR.md)`, () => {
    let course: Course;
    beforeAll(async () => { course = await loadCourse(id); });

    it("holds a possible posture from the gate to the finish", () => {
      const { audit, race, jump } = audited(id, { stride: 2 });
      expect(race.phase).toBe("finished");
      expect(audit.samples).toBeGreaterThan(3000);
      expect(wrong(audit)).toEqual([]);
      expect(jump).toBeLessThan(10);
    }, 120_000);

    it("holds it whatever the pace of the pictures", () => {
      const rnd = dice(5), { audit } = audited(id, { stride: () => 1 + Math.floor(rnd() * 8) });
      expect(audit.samples).toBeGreaterThan(1200);
      expect(wrong(audit)).toEqual([]);
    }, 120_000);

    it("holds it whatever keys are pressed", () => {
      for (let seed = 1; seed <= 6; seed++) {
        const rnd = dice(100 + seed), { audit } = audited(id, { stride: () => 1 + Math.floor(rnd() * (seed % 2 ? 3 : 8)), until: 40, player: randomPlayer(seed) });
        expect(audit.samples, `player ${seed}`).toBeGreaterThan(60);
        expect(wrong(audit), `player ${seed}`).toEqual([]);
      }
    }, 120_000);

    it("falls like a body, and the replay shows the same fall", () => {
      const live = new Body(EQUIPMENT[id]), before: { f: Frame; dt: number }[] = [], times = [9, 24, 43], step = 2 * FIXED_DT;
      const falls: { at: number; state: SkierState; before: typeof before }[] = [];
      drawnRun(id, (f, _, dt, state) => {
        live.pose(f, course, dt);
        before.push({ f: structuredClone(f), dt }); if (before.length > 40) before.shift();
        if (times.length && f.t >= times[0]) falls.push({ at: times.shift()!, state: structuredClone(state), before: [...before] });
      }, { until: 43.1 });
      expect(falls.length).toBe(3);
      for (const fall of falls) for (const [cause, side, severity] of [["edge", 1, .7], ["pole", -1, 1], ["landing", 1, .5]] as const) {
        const name = `${cause} at ${fall.at} s`, body = new Body(EQUIPMENT[id]), audit = new RacerAudit(), state = structuredClone(fall.state), seen: { f: Frame; figure: Figure }[] = [];
        let last!: Figure, jump = 0, high = 0;
        for (const h of fall.before) last = body.pose(h.f, course, h.dt);
        beginMajorCrash(state, cause, side, severity);
        for (let n = 1; n <= 4.5 / step; n++) {
          for (let k = 0; k < 2; k++) stepPhysics(state, { steer: 0, tuck: false, brake: false, jump: false }, EQUIPMENT[id], course, FIXED_DT);
          const f = structuredClone(frameOf(state, fall.at + n * step)), stage = stageOf(f, course), figure = body.pose(f, course, step, stage);
          audit.sample(figure, EQUIPMENT[id], stage.ground, n * step, [false, false]); seen.push({ f, figure });
          const [x, y, z] = stage.toWorld(figure.chest.at);
          high = Math.max(high, y - terrainHeight(x, z, course)); jump = Math.max(jump, moved(figure, last)); last = figure;
        }
        expect(wrong(audit), name).toEqual([]);
        // Nobody flies away, no limb jumps, and he ends up lying down.
        expect(high, name).toBeLessThan(2.4); expect(jump, name).toBeLessThan(.16);
        const [x, y, z] = stageOf(seen.at(-1)!.f, course).toWorld(last.pelvis.at);
        expect(y - terrainHeight(x, z, course), name).toBeLessThan(.6);
        for (const k of [seen.length - 1, 40, 41, 12]) expect(apart(body.pose(seen[k].f, course, .004), seen[k].figure), `${name}, replay`).toBeLessThan(1e-6);
      }
    }, 120_000);
  });
}
