import { describe, expect, it } from "vitest";
import { activeCortinaSurroundings } from "../src/game/cortina-surroundings";
import { activeVenetoTerrain } from "../src/game/veneto-terrain";
import { loadCourse } from "./drawn-run";
import { from, PLACES } from "./summits";

/* The mountains of the game are those of a map, and not their picture in a
 * mirror (docs/ENDROIT.md): known summits stand on their real side of each
 * course, seen from its start. */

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
