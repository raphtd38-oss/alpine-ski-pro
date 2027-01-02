import * as pc from "playcanvas";
import { beforeAll, describe, expect, it } from "vitest";
import { EQUIPMENT, terrainHeight } from "../src/game/course";
import { FIXED_DT, initialState } from "../src/game/physics";
import { replayAt } from "../src/game/race";
import { CRUMB, DUST, FLIGHTS, GRAIN, KINDS, SnowCloud, type Patch } from "../src/game/snow-cloud";
import { MOST, Outlet, thrownBySki } from "../src/game/snow-throw";
import { sampleSnowSurface } from "../src/game/surface";
import type { Course, Discipline, Frame, SkierState } from "../src/game/types";
import { SnowEffects, type OnSnow } from "../src/render/effects";
import { Body, stageOf } from "../src/render/racer/body";
import { edgesOf, partsOf } from "../src/render/racer/touch";
import { CROWD, OPACITY, seen } from "../src/render/snow-spray";
import { dice, drawnRun, loadCourse } from "./drawn-run";
import { nullApp } from "./null-app";

/* The snow that the racer throws (docs/NEIGE_PROJETEE.md). */

const flat: Patch = { x: 0, z: 0, height: 0, slopeX: 0, slopeZ: 0 };
const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;
const share = (v: number[], p: number) => [...v].sort((a, b) => a - b)[Math.floor(p * (v.length - 1))];
const all = <T>(cloud: SnowCloud, what: (i: number) => T) => Array.from({ length: cloud.count }, (_, i) => what(i));

describe("a flake in the air", () => {
  it("flies the same way whatever the pace of the pictures", () => {
    for (const kind of KINDS) {
      const ends = [1 / 24, 1 / 60, 1 / 240].map(dt => {
        const cloud = new SnowCloud(1, () => .999); cloud.add(kind, 0, 1.2, 0, -5, 3, 2, flat, 0, 20);
        for (let t = 0; t < .25 - 1e-9; t += dt) cloud.step(Math.min(dt, .25 - t));
        return [...cloud.at];
      });
      for (const end of ends) end.forEach((v, k) => expect(v, `kind ${kind}`).toBeCloseTo(ends[0][k], 1.5));
    }
  });
  it("falls back on the snow, and dust hangs over it", () => {
    const cloud = new SnowCloud(300, dice(4));
    for (let n = 0; n < 300; n++) cloud.add(KINDS[n % 3], 0, .05, 0, 3 * Math.cos(n), 2.5, 3 * Math.sin(n), flat, 0, 0);
    let high = 0; const kinds = new Set<number>();
    for (let k = 0; k < 150; k++) {
      cloud.step(1 / 60); for (let i = 0; i < cloud.count; i++) { high = Math.max(high, cloud.above(i)); if (cloud.kind[i] === DUST) expect(cloud.above(i)).toBeGreaterThan(0); }
      if (k === 100) for (let i = 0; i < cloud.count; i++) kinds.add(cloud.kind[i]);
    }
    expect(high).toBeLessThan(1); expect(kinds.has(DUST)).toBe(true); expect(kinds.has(CRUMB)).toBe(false); expect(kinds.has(GRAIN)).toBe(false);
    expect(cloud.count).toBe(0); expect(Math.max(...FLIGHTS.map(f => f.long))).toBeLessThan(2.5);
  });
});

describe("a ski that slides at 20 m/s", () => {
  /** Flies the snow of a steady turn; `dt`: seconds between two pictures. */
  function turning(dt: number, seconds = 2.5) {
    const cloud = new SnowCloud(6000, dice(2)), outlet = new Outlet(cloud, dice(3), 1), s = { vx: -.4, vz: 20, height: 0, heading: 0, edge: .7, normalForceLeft: 1100 }, t = thrownBySki(s, 0); let made = 0, z = 0;
    for (let n = 0; n < Math.round(seconds / dt); n++) { z = 20 * (n + 1) * dt; const before = cloud.count; outlet.throwFromSki(t, { x: 0, y: 0, z: z - .9 }, { x: 0, y: 0, z: z + .8 }, flat, s.vx, s.vz, dt); made += cloud.count - before; cloud.step(dt); }
    return { cloud, made, mass: t.mass, z };
  }
  it("throws as much, as high and as far at any pace of the pictures", () => {
    const [slow, usual, fast] = [1 / 30, 1 / 60, 1 / 144].map(dt => { const { cloud, made } = turning(dt); return { made, high: mean(all(cloud, i => cloud.above(i))), aside: mean(all(cloud, i => cloud.at[i * 3])), count: cloud.count }; });
    for (const other of [slow, fast]) {
      expect(other.made / usual.made).toBeCloseTo(1, 1.3); expect(other.count / usual.count).toBeCloseTo(1, .8);
      expect(Math.abs(other.high - usual.high)).toBeLessThan(.04); expect(Math.abs(other.aside - usual.aside)).toBeLessThan(.08);
    }
  });
  it("hides about three square metres for each kilogram a second, no higher than the waist", () => {
    const { cloud, mass } = turning(1 / 60), hidden = all(cloud, i => Math.PI * cloud.radius(i) ** 2 * OPACITY[cloud.kind[i]] * seen(cloud.kind[i], cloud.age[i] / cloud.life[i], cloud.age[i]) * .35).reduce((a, b) => a + b);
    expect(mass).toBeGreaterThan(2); expect(mass).toBeLessThan(6);
    expect(hidden / mass).toBeGreaterThan(1); expect(hidden / mass).toBeLessThan(5);
    const above = all(cloud, i => cloud.above(i)); expect(share(above, .9)).toBeGreaterThan(.2); expect(share(above, .9)).toBeLessThan(.9); expect(Math.max(...above)).toBeLessThan(2);
  });
});

/** The racer without his model: he touches the snow where the game draws him. */
class Stand implements OnSnow {
  private readonly body: Body;
  private last?: { figure: ReturnType<Body["pose"]>; stage: ReturnType<typeof stageOf> };
  constructor(private readonly id: Discipline) { this.body = new Body(EQUIPMENT[id]); }
  pose(f: Frame, c: Course, dt: number) { const stage = stageOf(f, c); this.last = { stage, figure: this.body.pose(f, c, dt, stage) }; }
  skiEdges() { return edgesOf(this.last!.figure, this.last!.stage, EQUIPMENT[this.id]); }
  onSnow() { return partsOf(this.last!.figure, this.last!.stage, EQUIPMENT[this.id]); }
}
const effectsOf = (c: Course) => new SnowEffects(nullApp(), c, "high", new pc.Entity("Camera"), new pc.Vec3(-.5, .55, .67).normalize(), "clear", () => 1);
/** Points of the tracks that show on the piste. */
const marks = (e: SnowEffects) => e.tracks.lanes.flatMap(l => l.pieces.flatMap(p => p.instance.visible ? Array.from({ length: p.rows * 12 }, (_, i) => p.data.subarray(i * 12, i * 12 + 12)) : [])).filter(v => v[11] > .5);

describe.each(["SL", "GS", "SG", "DH"] as const)("the snow of a run in %s", id => {
  let course: Course;
  beforeAll(async () => { course = await loadCourse(id); });

  it("comes from what the skis do in the physics, and stays bounded", () => {
    const thrown: number[] = [], slides: [number, number][] = [];
    drawnRun(id, (_, c, __, s) => {
      const snow = sampleSnowSurface(s.x, s.z, c, "clear"), both = ([0, 1] as const).map(ski => thrownBySki(s, ski, snow));
      for (const t of both) { expect(Number.isFinite(t.mass + t.speed + t.rise + t.dust + t.splash)).toBe(true); expect(t.mass).toBeLessThanOrEqual(MOST); }
      if (s.height > .005) { expect(both.map(t => t.mass + t.splash + t.dust)).toEqual([0, 0]); return; }
      thrown.push(both[0].mass + both[1].mass);
      both.forEach((t, ski) => { const yaw = (ski ? s.skiYawRight : s.skiYawLeft)!; slides.push([Math.abs(s.vx * Math.cos(yaw) - s.vz * Math.sin(yaw)), t.mass]); });
    }, { stride: 6 });
    // A few kilograms a second, ten and more only in the hardest skids. Where he
    // checks his speed with his skis a little across his way, .3 rad at 23 m/s
    // under two body weights, the racer loses some 12 kW to the snow: enough to
    // throw 40 to 50 kg of it a second at 15 m/s with both skis.
    expect(share(thrown, .1)).toBeLessThan(1); expect(share(thrown, .5)).toBeLessThan(5); expect(share(thrown, .9)).toBeGreaterThan(2); expect(share(thrown, .99)).toBeGreaterThan(4); expect(share(thrown, .99)).toBeLessThan(50);
    // The ski that slides most throws most.
    const most = slides.sort((a, b) => b[0] - a[0]), tenth = Math.floor(slides.length / 10);
    expect(mean(most.slice(0, tenth).map(v => v[1]))).toBeGreaterThan(3 * mean(most.slice(-tenth).map(v => v[1])));
  }, 60_000);

  it("is the same in the replay as in the run, and stops with the pause", () => {
    const live = effectsOf(course), again = effectsOf(course), stand = new Stand(id), dt = 2 * FIXED_DT, counts: { t: number; count: number }[] = [];
    const race = drawnRun(id, (f, c, step, s) => { stand.pose(f, c, step); live.update(s, step, true, stand); counts.push({ t: f.t, count: live.spray.cloud.count }); }, { stride: 2, until: 14 });
    const most = Math.max(...counts.map(c => c.count)); expect(most).toBeGreaterThan(200); expect(most).toBeLessThanOrEqual(CROWD.high);
    const other = new Stand(id), state = initialState(), replayed = (t: number) => { const f = replayAt(race.frames, t)!; return { f, s: { ...state, ...f, vx: f.vx!, vz: f.vz! } as SkierState }; };
    const apart = counts.map(({ t, count }) => { const { f, s } = replayed(t); other.pose(f, course, dt); again.update(s, dt, true, other); return Math.abs(again.spray.cloud.count - count); });
    expect(mean(apart)).toBeLessThan(.06 * most); expect(share(apart, .99)).toBeLessThan(.2 * most);
    // Paused: nothing leaves, nothing moves, nothing goes.
    const held = again.spray.cloud.count, at = [...again.spray.cloud.at.subarray(0, held * 3)], laid = marks(again).length, { s } = replayed(13);
    for (let k = 0; k < 30; k++) again.update(s, 0, true, other);
    expect(again.spray.cloud.count).toBe(held); expect([...again.spray.cloud.at.subarray(0, held * 3)]).toEqual(at); expect(marks(again)).toHaveLength(laid);
    // A new run finds a clean piste.
    expect(laid).toBeGreaterThan(200); again.reset(); expect(again.spray.cloud.count).toBe(0); expect(marks(again)).toHaveLength(0);
    live.destroy(); again.destroy();
  }, 60_000);

  it("leaves its tracks on the snow that is drawn, under the skis that are drawn", () => {
    const effects = effectsOf(course), stand = new Stand(id), ways: { x: number; z: number }[][] = [[], []];
    drawnRun(id, (f, c, dt, s) => { stand.pose(f, c, dt); if (s.height <= .005) stand.skiEdges().forEach(([tail], i) => ways[i].push(tail)); effects.update(s, dt, true, stand); }, { stride: 2, until: 12 });
    const points = marks(effects); expect(points.length).toBeGreaterThan(300);
    for (const p of points) { const over = p[1] - terrainHeight(p[0], p[2], course); expect(over).toBeGreaterThan(.014); expect(over).toBeLessThan(.12); }
    effects.tracks.lanes.slice(0, 2).forEach((lane, i) => {
      let laid = 0;
      for (const p of lane.pieces) for (let row = 0; row < p.rows; row++) {
        const o = (row * 12 + 4) * 12, x = p.data[o], z = p.data[o + 2]; if (p.data[o + 11] < .5) continue;
        laid++; expect(Math.min(...ways[i].map(w => Math.hypot(w.x - x, w.z - z)))).toBeLessThan(.02);
      }
      expect(laid).toBeGreaterThan(100);
    });
    effects.destroy();
  }, 60_000);
});

describe("a ski that came off", () => {
  it("draws its own line and throws its own snow; the trail of its racer stays his", async () => {
    const course = await loadCourse("GS"), dt = 1 / 60, away = 14, on = (x: number, z: number) => ({ x, y: terrainHeight(x, z, course), z });
    const slides = (free: boolean) => {
      const effects = effectsOf(course), state: SkierState = { ...initialState(), z: 300, vx: 0, vz: 12, crashCause: "edge" };
      for (let k = 0; k < 90; k++) {
        state.z += 12 * dt;
        const { x, z } = state, body = [-.25, .3].map(aside => ({ ...on(x + aside, z), width: .3, digs: .0015, touches: true }));
        // Two skis of three parts each; the right one goes slower, far aside.
        const skis = [0, 1].flatMap(i => [-.8, 0, .7].map(share => (i === 0 && free ? { ...on(x + away, 300 + .6 * (z - 300) + share), width: .1, digs: .006, touches: true, free: true } : { ...on(x, z + share), width: .1, digs: .006, touches: true })));
        effects.update(state, dt, true, { skiEdges: () => [], onSnow: () => [...body, ...skis] });
      }
      const laid = effects.tracks.lanes.map(l => l.pieces.flatMap(p => Array.from({ length: p.rows * 12 }, (_, i) => [...p.data.subarray(i * 12, i * 12 + 12)]))), { cloud } = effects.spray;
      const flakes = all(cloud, i => ({ x: cloud.at[3 * i], over: cloud.at[3 * i + 1] - terrainHeight(cloud.at[3 * i], cloud.at[3 * i + 2], course) })).filter(f => Math.abs(f.x - state.x - away) < 3);
      effects.destroy(); return { laid, flakes, x: state.x };
    };
    const worn = slides(false), off = slides(true);
    expect(worn.laid[0]).toHaveLength(0); expect(worn.flakes).toHaveLength(0);
    // His own trail: the same, under a metre and a half with its banks.
    expect(off.laid[2]).toEqual(worn.laid[2]); expect(off.laid[2].length).toBeGreaterThan(300);
    // The ski's: where it went, on the snow, and thin.
    const line = off.laid[0].filter(v => v[11] > .5); expect(line.length).toBeGreaterThan(200);
    for (const [x, y, z] of line) { expect(Math.abs(x - off.x - away)).toBeLessThan(.35); expect(y - terrainHeight(x, z, course)).toBeLessThan(.06); expect(y - terrainHeight(x, z, course)).toBeGreaterThan(.01); }
    expect(off.flakes.length).toBeGreaterThan(5); for (const { over } of off.flakes) { expect(over).toBeGreaterThan(-.3); expect(over).toBeLessThan(3); }
  });
});
