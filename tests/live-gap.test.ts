import { describe, expect, it } from "vitest";
import { LiveGap } from "../src/game/live-gap";
import type { Frame } from "../src/game/types";

// Minimal frames: only time and station matter for the gap.
const run = (points: [number, number][]) =>
  points.map(([t, z]) => ({ t, z, x: 0 }) as unknown as Frame);
const steady = run(Array.from({ length: 101 }, (_, i) => [i / 10, i] as [number, number])); // 10 m/s

describe("live gap to the personal-best ghost", () => {
  it("is zero when following the reference exactly", () => {
    const g = new LiveGap(steady);
    for (const z of [0, 12.5, 50, 99.9]) expect(g.gap(z, z / 10)).toBeCloseTo(0, 9);
  });
  it("is positive when slower and negative when faster", () => {
    const g = new LiveGap(steady);
    expect(g.gap(50, 5.5)).toBeCloseTo(0.5, 9);
    expect(g.gap(60, 5.8)).toBeCloseTo(-0.2, 9);
  });
  it("interpolates between recorded frames", () => {
    const g = new LiveGap(run([[0, 0], [1, 20], [2, 30]]));
    expect(g.gap(25, 1.5)).toBeCloseTo(0, 9);
    expect(g.gap(10, 1)).toBeCloseTo(0.5, 9);
  });
  it("uses the first crossing when the reference stalls", () => {
    const g = new LiveGap(run([[0, 0], [1, 10], [3, 10], [4, 20]]));
    expect(g.gap(10, 1)).toBeCloseTo(0, 9);
  });
  it("restarts its cursor when the station goes back (restart or replay seek)", () => {
    const g = new LiveGap(steady);
    expect(g.gap(90, 9)).toBeCloseTo(0, 9);
    expect(g.gap(5, 0.7)).toBeCloseTo(0.2, 9);
  });
  it("has no value without a reference or beyond its end", () => {
    expect(new LiveGap([]).gap(10, 1)).toBeUndefined();
    expect(new LiveGap(steady).gap(150, 15)).toBeUndefined();
    expect(new LiveGap(steady).gap(Number.NaN, 1)).toBeUndefined();
  });
});
