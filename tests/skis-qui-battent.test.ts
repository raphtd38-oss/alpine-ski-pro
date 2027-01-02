import { describe, expect, it } from "vitest";
import { EQUIPMENT } from "../src/game/course";
import { interpolateSkiTelemetry } from "../src/game/ski-telemetry";
import type { Course, Frame } from "../src/game/types";
import { SKI_CORNERS, skiSurface } from "../src/render/race-ski";
import { Body, stageOf } from "../src/render/racer/body";
import { beat, beatAt, BeatingSkis, restingEnds } from "../src/render/racer/flutter";
import { edgesOf } from "../src/render/racer/touch";
import { drawnRun, loadCourse } from "./drawn-run";

/* The free ends of the skis beat on the small bumps of the piste, faster and
 * higher with the speed (docs/POSITION_DE_VITESSE.md). */

const H = 1 / 360;
/** The shovel of a ski run straight at a speed (km/h) with a load (N). */
function run(id: "SL" | "GS" | "SG" | "DH", kmh: number, load: number, seconds = 20, soft = 0) {
  const ends = restingEnds(), e = EQUIPMENT[id], v = kmh / 3.6, up: number[] = []; let tops = 0, rate = 0;
  for (let k = 0; k < seconds / H; k++) {
    const z = 300 + v * k * H;
    beat(ends, e, [{ x: 3, z: z - .9 }, { x: 3, z: z + .9 }], v, load, soft, H);
    if (rate > 0 && ends[1].rate <= 0) tops++;
    rate = ends[1].rate; up.push(ends[1].up);
  }
  const sorted = [...up].sort((a, b) => a - b);
  return { up, least: sorted[0], high: sorted[Math.floor(.95 * sorted.length)], perSecond: tops / seconds };
}

describe("the free ends of the skis", () => {
  it("beat higher and faster with the speed, never under the snow", () => {
    for (const id of ["SL", "GS", "SG", "DH"] as const) {
      const slow = run(id, 30, 430), fast = run(id, 115, 430);
      expect(fast.high, id).toBeGreaterThan(2 * slow.high); expect(fast.perSecond).toBeGreaterThan(slow.perSecond);
      expect(Math.min(slow.least, fast.least), id).toBeGreaterThanOrEqual(0);
    }
  });

  it("shake where skis were measured to, by a few centimetres at the most", () => {
    // Shins shake most between 10 and 20 Hz, skis chatter between 15 and 25
    // (Spörri et al. 2017, doi 10.3389/fphys.2017.00522).
    for (const [id, kmh] of [["GS", 70], ["SG", 95], ["DH", 110]] as const) {
      const { perSecond, high, up } = run(id, kmh, 430);
      expect(perSecond, id).toBeGreaterThan(10); expect(perSecond, id).toBeLessThan(25);
      expect(high, id).toBeGreaterThan(.008); expect(Math.max(...up), id).toBeLessThan(.06);
    }
  });

  it("keep to the snow on a loaded edge and in fresh snow", () => {
    const flat = run("DH", 110, 430).high;
    expect(run("DH", 110, 1700).high).toBeLessThan(.4 * flat); expect(run("DH", 110, 430, 20, 1).high).toBeLessThan(.5 * flat);
  });

  it("die down in the air", () => {
    const ends = restingEnds(), e = EQUIPMENT.DH; ends[1].up = .03;
    const high: number[] = [];
    for (let k = 0; k < 1 / H; k++) { beat(ends, e, [{ x: 0, z: 0 }, { x: 0, z: 0 }], 30, 0, 0, H); high.push(Math.abs(ends[1].up)); }
    expect(Math.max(...high.slice(0, 40))).toBeGreaterThan(.02); expect(Math.max(...high.slice(-60))).toBeLessThan(.004);
  });

  it("move the drawn ski ahead of the boot and behind it, not under it", () => {
    const e = EQUIPMENT.DH, still = new Float32Array(3 * SKI_CORNERS), moved = new Float32Array(3 * SKI_CORNERS), normals = new Float32Array(3 * SKI_CORNERS);
    skiSurface(e, .004, 0, still, normals); skiSurface(e, .004, 0, moved, normals, [.01, .02]);
    for (let i = 0; i < still.length; i += 3) {
      const t = still[i + 2] / (e.length / 2), by = moved[i + 1] - still[i + 1];
      expect(by).toBeCloseTo(beatAt(t, [.01, .02]), 5); if (Math.abs(t) < .3) expect(by).toBe(0); else expect(by).toBeGreaterThanOrEqual(0);
    }
    expect(beatAt(1, [0, .02])).toBeGreaterThan(.02);
  });

  it("beat in a replay as they did in the run, and stand still when it is paused", async () => {
    // A replay keeps 30 pictures a second and draws what is between them.
    const id = "DH", e = EQUIPMENT[id], frames: Frame[] = []; let course!: Course;
    await loadCourse(id); drawnRun(id, (f, c) => { frames.push(f); course = c; }, { stride: 2, until: 34 });
    const drawn = (list: Frame[]) => {
      const body = new Body(e), skis = new BeatingSkis(), up: number[] = []; let tops = 0, seconds = 0, rate = 0;
      list.forEach((f, i) => {
        const dt = i ? f.t - list[i - 1].t : 0, stage = stageOf(f, course), g = body.pose(f, course, dt, stage);
        skis.move(e, edgesOf(g, stage, e), [f.normalForceLeft, f.normalForceRight], dt);
        if (f.t < 24) return;
        const now = skis.ends[0][1].rate; if (rate > 0 && now <= 0) tops++;
        rate = now; seconds += dt; up.push(skis.flap(0)[1]);
      });
      return { high: up.sort((a, b) => a - b)[Math.floor(.95 * up.length)], perSecond: tops / seconds };
    };
    const kept = frames.filter((_, i) => i % 2 === 0), mix = (a: number, b: number) => (a + b) / 2;
    const replayed = kept.flatMap((a, i) => { const b = kept[i + 1]; if (!b) return [a];
      return [a, { ...a, ...Object.fromEntries((["t", "x", "z", "vx", "vz", "heading", "height", "edge"] as const).map(k => [k, mix(a[k] ?? 0, b[k] ?? 0)])), ...interpolateSkiTelemetry(a, b, .5) } as Frame]; });
    const live = drawn(frames), again = drawn(replayed);
    expect(live.high).toBeGreaterThan(.01); expect(again.high).toBeGreaterThan(.75 * live.high); expect(again.high).toBeLessThan(1.25 * live.high);
    expect(again.perSecond).toBeGreaterThan(.8 * live.perSecond); expect(again.perSecond).toBeLessThan(1.2 * live.perSecond);

    const skis = new BeatingSkis(), at = (z: number): Parameters<BeatingSkis["move"]>[1] => [[{ x: 0, y: 0, z: z - 1 }, { x: 0, y: 0, z: z + 1 }], [{ x: .4, y: 0, z: z - 1 }, { x: .4, y: 0, z: z + 1 }]];
    for (let k = 0; k < 90; k++) skis.move(e, at(k * .5), [430, 430], 1 / 60);
    const held = [...skis.flap(0), ...skis.flap(1)]; expect(Math.max(...held)).toBeGreaterThan(0);
    skis.move(e, at(89 * .5), [430, 430], 0); expect([...skis.flap(0), ...skis.flap(1)]).toEqual(held);
    skis.move(e, at(900), [430, 430], 1 / 60); expect([...skis.flap(0), ...skis.flap(1)]).toEqual([0, 0, 0, 0]);
  }, 60_000);
});
