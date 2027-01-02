// The drawn posture comes from the forces, and its legs work like those of
// measured racers (docs/JALON4_BIOMECANIQUE.md, docs/GESTES.md).
import { readFileSync } from "fs";
import { beforeAll, describe, expect, it } from "vitest";
import { COURSES, EQUIPMENT, configureMeasuredCourse, terrainHeight } from "../src/game/course";
import { initialState, FIXED_DT, stepPhysics } from "../src/game/physics";
import { Race } from "../src/game/race";
import { raceLineControls } from "../src/game/race-line-driver";
import { sampleSnowSurface } from "../src/game/surface";
import { startPose, startGateImpulseFraction } from "../src/game/start-gate";
import { RAD } from "../src/game/athlete/anatomy";
import { bodyGeometry, bootsIn, drawnKnee, poseState, updatePose, type Boot, type Pose, type PoseInput } from "../src/game/athlete/posture";
import { angleDiff, type Discipline, type SkierState } from "../src/game/types";
import { MEASURED_KNEES } from "./measured-racers";

globalThis.fetch = (async (url: URL) => {
  const bytes = readFileSync("public/terrain/" + String(url).split("/").pop());
  return { ok: true, json: async () => JSON.parse(bytes.toString()),
    arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) };
}) as unknown as typeof fetch;

const flatBoots: [Boot, Boot] = [-1, 1].map(side => ({ side, heave: 0, roll: 0, pitch: 0, yaw: 0 })) as [Boot, Boot];
const input = (o: Partial<PoseInput>): PoseInput => ({ dt: FIXED_DT, lateral: 0, loads: [432, 432], steer: 0, edges: [0, 0],
  knees: [1.16, 1.16], trunk: .39, compact: 0, boots: flatBoots, ...o });

const run = (p: PoseInput, ticks: number, st = poseState()) => { let pose = updatePose(st, p); for (let i = 1; i < ticks; i++) pose = updatePose(st, p); return { pose, st }; };
/** Knee flexion of both drawn legs (deg). */
const knees = (pose: Pose, boots: readonly Boot[] = flatBoots) => bootsIn(pose, boots).map(b => drawnKnee(pose, b) / RAD);
const DISCIPLINES: Discipline[] = ["SL", "GS", "SG", "DH"];

describe("posture solved from the forces", () => {
  it("stands upright and symmetric when running straight", () => {
    // Pushing on his poles, he is bent as the mechanics say.
    const { pose } = run(input({}), 240);
    expect(Math.abs(pose.shift)).toBeLessThan(1e-3);
    for (const k of knees(pose)) expect(k).toBeCloseTo(1.16 / RAD, 0);
  });

  it("puts the centre of mass on the line of the snow reaction in a steady turn", () => {
    // Turn toward -x: 50° reaction, 85 % on the outer (+x) ski, its knee
    // at 34°, the inner knee folded, both edges at the angle of the reaction.
    const support = 1700, lateral = -Math.tan(50 * RAD) * support;
    const boots = flatBoots.map(b => ({ ...b, roll: -50 * RAD })) as [Boot, Boot];
    const turn = input({ lateral, loads: [.15 * support, .85 * support], edges: [-50 * RAD, -50 * RAD], knees: [1.5, .6], boots });
    for (const discipline of [undefined, ...DISCIPLINES]) {
      const { pose } = run({ ...turn, discipline }, 240), g = bodyGeometry(pose, boots, [.15, .85]);
      expect(pose.incline / RAD).toBeCloseTo(-50, 0);
      expect(g.inclination / RAD).toBeCloseTo(-50, 0);
      // The support leg keeps the flexion of the leg mechanics during the push.
      if (!discipline) expect(knees(pose, boots)[1] * RAD).toBeCloseTo(.6, 1);
      // Racing, the shoulders lean less than the hips, and the hips less than
      // the legs: the body is angulated over its long outside leg.
      else { expect(g.trunkRoll).toBeGreaterThan(pose.roll + 3 * RAD); expect(pose.roll).toBeGreaterThan(g.pelvisInclination + 5 * RAD); expect(knees(pose, boots)[1]).toBeLessThan(55); }
    }
  });

  it("draws the tuck on nearly flat skis only, longer in the fast disciplines, and leaves it progressively", () => {
    const drawn = (discipline: Discipline, edge: number) => {
      const schuss = input({ discipline, compact: 1, trunk: 1.09, knees: [2.08, 2.08], forward: 0, up: 864, cuffs: [0, 0] }), { pose, st } = run(schuss, 240);
      expect(pose.compact).toBeGreaterThan(.99);
      const carve: PoseInput = { ...schuss, edges: [edge * RAD, edge * RAD] };
      return [run(carve, 6, st).pose.compact, run(carve, 240, st).pose.compact];
    };
    // 50 ms after the edges are set the hands are still coming forward.
    for (const id of DISCIPLINES) { const [soon, then] = drawn(id, 45); expect(soon).toBeGreaterThan(.7); expect(then).toBeLessThan(.02); }
    expect(drawn("SL", 30)[1]).toBeLessThan(.02); expect(drawn("GS", 30)[1]).toBeLessThan(.02);
    for (const id of ["SG", "DH"] as const) expect(drawn(id, 20)[1]).toBeGreaterThan(.9);
  });

  it("folds both legs as the skis pass under him, then stands on a long outside one, like measured racers", () => {
    // Linked turns: time of one (s) and edge at its apex (deg), as in the game.
    const TURNS: Record<Discipline, [number, number]> = { SL: [.78, 42], GS: [1.4, 48], SG: [2, 50], DH: [3.4, 36] };
    for (const id of DISCIPLINES) {
      const [time, most] = TURNS[id], st = poseState(), seen: { s: number; knees: number[] }[] = [];
      for (let k = 0; k < 6 * time / FIXED_DT; k++) {
        const s = Math.sin(Math.PI * k * FIXED_DT / time), roll = most * s * RAD, weight = 880 * (1.05 + .35 * s * s), out = weight * (.5 + .4 * s);
        const boots = flatBoots.map(b => ({ ...b, roll })) as [Boot, Boot];
        const pose = updatePose(st, input({ discipline: id, lateral: weight * Math.tan(roll), loads: [out, weight - out], edges: [roll, roll], boots, steer: s, forward: 0, up: weight, cuffs: [.05, .05], ground: 0 }));
        if (k * FIXED_DT > 2 * time) seen.push({ s, knees: knees(pose, boots).map(x => 180 - x) });
      }
      const at = seen.filter(({ s }, i) => i > 0 && s * seen[i - 1].s < 0), turn = seen.filter(({ s }) => s > .1), measured = MEASURED_KNEES[id];
      expect(at.length).toBeGreaterThan(1);
      for (const { knees } of at) expect(Math.abs(.5 * (knees[0] + knees[1]) - measured.change), `${id} at the edge change`).toBeLessThan(8);
      expect(Math.abs(Math.max(...turn.map(x => x.knees[0])) - measured.outside), `${id}, outside leg`).toBeLessThan(8);
      expect(Math.min(...turn.map(x => x.knees[1])), `${id}, inside leg`).toBeLessThan(measured.outside - 35);
    }
  });

  it("keeps the back within the range of the discipline outside the tuck", () => {
    // Crouched on braking snow, the balance alone would fold him in two. The fast
    // disciplines let him fold more: the hips of measured racers open to 106 and
    // 89 degrees at the most there, 126 and 128 in the others (MEASURED_HIPS).
    const deep = input({ knees: [2.0, 2.0], forward: 0, up: 1700, cuffs: [0, 0] });
    expect(run(deep, 240).pose.flex / RAD).toBeGreaterThan(50);
    for (const [id, most] of [["SL", 45], ["GS", 49], ["SG", 72], ["DH", 82]] as const) expect(run({ ...deep, discipline: id }, 240).pose.flex / RAD, id).toBeLessThanOrEqual(most + .01);
  });

  it("lets the skis go over a bump under a body that keeps its way", () => {
    // Two waves 5 m long and 8 cm high at 90 km/h: the ground pulls the skis up
    // and down at 4 g, and the legs keep a good part of it from the hips.
    const st = poseState(), hips: number[] = [], under: number[] = [], still = run(input({ discipline: "DH", forward: 0, up: 864, cuffs: [0, 0], ground: 0 }), 240).pose.hip;
    for (let k = 0; k < 480; k++) {
      const x = 25 * k * FIXED_DT, ground = x > 25 && x < 35 ? .04 * (1 - Math.cos(2 * Math.PI * (x - 25) / 5)) : 0;
      under.push(ground); hips.push(ground + updatePose(st, input({ discipline: "DH", forward: 0, up: 864, cuffs: [0, 0], ground })).hip);
    }
    const pull = (v: number[]) => Math.max(...v.slice(1, -1).map((h, i) => Math.abs(v[i] - 2 * h + v[i + 2]) / FIXED_DT ** 2));
    expect(pull(under)).toBeGreaterThan(38); expect(pull(hips)).toBeLessThan(.7 * pull(under));
    expect(Math.abs(hips.at(-1)! - still)).toBeLessThan(.002);
  });

  it("moves with his skis when he is first drawn under way", () => {
    // Down a steep slope at 90 km/h the snow goes down at 7 m/s. Drawn from
    // rest, his hips stayed 16 cm above their place, on legs almost straight.
    const st = poseState(), still = run(input({ discipline: "SL", forward: 0, up: 864, cuffs: [0, 0], ground: 0 }), 240).pose.hip;
    for (let k = 0; k < 60; k++) expect(Math.abs(updatePose(st, input({ discipline: "SL", forward: 0, up: 864, cuffs: [0, 0], ground: -7 * k * FIXED_DT })).hip - still), `tick ${k}`).toBeLessThan(.05);
  });

  describe("over the Cortina Super-G", () => {
    interface Row { force: number; incline: number; shift: number; hip: number; world: number; knees: number[]; grounded: boolean }
    const rows: Row[] = [];
    let valid = false;
    beforeAll(async () => {
      await configureMeasuredCourse(new URL("http://localhost/terrain/"), "SG");
      const course = COURSES.SG, race = new Race(course, "SG");
      const s: SkierState = Object.assign(initialState(), startPose("SG"));
      race.start(true); while (race.phase === "countdown") race.tickCountdown(FIXED_DT);
      for (let tick = 0; tick < 40000 && race.phase === "racing"; tick++) {
        const prev = { ...s }, control = raceLineControls(s, course, race.nextGate);
        const snow = sampleSnowSurface(s.x, s.z, course, "clear");
        stepPhysics(s, { ...control, push: control.push || race.launchTime < 2.6 }, EQUIPMENT.SG, course, FIXED_DT, snow.grip, snow.ice, snow.depth, "SG");
        race.launchTime += FIXED_DT;
        const f = startGateImpulseFraction("SG", prev.z, s.z, prev.x, s.x);
        if (f !== null) race.openStartGate(f, FIXED_DT);
        race.update(prev, s, FIXED_DT, control.tuck);
        const a = s.athlete!, m = s.mechanics!, pose = a.pose!;
        const load = s.normalForceLeft + s.normalForceRight;
        const boots = m.skis.map((k, i): Boot => ({ side: i === 0 ? -1 : 1, heave: a.legs[i].heave, roll: a.legs[i].roll ?? 0, pitch: a.legs[i].pitch, yaw: angleDiff(k.yaw, s.heading) }));
        const knees = bootsIn(pose, boots).map(b => drawnKnee(pose, b));
        rows.push({ force: Math.atan2(s.lateralAcceleration * 88, Math.max(load, 1)), incline: pose.incline, shift: pose.shift,
          hip: pose.hip - .5 * (a.legs[0].heave + a.legs[1].heave), world: terrainHeight(s.x, s.z, course) + pose.hip, knees, grounded: load > 100 && Math.hypot(s.vx, s.vz) > 8 });
      }
      valid = race.result?.valid === true;
    }, 300000);

    it("completes the course", () => expect(valid).toBe(true));

    it("inclines the body along the snow reaction, about 50 ms behind it", () => {
      // Zero-lag reference: load-weighted mean reaction over ±4 ticks.
      const ref = rows.map((_, i) => {
        let lat = 0, n = 0;
        for (let k = Math.max(0, i - 4); k <= Math.min(rows.length - 1, i + 4); k++) { lat += Math.tan(rows[k].force); n++; }
        return Math.atan(lat / n);
      });
      const errors = rows.map((r, i) => r.grounded ? r.incline - ref[i] : NaN).filter(Number.isFinite);
      const rms = Math.sqrt(errors.reduce((a, e) => a + e * e, 0) / errors.length) / RAD;
      expect(rms).toBeLessThan(10);
      // In the hardest turns (reaction beyond 45°) the body is inclined as
      // much as the reaction on average, not half as much as before.
      const hard = rows.flatMap((r, i) => r.grounded && Math.abs(ref[i]) > 45 * RAD ? [Math.sign(ref[i]) * r.incline - Math.abs(ref[i])] : []);
      expect(hard.length).toBeGreaterThan(100);
      expect(Math.abs(hard.reduce((a, e) => a + e, 0) / hard.length) / RAD).toBeLessThan(6);
    });

    it("keeps both drawn knees within the knee's range", () => {
      for (const r of rows) for (const k of r.knees) {
        expect(k / RAD).toBeGreaterThanOrEqual(4.9);
        expect(k / RAD).toBeLessThanOrEqual(135.1);
      }
    });

    it("moves the pelvis like a body of finite mass", () => {
      // Pelvis acceleration, 99th percentile (m/s²): across and up relative to
      // the feet, and up in the world. `pose.hip` is counted from the snow
      // right under the racer, which jumps at a crease that his skis bridge.
      const accel = (key: "shift" | "hip" | "world") => rows.slice(2).map((r, i) =>
        Math.abs(r[key] - 2 * rows[i + 1][key] + rows[i][key]) / FIXED_DT ** 2).sort((a, b) => a - b);
      for (const key of ["shift", "hip", "world"] as const) expect(accel(key)[Math.floor(.99 * (rows.length - 2))]).toBeLessThan(30);
    });
  });
});
