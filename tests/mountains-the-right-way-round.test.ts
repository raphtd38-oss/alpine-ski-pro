import { describe, expect, it } from "vitest";
import { activeCortinaSurroundings } from "../src/game/cortina-surroundings";
import type { Discipline } from "../src/game/types";
import { activeVenetoTerrain } from "../src/game/veneto-terrain";
import { loadCourse } from "./drawn-run";

/* The mountains of the game are those of a map, and not their picture in a
 * mirror (docs/ENDROIT.md): known summits stand on their real side of each
 * course, seen from its start. */

/** Latitude and longitude (deg): of the start, of the finish, and of summits
 * with their height (m), as published (sources in docs/ENDROIT.md). */
const PLACES: Record<Discipline, { start: Place; finish: Place; left: Summit[]; right: Summit[] }> = {
  SG: { start: [46.53657, 12.08086], finish: [46.53618, 12.10372], left: [["Cristallo", 46.57545, 12.20054, 3221]], right: [["Antelao", 46.45222, 12.26167, 3264]] },
  GS: { start: [46.47328, 7.54717], finish: [46.48231, 7.55631], left: [["Albristhorn", 46.49778, 7.48778, 2762]], right: [["Wildstrubel", 46.40034, 7.52863, 3244]] },
  SL: { start: [47.38900, 13.69718], finish: [47.39272, 13.69433], left: [["Hoher Dachstein", 47.47528, 13.60583, 2995], ["Hochgolling", 47.26667, 13.76167, 2862]], right: [] },
  DH: { start: [46.57909, 7.93432], finish: [46.59370, 7.92495], left: [["Schilthorn", 46.55722, 7.83528, 2970]], right: [["Eiger", 46.57750, 8.00528, 3967]] },
};
type Place = readonly [latitude: number, longitude: number];
type Summit = readonly [name: string, latitude: number, longitude: number, height: number];
const RAD = Math.PI / 180, EARTH = 6371009;
/** How far east and north (m) a place is from another one, within 25 km. */
const from = (o: Place, [la, lo]: Place) => [(lo - o[1]) * RAD * EARTH * Math.cos(.5 * (la + o[0]) * RAD), (la - o[0]) * RAD * EARTH] as const;

describe.each(["SL", "GS", "SG", "DH"] as const)("the mountains round the course in %s", id => {
  it("have their summits on their real side", async () => {
    await loadCourse(id);
    const terrain = activeVenetoTerrain()!, land = activeCortinaSurroundings()!, { start, finish, left, right } = PLACES[id];
    const [fe, fn] = from(start, finish), long = Math.hypot(fe, fn);
    for (const [name, la, lo, height] of [...left, ...right]) {
      const [e, n] = from(start, [la, lo]), ahead = (e * fe + n * fn) / long, aside = (n * fe - e * fn) / long;
      // Whoever looks down the course (+z) has +x on his left: right on the
      // screen is -x.
      expect(Math.sign(aside), name).toBe(left.some(s => s[0] === name) ? 1 : -1);
      let top = 0;
      for (let dx = -700; dx <= 700; dx += 50) for (let dz = -700; dz <= 700; dz += 50) top = Math.max(top, land.elevation(...terrain.unproject(aside + dx, ahead + dz)));
      // Its highest point falls between the nodes, 50 m apart.
      expect(top, name).toBeGreaterThan(height - 130); expect(top, name).toBeLessThan(height + 10);
    }
  }, 60_000);

  it("are gone round clockwise by who turns to his right", async () => {
    await loadCourse(id);
    const terrain = activeVenetoTerrain()!, bearing = (heading: number) => { const [e, n] = terrain.compass(Math.sin(heading), Math.cos(heading)); return Math.atan2(e, n); };
    const turn = bearing(-.1) - bearing(0);
    expect(Math.atan2(Math.sin(turn), Math.cos(turn))).toBeCloseTo(.1, 9);
  });
});
