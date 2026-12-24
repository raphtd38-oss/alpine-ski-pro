import * as pc from "playcanvas";
import { expect, it } from "vitest";
import { COURSES } from "../src/game/course";
import type { SkierState, Weather } from "../src/game/types";
import { SnowEffects } from "../src/render/effects";
import { BOX, FALLING, Flurry, type Roof } from "../src/render/snow-fall";
import { nullApp } from "./null-app";

/* The snow that falls from the sky (docs/NEIGE_PROJETEE.md). */

const N = 2000, all = <T>(what: (i: number) => T) => Array.from({ length: N }, (_, i) => what(i));
const share = (at: ArrayLike<number>, [x, y, z]: number[]) => Flurry.shown(at[0] - x, at[1] - y, at[2] - z);

it("stays in the world while the camera goes through it at 100 km/h", () => {
  const snow = new Flurry(N); let from = [0, 1000, 0], before = all(i => [...snow.place(i, from[0], from[1], from[2])]), met = 0;
  for (let n = 1; n <= 120; n++) {
    const to = [2 * Math.sin(n / 20), 1000 - n * .1, n * 28 / 60], now = all(i => [...snow.place(i, to[0], to[1], to[2])]);
    now.forEach((at, i) => {
      const apart = Math.hypot(at[0] - before[i][0], at[1] - before[i][1], at[2] - before[i][2]); if (apart < 1e-6) return;
      // It has changed sides: nobody sees it leave, nor come back.
      met++; expect(share(before[i], from)).toBeLessThan(.6); expect(share(at, to)).toBeLessThan(.6);
    });
    before = now; from = to;
  }
  expect(met).toBeGreaterThan(N);
});
it("falls by about a metre a second, along the speed that it is given", () => {
  const snow = new Flurry(N), dt = 1 / 100, at = all(i => [...snow.place(i, 0, 0, 0)]); snow.step(dt); const then = all(i => [...snow.place(i, 0, 0, 0)]);
  let fallen = 0, sure = 0;
  at.forEach((a, i) => {
    if (share(a, [0, 0, 0]) < .9) return; sure++; fallen += a[1] - then[i][1];
    for (let k = 0; k < 3; k++) expect(then[i][k] - a[k]).toBeCloseTo(a[k + 3] * dt, 3);
  });
  expect(sure).toBeGreaterThan(N / 3); expect(fallen / sure / dt).toBeGreaterThan(.8); expect(fallen / sure / dt).toBeLessThan(1.4);
});
it("is as thick everywhere around the camera, wherever it is", () => {
  const snow = new Flurry(N);
  for (const [seconds, centre] of [[0, [0, 0, 0]], [400, [-812, 1650, 2140]]] as const) {
    snow.step(seconds); const eighths = Array<number>(8).fill(0);
    for (let i = 0; i < N; i++) { const at = snow.place(i, centre[0], centre[1], centre[2]); centre.forEach((c, k) => expect(Math.abs(at[k] - c)).toBeLessThanOrEqual(BOX[k] / 2 + 1e-9)); eighths[(at[0] > centre[0] ? 1 : 0) + (at[1] > centre[1] ? 2 : 0) + (at[2] > centre[2] ? 4 : 0)]++; }
    for (const n of eighths) expect(n / (N / 8)).toBeCloseTo(1, 0);
  }
});

function weather(kind: Weather, roof?: Roof) {
  const app = nullApp(), camera = Object.assign(new pc.Entity("Camera"), { camera: { fov: 58, aspectRatio: 16 / 9 } }) as unknown as pc.Entity; camera.setPosition(0, 1002, 40);
  const effects = new SnowEffects(app, COURSES.SG, "high", camera, pc.Vec3.UP.clone(), kind, () => 1, roof);
  return { effects, draw: () => { app.fire("prerender"); return effects.fall!.count; } };
}
it("falls only in the weather that has some, and never under a roof", () => {
  expect(weather("clear").effects.fall).toBeUndefined(); expect(weather("overcast").effects.fall).toBeUndefined();
  const open = weather("snow").draw(), half = weather("snow", () => x => x > 0).draw(), under = weather("snow", () => () => true).draw();
  expect(open).toBeGreaterThan(300); expect(open).toBeLessThanOrEqual(.4 * FALLING.high); expect(under).toBe(0); expect(half / open).toBeGreaterThan(.3); expect(half / open).toBeLessThan(.7);
});
it("hangs in the air during a pause", () => {
  const { effects } = weather("snow"), racer = { skiEdges: () => [], onSnow: () => [] }, still = { height: 1 } as SkierState, one = () => [...effects.fall!.flurry.place(7, 0, 0, 0)];
  effects.update(still, .1, false, racer); const at = one();
  for (let k = 0; k < 20; k++) effects.update(still, 0, false, racer);
  expect(one()).toEqual(at); effects.update(still, .1, false, racer); expect(one()).not.toEqual(at);
});
