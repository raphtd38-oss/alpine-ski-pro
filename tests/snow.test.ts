import { describe, expect, it } from "vitest";
import * as pc from "playcanvas";
import { ACROSS, RELIEF, rowOf, type Cut } from "../src/game/ski-track";
import { SnowCloud, type Patch } from "../src/game/snow-cloud";
import { Outlet, thrownBySki } from "../src/game/snow-throw";
import { SkiTracks } from "../src/render/ski-tracks";
import { nullApp } from "./null-app";

/** Numbers of a point of a track, and height that it is drawn over the piste. */
const POINT = 12, OVER = .015;
/** A carve that throws its snow to the right (-X) of a racer who goes to +Z. */
const CARVE: Cut = { side: 1, depth: .01, tilt: .7, groove: .012, swept: 0, bank: .06, high: .018, crumbs: .3 };
const sun = new pc.Vec3(-.5, .55, .67).normalize();
/** Rows laid by a lane, each with its points across the way. */
const rowsOf = (lane: SkiTracks["lanes"][number]) => lane.pieces.flatMap(p => Array.from({ length: p.rows }, (_, i) => Array.from({ length: ACROSS }, (_, j) => {
  const o = (i * ACROSS + j) * POINT, d = p.data; return { x: d[o], y: d[o + 1], z: d[o + 2], cover: d[o + 11], all: [...d.subarray(o, o + POINT)] };
})));
/** Point of a row where the edge of the ski went. */
const EDGE_AT = 4;

describe("snow effects geometry", () => {
  const heightAt = (x: number, z: number) => -0.2 * z + 0.03 * x;
  const tracks = () => new SkiTracks(nullApp(), new pc.Entity(), "high", sun, 1, 2);
  it("keeps both ski trails apart and on the actual slope", () => {
    const { lanes } = tracks();
    for (let z = 0; z <= 3; z += .5) lanes.forEach((lane, i) => lane.go({ x: i ? .17 : -.17, z }, 1, true, rowOf(CARVE), heightAt, 1, 0));
    lanes.forEach((lane, i) => {
      const rows = rowsOf(lane); expect(rows.length).toBeGreaterThan(5);
      for (const row of rows) {
        expect(row[EDGE_AT].x).toBeCloseTo(i ? .17 : -.17, 5);
        for (const p of row) { const over = p.y - heightAt(p.x, p.z) - OVER; expect(over).toBeGreaterThan(-1e-5); expect(over).toBeLessThan(CARVE.high + 1e-5); }
      }
    });
    // Neither covers the other.
    const [left, right] = lanes.map(l => rowsOf(l).flat().filter(p => p.cover > .5).map(p => p.x));
    expect(Math.max(...left)).toBeLessThan(Math.min(...right));
  });

  it("makes track ribbons perpendicular to the travelled curve", () => {
    const [lane] = tracks().lanes, way = (t: number) => ({ x: 12 * (1 - Math.cos(t)), z: 12 * Math.sin(t) });
    for (let k = 0; k <= 20; k++) lane.go(way(k * .05), 1, true, rowOf(CARVE), heightAt, 1, 0);
    const rows = rowsOf(lane); expect(rows).toHaveLength(21);
    for (let k = 1; k < rows.length; k++) {
      const a = rows[k][0], b = rows[k][RELIEF - 1], from = way((k - 1) * .05), to = way(k * .05), width = Math.hypot(b.x - a.x, b.z - a.z);
      expect(((b.x - a.x) * (to.x - from.x) + (b.z - a.z) * (to.z - from.z)) / width).toBeCloseTo(0, 5);
      const { at } = rowOf(CARVE); expect(width).toBeCloseTo(at[RELIEF - 1] - at[0], 4);
    }
  });

  it("supports zero-distance samples without NaN", () => {
    const [lane] = tracks().lanes, same = { x: 0, z: 4 };
    for (let k = 0; k < 3; k++) lane.go(same, 1, true, rowOf(CARVE), heightAt, 1, 0);
    expect(rowsOf(lane)).toHaveLength(0);
    lane.go({ x: 0, z: 4.5 }, 1, true, rowOf({ ...CARVE, depth: 0, bank: 0, high: 0 }), heightAt, 1, 0); lane.go({ x: 0, z: 4.5 }, 1, true, rowOf(CARVE), heightAt, 1, 0);
    const rows = rowsOf(lane); expect(rows).toHaveLength(2);
    expect(rows.flat().flatMap(p => p.all).every(Number.isFinite)).toBe(true);
  });

  it("throws snow behind and outward, following the skier's heading", () => {
    /** Mean speed of the snow of a turn, along the racer and to his left. */
    const thrown = (heading: number, edge: number) => {
      let seed = 1; const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647, cloud = new SnowCloud(4000, random), outlet = new Outlet(cloud, random, 1);
      const sin = Math.sin(heading), cos = Math.cos(heading), pace = 14, slide = -.4 * Math.sign(edge), vx = pace * sin + slide * cos, vz = pace * cos - slide * sin, flat: Patch = { x: 0, z: 0, height: 0, slopeX: 0, slopeZ: 0 };
      const at = (t: number, s: number) => ({ x: vx * t + sin * s, y: 0, z: vz * t + cos * s }), t = thrownBySki({ vx, vz, height: 0, edge, heading, normalForceLeft: 900 }, 0);
      for (let k = 0; k < 12; k++) outlet.throwFromSki(t, at(k / 60, -.8), at(k / 60, .7), flat, vx, vz, 1 / 60);
      let along = 0, left = 0; for (let i = 0; i < cloud.count; i++) { const x = cloud.speed[i * 3], z = cloud.speed[i * 3 + 2]; along += x * sin + z * cos; left += x * cos - z * sin; }
      expect(cloud.count).toBeGreaterThan(20);
      return { along: along / cloud.count, left: left / cloud.count };
    };
    for (const heading of [0, .7, -1.2]) {
      const a = thrown(heading, .5), b = thrown(heading, -.5);
      // It is left behind by a racer who goes at 14 m/s, on the outside of his turn.
      for (const { along } of [a, b]) expect(along).toBeLessThan(.35 * 14);
      expect(a.left).toBeLessThan(-1); expect(b.left).toBeGreaterThan(1);
    }
  });
});

it('places both grooves on actual independent rendered ski contact points',()=>{
  const { lanes } = new SkiTracks(nullApp(), new pc.Entity(), "high", sun, 1, 2), ways = [[{x:-.3,z:.1},{x:-.4,z:2.15}],[{x:.2,z:0},{x:.25,z:2}]];
  lanes.forEach((lane,i)=>{ for (const to of ways[i]) lane.go(to,1,true,rowOf(CARVE),()=>0,1,0); });
  lanes.forEach((lane,i)=>{ const rows=rowsOf(lane); expect(rows).toHaveLength(2); rows.forEach((row,k)=>{ expect(row[EDGE_AT].x).toBeCloseTo(ways[i][k].x,5); expect(row[EDGE_AT].z).toBeCloseTo(ways[i][k].z,5); }); });
});
