import * as pc from "playcanvas";
import { describe, expect, it } from "vitest";
import { cutOf, RELIEF, rowOf, slideRow, slopesOf, sunlitOf, type Cut } from "../src/game/ski-track";
import type { SnowTelemetry } from "../src/game/snow-throw";
import { SkiTracks } from "../src/render/ski-tracks";
import { nullApp } from "./null-app";

/* What the skis leave on the piste (docs/NEIGE_PROJETEE.md). */

const carve: SnowTelemetry = { vx: 0, vz: 25, height: 0, heading: 0, edge: .8, normalForceLeft: 1200 };
const CUT: Cut = { side: 1, depth: .012, tilt: .8, groove: .012, swept: .1, bank: .08, high: .024, crumbs: .5 };
const lanesUnder = (sun: pc.Vec3, light = 1) => { const { lanes } = new SkiTracks(nullApp(), new pc.Entity(), "high", sun.normalize(), light, 1); return lanes[0]; };
const shown = (lane: ReturnType<typeof lanesUnder>) => lane.pieces.filter(p => p.instance.visible);

describe("the track of a ski", () => {
  it("is a thin groove when it carves and a scraped band when it slides", () => {
    const clean = cutOf(carve, 0)!, slid = cutOf({ ...carve, vx: -2.5 }, 0)!;
    expect(clean.swept).toBeLessThan(.01); expect(clean.groove).toBeLessThan(.066);
    // The band is as wide as the way that the tail and the tip leave between them.
    expect(slid.swept).toBeCloseTo(1.7 * 2.5 / Math.hypot(2.5, 25), 5); expect(slid.bank).toBeGreaterThan(3 * clean.bank);
    // Deeper under a load, shallower on ice, deeper in soft snow; the flat ski marks its whole width.
    const deep = (s: SnowTelemetry, snow = { ice: 0, depth: 0 }) => cutOf(s, 0, snow)!.depth;
    expect(deep({ ...carve, normalForceLeft: 2400 })).toBeCloseTo(2 * deep(carve), 6);
    expect(deep(carve, { ice: 1, depth: 0 })).toBeLessThan(.5 * deep(carve)); expect(deep(carve, { ice: 0, depth: .5 })).toBeGreaterThan(1.5 * deep(carve));
    expect(cutOf({ ...carve, edge: 0 }, 0)!.groove).toBeGreaterThan(.06);
  });
  it("is not there without a ski that presses the snow", () => {
    for (const s of [{ ...carve, height: .02 }, { ...carve, normalForceLeft: 5 }, { ...carve, vz: .5 }, { ...carve, crashCause: "edge" as const }]) expect(cutOf(s, 0)).toBeUndefined();
  });
  it("has a relief that holds together: a groove under the piste, a bank over it", () => {
    for (const row of [rowOf(CUT), slideRow(.7), rowOf(cutOf(carve, 0)!)]) {
      const at = row.at.slice(0, RELIEF); expect(at).toEqual([...at].sort((a, b) => a - b));
      expect(Math.min(...row.high)).toBeLessThan(0); expect(Math.max(...row.high)).toBeGreaterThan(0); expect(row.high[0]).toBe(0); expect(row.high[RELIEF - 1]).toBe(0);
      // It fades into the piste on both sides.
      expect(row.cover[0]).toBe(0); expect(row.cover[RELIEF - 1]).toBe(0); expect(slopesOf(row).every(v => Math.abs(v) <= 1.3)).toBe(true);
    }
  });
  it("shades itself: a low sun leaves the groove dark behind its bank", () => {
    const row = rowOf(CUT), mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;
    // The bank is on the +u side: the sun comes from there, from the other side, or from above.
    const behind = sunlitOf(row, .95, .3), open = sunlitOf(row, -.95, .3), noon = sunlitOf(row, .05, 1);
    expect(behind[4]).toBeLessThan(.2); expect(noon.every(v => v > .95)).toBe(true); expect(mean(open.slice(5, 8))).toBeGreaterThan(mean(behind.slice(3, 6)));
    for (const v of [...behind, ...open]) { expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThanOrEqual(1); }
  });
});

describe("the tracks laid on the piste", () => {
  const go = (lane: ReturnType<typeof lanesUnder>, x: number, z: number, side = 1, firm = true, light = 1) => lane.go({ x, z }, side, firm, rowOf(CUT), () => 0, light, 0);
  it("begin again on the other side when the turn changes", () => {
    const lane = lanesUnder(new pc.Vec3(0, 1, 0)), bank = () => { const p = lane.pieces.find(q => q.rows)!, o = ((p.rows - 1) * 12 + 7) * 12; return p.data[o]; };
    for (let z = 0; z < 4; z++) go(lane, 0, z); expect(bank()).toBeGreaterThan(0);
    for (let z = 4; z < 8; z++) go(lane, 0, z, -1, false); expect(bank()).toBeGreaterThan(0);
    for (let z = 8; z < 12; z++) go(lane, 0, z, -1); expect(bank()).toBeLessThan(0);
  });
  it("do not cross a jump, and stay in bounds however long the run", () => {
    const lane = lanesUnder(new pc.Vec3(0, 1, 0)); for (let z = 0; z < 3; z++) go(lane, 0, z);
    for (let z = 60; z < 63; z++) go(lane, 0, z);
    const p = lane.pieces[0], seen = Array.from({ length: p.rows }, (_, i) => ({ z: p.data[(i * 12 + 4) * 12 + 2], cover: p.data[(i * 12 + 4) * 12 + 11] }));
    for (let i = 1; i < seen.length; i++) if (seen[i].z - seen[i - 1].z > 2) expect([seen[i - 1].cover, seen[i].cover]).toEqual([0, 0]);
    expect(seen.some(v => v.z > 60)).toBe(true);
    for (let k = 0; k < 9000; k++) go(lane, 3 * Math.sin(k / 40), 63 + .4 * k); expect(shown(lane).length).toBe(lane.pieces.length); expect(lane.pieces.every(q => q.rows <= 48)).toBe(true);
    // The last pieces are the ones kept.
    expect(Math.min(...lane.pieces.map(q => q.data[4 * 12 + 2]))).toBeGreaterThan(3600 - 48 * .4 * lane.pieces.length - 5);
    lane.clear(); expect(shown(lane)).toHaveLength(0);
  });
  it("are as light as the piste where they are flat, and darker in the shadow", () => {
    const flatRow = { at: rowOf(CUT).at, high: Array<number>(12).fill(0), cover: Array<number>(12).fill(1) };
    const light = (row: ReturnType<typeof rowOf>, sunlight: number, direct = 1) => {
      const lane = lanesUnder(new pc.Vec3(.9, .5, 0), direct); for (let z = 0; z < 3; z++) lane.go({ x: 0, z }, 1, true, row, () => 0, sunlight, 0);
      return Array.from({ length: RELIEF }, (_, j) => lane.pieces[0].data[(12 + j) * 12 + 9]);
    };
    const flat = light(flatRow, 1), cut = light(rowOf(CUT), 1), shade = light(rowOf(CUT), 0), covered = light(rowOf(CUT), 1, .12);
    // Same tint everywhere on the flat; the groove hidden from the sun is far darker, less so under clouds.
    expect(Math.max(...flat.slice(0, 7)) - Math.min(...flat.slice(0, 7))).toBeLessThan(1e-6); expect(flat[4]).toBeGreaterThan(.8);
    expect(Math.min(...cut)).toBeLessThan(.6 * flat[4]); expect(Math.min(...covered)).toBeGreaterThan(Math.min(...cut) + .1);
    // In the shadow of the mountains there is no sun to hide: only its tint remains.
    expect(Math.max(...shade.slice(0, 7)) - Math.min(...shade.slice(0, 7))).toBeLessThan(1e-6); expect(shade[4]).toBeLessThan(flat[4]);
  });
});
