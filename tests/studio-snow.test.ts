import { describe, expect, it } from "vitest";
import { cutOf } from "../src/game/ski-track";
import { MOST, thrownBySki, type SnowTelemetry } from "../src/game/snow-throw";

describe("Studio Kit snow feedback", () => {
  const quiet = (pace: number): SnowTelemetry => ({ vx: 0, vz: pace, heading: 0, edge: 0, height: 0, landingShock: 0, normalForceLeft: 450 });
  it("shows spray on first post-jump touchdown even with flat skis", () => {
    // Flat and quiet, a ski only lifts the fine snow that lies on the piste.
    const flat = thrownBySki(quiet(27), 0); expect(flat.mass).toBe(0); expect(flat.splash).toBe(0); expect(flat.dust).toBeLessThan(.3);
    expect(thrownBySki({ ...quiet(27), landingShock: .6 }, 0).splash).toBeGreaterThan(1);
    const air = thrownBySki({ ...quiet(27), landingShock: .6, height: .4 }, 0); expect([air.mass, air.splash, air.dust]).toEqual([0, 0, 0]);
  });
  it("adds balanced carving/scraping spray at high speeds", () => {
    const carve = thrownBySki({ ...quiet(22), edge: .7 }, 0).mass, scrape = thrownBySki({ ...quiet(22), vx: -1.5 }, 0).mass, both = thrownBySki({ ...quiet(22), edge: .7, vx: -1.5 }, 0).mass;
    expect(carve).toBeGreaterThan(.02); expect(scrape).toBeGreaterThan(1); expect(both).toBeGreaterThan(carve + scrape);
  });
  it("stays bounded and does not leak NaN on malformed speed", () => {
    const wild = thrownBySki({ ...quiet(40), vx: -100, edge: 10, landingShock: 10, normalForceLeft: 1e6 }, 0);
    expect(wild.mass).toBeLessThanOrEqual(MOST); expect(wild.splash).toBeLessThan(20); expect(wild.speed).toBeLessThan(20);
    for (const bad of [quiet(Number.NaN), { ...quiet(20), height: Number.NaN }]) {
      const t = thrownBySki(bad, 0); expect([t.mass, t.splash, t.dust, t.speed]).toEqual([0, 0, 0, 0]); expect(cutOf(bad, 0)).toBeUndefined();
    }
    const slow = thrownBySki({ ...quiet(2), landingShock: 1 }, 0); expect([slow.mass, slow.splash, slow.dust]).toEqual([0, 0, 0]);
  });
});
