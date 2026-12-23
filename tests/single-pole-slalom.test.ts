// Single Pole Slalom (ICR 804, edition of 17 November 2026,
// https://assets.fis-ski.com/f/252177/x/aaa441df78/icr-17-11-2026.pdf),
// asked for in the owner's review of PR 97 ("un slalom c'est un piquet").
// 804.2: "A Single Pole Slalom has no outside pole except the first gate and
// the last gate, a delayed gate and combinations (hairpin, vertical)."
// 804.3: where there is no outside pole, the racer must pass the turning pole
// on the same side with both feet and ski tips, following the race line.
// The expected poles are derived here from the gate list and the rule, not
// from the course setter, and checked on what the game draws (gatePoles),
// simulates (PoleSimulation), judges (gateCrossing) and paints (courseDye).
// GS keeps full gates: Single Gate GS is permitted only in FIS-level races
// (ICR 904.1), not in the World Cup.
import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { COURSES, configureMeasuredCourse, courseEdgeDistance, terrainHeight } from "../src/game/course";
import { gatePoles, turnSide } from "../src/game/gate-geometry";
import { gateCrossing, gateWorld } from "../src/game/gate-frame";
import { PoleSimulation } from "../src/game/poles";
import { courseDye } from "../src/render/fis-blue-dye";
import type { Discipline, Gate } from "../src/game/types";

globalThis.fetch = (async (url: URL) => {
  const bytes = readFileSync("public/terrain/" + String(url).split("/").pop());
  return { ok: true, json: async () => JSON.parse(bytes.toString()),
    arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) };
}) as unknown as typeof fetch;

async function load(d: Discipline) {
  await configureMeasuredCourse(new URL("http://localhost/terrain/"), d);
  return COURSES[d];
}
/** ICR 804.2: the gates that keep their outside pole. */
const keepsOutside = (gates: Gate[], i: number) =>
  i === 0 || i === gates.length - 1 || gates[i].vertical === true ||
  gates[i].combination?.kind === "delay" || gates[i].combination?.kind === "hairpin" || gates[i].combination?.kind === "vertical";

describe("Single Pole Slalom (ICR 804)", { timeout: 120000 }, () => {
  it("stands an outside pole only at the first and last gates, delayed gates and combinations (804.2)", async () => {
    const c = await load("SL");
    let single = 0, delays = 0, combos = 0;
    for (const [i, g] of c.gates.entries()) {
      const inner = gatePoles(g).filter(p => p.panel === "inner");
      expect(gatePoles(g), `gate ${i + 1}: no speed panel in slalom`).toHaveLength(inner.length);
      if (keepsOutside(c.gates, i)) {
        expect(inner.map(p => p.role).sort(), `gate ${i + 1}`).toEqual(["outside", "turning"]);
        if (g.combination?.kind === "delay") delays++;
        else if (g.combination) combos++;
      } else {
        single++;
        expect(inner, `gate ${i + 1}`).toHaveLength(1);
        expect(inner[0].role).toBe("turning");
        expect(inner[0].side).toBe(turnSide(g));
      }
    }
    // Mostly single poles. No hairpin nor vertical combination any more (nine
    // gates at least before): the owner asked for a slalom that can be skied
    // without braking (docs/VIRAGES_SANS_FREIN.md).
    expect(delays).toBeGreaterThanOrEqual(1);
    expect(combos).toBe(0);
    expect(single).toBeGreaterThan(c.gates.length / 2);
  });

  it("simulates and paints only the standing poles", async () => {
    const c = await load("SL");
    const sim = new PoleSimulation(c);
    const strokes = courseDye(c, (x, z) => terrainHeight(x, z, c), (x, z) => courseEdgeDistance(x, z, c));
    for (const [i, g] of c.gates.entries()) {
      const standing = keepsOutside(c.gates, i) ? 2 : 1;
      expect(sim.poles.filter(p => p.gate === g.id), `gate ${i + 1} simulated poles`).toHaveLength(standing);
      expect(strokes.filter(s => s.kind === "pole" && s.gate === g.id), `gate ${i + 1} pole holes`).toHaveLength(standing);
      if (standing === 1) {
        // Nothing where the outside pole would stand.
        const ghost = gateWorld(g, -turnSide(g) * g.width / 2, 0);
        for (const p of sim.poles) expect(Math.hypot(p.x - ghost.x, p.z - ghost.z), `gate ${i + 1}`).toBeGreaterThan(.5);
      }
    }
  });

  it("judges a single pole by its side only (804.3)", async () => {
    const c = await load("SL");
    for (const [i, g] of c.gates.entries()) {
      const ts = turnSide(g), half = g.width / 2;
      const cross = (lx: number) => gateCrossing(g, gateWorld(g, lx, -.5), gateWorld(g, lx, .5))?.valid;
      // Inside the turning pole: a miss, with or without an outside pole.
      expect(cross(ts * (half + .3)), `gate ${i + 1} inside the turning pole`).toBe(false);
      expect(cross(0), `gate ${i + 1} centre`).toBe(true);
      // Beyond where the outside pole would stand: valid only without it.
      expect(cross(-ts * (half + 3)), `gate ${i + 1} wide outside`).toBe(!keepsOutside(c.gates, i));
    }
  });

  it.each(["GS", "SG", "DH"] as const)("%s keeps full gates (ICR 904.1: no single gates in the World Cup)", async d => {
    const c = await load(d);
    for (const g of c.gates) {
      expect(g.singlePole).toBeFalsy();
      expect(gatePoles(g).filter(p => p.panel === "inner")).toHaveLength(2);
    }
  });
});
