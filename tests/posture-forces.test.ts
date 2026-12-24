// Milestone 4: the drawn posture comes from the forces (docs/JALON4_BIOMECANIQUE.md).
import { readFileSync } from "fs";
import { beforeAll, describe, expect, it } from "vitest";
import { COURSES, EQUIPMENT, configureMeasuredCourse, terrainHeight } from "../src/game/course";
import { initialState, FIXED_DT, stepPhysics } from "../src/game/physics";
import { Race } from "../src/game/race";
import { raceLineControls } from "../src/game/race-line-driver";
import { sampleSnowSurface } from "../src/game/surface";
import { startPose, startGateImpulseFraction } from "../src/game/start-gate";
import { RAD } from "../src/game/athlete/anatomy";
import { bodyGeometry, hipToAnkle, kneeAngle, poseState, solvePose, updatePose, type Boot, type PoseInput } from "../src/game/athlete/posture";
import { angleDiff, type SkierState } from "../src/game/types";

globalThis.fetch = (async (url: URL) => {
  const bytes = readFileSync("public/terrain/" + String(url).split("/").pop());
  return { ok: true, json: async () => JSON.parse(bytes.toString()),
    arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) };
}) as unknown as typeof fetch;

const flatBoots: [Boot, Boot] = [-1, 1].map(side => ({ side, heave: 0, roll: 0, pitch: 0, yaw: 0 })) as [Boot, Boot];
const input = (o: Partial<PoseInput>): PoseInput => ({ dt: FIXED_DT, lateral: 0, loads: [432, 432], steer: 0, edges: [0, 0],
  knees: [1.16, 1.16], trunk: .39, compact: 0, boots: flatBoots, ...o });

describe("posture solved from the forces", () => {
  it("stands upright and symmetric when running straight", () => {
    const pose = solvePose(0, .5, input({}));
    expect(Math.abs(pose.shift)).toBeLessThan(1e-3);
    for (const b of flatBoots) {
      const d = hipToAnkle(pose.shift, pose.hip - .01, pose.roll, 0, b);
      expect(kneeAngle(Math.hypot(d.dx, d.dy, d.dz)) / RAD).toBeCloseTo(1.16 / RAD, 0);
    }
  });

  it("puts the centre of mass on the line of the snow reaction in a steady turn", () => {
    // Turn toward -x: 50° reaction, 85 % on the outer (+x) ski, its knee
    // at 34°, the inner knee folded, both edges at the angle of the reaction.
    const support = 1700, lateral = -Math.tan(50 * RAD) * support;
    const boots = flatBoots.map(b => ({ ...b, roll: -50 * RAD })) as [Boot, Boot];
    const turn = input({ lateral, loads: [.15 * support, .85 * support], edges: [-50 * RAD, -50 * RAD], knees: [1.5, .6], boots });
    const st = poseState();
    let pose = updatePose(st, turn);
    for (let i = 0; i < 240; i++) pose = updatePose(st, turn);
    expect(pose.incline / RAD).toBeCloseTo(-50, 0);
    const legs = boots.map(b => ({ heave: b.heave, pitch: 0, roll: b.roll, bend: 0, twist: 0, cuff: 0, shoulder: 0, elbow: 0, pronation: 0, pole: 0 }));
    const g = bodyGeometry({ hip: 0, bank: 0, trunk: .39, counter: 0, legs: legs as never, pose }, [.15, .85]);
    expect(g.inclination / RAD).toBeCloseTo(-50, 0);
    // The support leg keeps the flexion of the leg mechanics.
    const d = hipToAnkle(pose.shift, pose.hip - .01, pose.roll, 0, boots[1]);
    expect(kneeAngle(Math.hypot(d.dx, d.dy, d.dz))).toBeCloseTo(.6, 1);
  });

  describe("slalom stance (drawn only, docs/SL_POSTURE.md)", () => {
    const run = (p: PoseInput, ticks: number, st = poseState()) => { let pose = updatePose(st, p); for (let i = 1; i < ticks; i++) pose = updatePose(st, p); return { pose, st }; };
    const knees = (pose: ReturnType<typeof updatePose>) => flatBoots.map(b => {
      const d = hipToAnkle(pose.shift, pose.hip - .01, pose.roll, pose.compact ?? 0, b);
      return kneeAngle(Math.hypot(d.dx, d.dy, d.dz)) / RAD;
    });

    it("draws the tuck on nearly flat skis only and gives it back to the guard progressively", () => {
      const schuss = input({ discipline: "SL", compact: 1, trunk: 1.09, knees: [2.08, 2.08], forward: 0, up: 864, cuffs: [0, 0] });
      const { pose, st } = run(schuss, 240);
      expect(pose.compact).toBeGreaterThan(.99);
      expect(pose.guard).toBeLessThan(.01);
      const carve: PoseInput = { ...schuss, edges: [30 * RAD, 30 * RAD] };
      // 50 ms after the edges are set the hands are still coming forward.
      expect(run(carve, 6, st).pose.compact).toBeGreaterThan(.7);
      const set = run(carve, 240, st).pose;
      expect(set.compact).toBeLessThan(.02);
      expect(set.guard).toBeGreaterThan(.98);
      // Other disciplines keep the mechanical tuck in the drawing.
      expect(run({ ...carve, discipline: "GS" }, 240).pose.compact).toBeUndefined();
    });

    it("folds both legs at the edge change instead of standing on a straight support leg", () => {
      const change = input({ loads: [700, 160], knees: [.3, 1.4] });
      const other = run(change, 120).pose, sl = run({ ...change, discipline: "SL" }, 120).pose;
      expect(knees(other)[0]).toBeLessThan(35);
      for (const k of knees(sl)) expect(k).toBeGreaterThan(85);
      expect(sl.hip).toBeLessThan(other.hip - .1);
    });

    it("keeps the trunk within the slalom range outside the tuck", () => {
      const deep = input({ knees: [2.0, 2.0], forward: 0, up: 1700, cuffs: [0, 0] });
      expect(run(deep, 240).pose.flex! / RAD).toBeGreaterThan(50);
      expect(run({ ...deep, discipline: "SL" }, 240).pose.flex! / RAD).toBeLessThanOrEqual(45.01);
    });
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
        const compact = Math.min(1, Math.max(0, (a.trunk - .39) / .70));
        const knees = m.skis.map((k, i) => {
          const d = hipToAnkle(pose.shift, pose.hip - .01, pose.roll, compact,
            { side: i === 0 ? -1 : 1, heave: a.legs[i].heave, roll: a.legs[i].roll ?? 0, pitch: a.legs[i].pitch, yaw: angleDiff(k.yaw, s.heading) });
          return kneeAngle(Math.hypot(d.dx, d.dy, d.dz));
        });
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
