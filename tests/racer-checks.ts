import { beforeAll, describe, expect, it } from "vitest";
import { EQUIPMENT, terrainHeight } from "../src/game/course";
import { beginMajorCrash } from "../src/game/crash";
import { FIXED_DT, stepPhysics } from "../src/game/physics";
import { RAD } from "../src/game/athlete/anatomy";
import type { Course, Discipline, Frame, SkierState } from "../src/game/types";
import { RacerAudit } from "../src/render/racer/audit";
import { Body, stageOf } from "../src/render/racer/body";
import { skiBuried } from "../src/render/racer/clear";
import { bonesOf, type Figure } from "../src/render/racer/figure";
import { dot, mul, size, sub, unit, type V3 } from "../src/render/racer/space";
import { dice, drawnRun, frameOf, loadCourse, type Player } from "./drawn-run";
import { MEASURED_KNEES } from "./measured-racers";

/* What the drawn racer must hold in any discipline (docs/SKIEUR.md): the same
 * posture solver as in the game, on the measured course, without an engine.
 * One file per discipline, so that they run side by side. */

/** Ends of the limbs, whose moves show a jump first. */
const ENDS = ["head", "shinL", "shinR", "cuffL", "cuffR", "foreL", "foreR", "handL", "handR"];
/** Where they are about the hips. */
const places = (g: Figure) => { const p = bonesOf(g); return ENDS.map(k => sub(p[k].at, p.pelvis.at)); };
/** Largest move (m) of a limb about the hips from a picture to the next. */
const moved = (a: Figure, b: Figure) => { const q = places(b); return Math.max(...places(a).map((v, k) => size(sub(v, q[k])))); };
const apart = (a: Figure, b: Figure) => { const p = bonesOf(a), q = bonesOf(b); return Math.max(...Object.keys(p).map(k => size(sub(p[k].at, q[k].at)))); };
/** Said in a few words: what is wrong, and where. */
const wrong = (audit: RacerAudit) => audit.violations.slice(0, 6).map(v => `${v.measure} ${v.detail ?? ""} ${v.value.toFixed(4)} at ${v.z.toFixed(1)}`);
/** Edge angle of the skis (deg, toward +x) and angle of each knee (180 is a
 * straight leg) in a picture, the -x leg first. */
interface Legs { t: number; edge: number; knees: number[] }
const middle = (v: number[]) => v.sort((a, b) => a - b)[Math.floor(v.length / 2)];
/** How the legs of a racer work through his turns, on the average: both knees
 * as the edges change, the outside one at its longest, the inside one at its
 * most folded. */
function legWork(seen: Legs[], least: number) {
  const edge = seen.map((_, i) => { const near = seen.slice(Math.max(0, i - 2), i + 3); return near.reduce((a, s) => a + s.edge, 0) / near.length; });
  const changes = seen.flatMap((s, i) => i && s.t > 4 && edge[i - 1] * edge[i] < 0 ? [i] : []), turns: number[][] = [];
  changes.slice(1).forEach((end, n) => {
    const from = changes[n], side = edge.slice(from, end).reduce((a, e) => a + e, 0) > 0 ? 0 : 1, turn = seen.slice(from, end);
    if (turn.at(-1)!.t - turn[0].t < .25 || Math.max(...edge.slice(from, end).map(Math.abs)) < least) return;
    turns.push([.5 * (turn[0].knees[0] + turn[0].knees[1]), Math.max(...turn.map(s => s.knees[side])), Math.min(...turn.map(s => s.knees[1 - side]))]);
  });
  const [change, outside, inside] = [0, 1, 2].map(k => middle(turns.map(v => v[k])));
  return { turns: turns.length, change, outside, inside };
}
/** Draws and measures the racer over a run. */
function audited(id: Discipline, options: Parameters<typeof drawnRun>[2]) {
  const body = new Body(EQUIPMENT[id]), audit = new RacerAudit(), last: { at: V3[]; dt: number }[] = [], legs: Legs[] = []; let fast = 0, jerk = 0, jerks = 0;
  const race = drawnRun(id, (f, course, dt, state) => {
    const stage = stageOf(f, course), figure = body.pose(f, course, dt, stage), at = places(figure), skis = state.mechanics!.skis;
    legs.push({ t: f.t, edge: .5 * (skis[0].roll.angle - skis[0].neutralRoll + skis[1].roll.angle - skis[1].neutralRoll) / RAD,
      knees: figure.legs.map(l => Math.acos(dot(unit(sub(l.hip, l.knee)), unit(sub(l.ankle, l.knee)))) / RAD) });
    audit.sample(figure, EQUIPMENT[id], stage.ground, f.z, f.athlete!.legs.map(l => !!l.tip));
    last.push({ at, dt }); if (last.length > 3) last.shift();
    if (last.length === 3) {
      const [a, b, c] = last, pace = (k: number, from: typeof a, to: typeof a) => mul(sub(to.at[k], from.at[k]), 1 / to.dt);
      fast = Math.max(fast, ...ENDS.map((_, k) => size(pace(k, b, c))));
      const pull = Math.max(...ENDS.map((_, k) => size(sub(pace(k, b, c), pace(k, a, b))) / c.dt));
      jerk = Math.max(jerk, pull); if (pull > 110) jerks++;
    }
  }, options);
  // Fastest limb about the hips (m/s), hardest pull on one (m/s2) and share
  // of the pictures where one is pulled as hard as a hand that is thrown.
  return { audit, race, legs, fast, jerk, jerks: jerks / audit.samples };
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
    let course: Course, whole: ReturnType<typeof audited> | undefined;
    /** The whole run of the driver of the racing line, 60 pictures a second. */
    const run = () => whole ??= audited(id, { stride: 2 });
    beforeAll(async () => { course = await loadCourse(id); });

    it("holds a possible posture from the gate to the finish", () => {
      const { audit, race, fast, jerk, jerks } = run();
      expect(race.phase).toBe("finished");
      expect(audit.samples).toBeGreaterThan(3000);
      expect(wrong(audit)).toEqual([]);
      // No limb jumps: a hand let go at the end of a push goes at 10 m/s and is
      // stopped in a tenth of a second, and nothing else is as sudden.
      expect(fast).toBeLessThan(10); expect(jerk).toBeLessThan(400); expect(jerks).toBeLessThan(.01);
    }, 120_000);

    it("works his legs like a measured racer", () => {
      const legs = legWork(run().legs, id === "DH" ? 18 : 25), measured = MEASURED_KNEES[id], said = JSON.stringify(legs);
      console.log(`${id}: knees at the change of edges ${legs.change.toFixed(0)}° (measured ${measured.change}°), outside ${legs.outside.toFixed(0)}° (${measured.outside}°), inside ${legs.inside.toFixed(0)}° (${measured.inside}°)`);
      expect(legs.turns, said).toBeGreaterThan(8);
      expect(Math.abs(legs.change - measured.change), said).toBeLessThan(9);
      expect(Math.abs(legs.outside - measured.outside), said).toBeLessThan(9);
      // On our courses he leans less than measured in the speed events: his
      // inside leg is less folded there, but far more than the outside one.
      expect(legs.inside, said).toBeLessThan(legs.outside - 40); expect(legs.inside, said).toBeGreaterThan(measured.inside - 9);
    }, 120_000);

    it("holds it whatever the pace of the pictures", () => {
      const rnd = dice(5), { audit } = audited(id, { stride: () => 1 + Math.floor(rnd() * 8) });
      expect(audit.samples).toBeGreaterThan(1200);
      expect(wrong(audit)).toEqual([]);
    }, 120_000);

    it("keeps his skis in sight on the snow that is drawn", () => {
      const body = new Body(EQUIPMENT[id]); let deep = -Infinity;
      drawnRun(id, (f, course, dt) => {
        const stage = stageOf(f, course), { mounts } = body.pose(f, course, dt, stage);
        mounts.forEach((m, i) => { deep = Math.max(deep, skiBuried(m, f.athlete!.legs[i].bend, stage.ground, EQUIPMENT[id])); });
      }, { stride: 3 });
      expect(deep).toBeLessThan(0);
    }, 120_000);

    it("holds it whatever keys are pressed", () => {
      for (let seed = 1; seed <= 6; seed++) {
        const rnd = dice(100 + seed), { audit } = audited(id, { stride: () => 1 + Math.floor(rnd() * (seed % 2 ? 3 : 8)), until: 40, player: randomPlayer(seed) });
        expect(audit.samples, `player ${seed}`).toBeGreaterThan(60);
        expect(wrong(audit), `player ${seed}`).toEqual([]);
      }
    }, 120_000);

    it("holds still while the game is paused, and goes on as if it had not been", () => {
      // The clock is stopped while the game is paused: pictures no time apart.
      const played = new Body(EQUIPMENT[id]), paused = new Body(EQUIPMENT[id]), sought = new Body(EQUIPMENT[id]), audit = new RacerAudit(), pauses = [0, 1.2, 4, 7, 10.5];
      drawnRun(id, (f, _, dt) => {
        const stage = stageOf(f, course), figure = played.pose(f, course, dt, stage);
        expect(apart(paused.pose(f, course, dt, stage), figure), `at ${f.t.toFixed(2)} s`).toBeLessThan(1e-9);
        if (f.t >= pauses[0]) { pauses.shift(); for (let n = 0; n < 3; n++) expect(apart(paused.pose(structuredClone(f), course, 0, stage), figure), `paused at ${f.t.toFixed(2)} s`).toBeLessThan(1e-9); }
        // A replay is sought while it is paused: other moments, no time apart.
        audit.sample(sought.pose(f, course, f.t % 2 < 1 ? dt : 0, stage), EQUIPMENT[id], stage.ground, f.z, f.athlete!.legs.map(l => !!l.tip));
      }, { until: 13 });
      expect(pauses).toEqual([]); expect(audit.samples).toBeGreaterThan(500); expect(wrong(audit)).toEqual([]);
    }, 120_000);

    it("starts afresh when he is somewhere else", () => {
      const live = new Body(EQUIPMENT[id]), seen: { f: Frame; dt: number }[] = [];
      drawnRun(id, (f, _, dt) => { live.pose(f, course, dt); seen.push({ f: structuredClone(f), dt }); }, { stride: 4, until: 9 });
      const { f, dt } = seen[60];
      expect(apart(live.pose(f, course, dt), new Body(EQUIPMENT[id]).pose(f, course, dt))).toBeLessThan(1e-9);
    });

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
