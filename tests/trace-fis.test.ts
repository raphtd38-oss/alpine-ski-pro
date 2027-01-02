// Audit of the four measured courses against the FIS International
// Competition Rules (ICR, edition of 17 November 2026,
// https://assets.fis-ski.com/f/252177/x/aaa441df78/icr-17-11-2026.pdf),
// independent of the course setter: the limits below are typed from the
// ICR, not read from measured-gate-sets.ts, and every check runs on the
// coordinates the game draws and judges (gate-geometry.ts poles, the
// physics terrain, the judge in gate-frame.ts, the pole simulation, the
// racing line of race-spline.ts). Per-gate values: docs/traces/.
import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { COURSES, configureMeasuredCourse, courseCenterX, courseEdgeDistance, courseNetX } from "../src/game/course";
import { auditCourse, type GateAudit } from "../src/game/course-audit";
import { gatePoles } from "../src/game/gate-geometry";
import { gateCrossing, gateWorld } from "../src/game/gate-frame";
import { PoleSimulation } from "../src/game/poles";
import { measuredRacingLine } from "../src/game/race-spline";
import { indexAtZ, nearestSample } from "../src/game/racing-line";
import type { Course, Discipline } from "../src/game/types";

globalThis.fetch = (async (url: URL) => {
  const bytes = readFileSync("public/terrain/" + String(url).split("/").pop());
  return { ok: true, json: async () => JSON.parse(bytes.toString()),
    arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) };
}) as unknown as typeof fetch;

async function load(d: Discipline): Promise<{ c: Course; a: GateAudit[] }> {
  await configureMeasuredCourse(new URL("http://localhost/terrain/"), d);
  return { c: COURSES[d], a: auditCourse(COURSES[d]) };
}
const between = (v: number, lo: number, hi: number, tol = 1e-6) => v >= lo - tol && v <= hi + tol;
/** Two gates of the same hairpin or vertical combination. */
const sameCombination = (a: GateAudit, b: GateAudit) =>
  (a.combinationKind === "hairpin" || a.combinationKind === "vertical") &&
  a.combinationKind === b.combinationKind && a.combinationIndex === b.combinationIndex;

/** Winning run times of the reference races (s), for a credible mean speed
 * over the game's racing line. SG: official length 2105 m, 1:23.41 (FIS
 * codex 5183), used directly. SL Schladming 28 Jan 2026: 1:53.80 over two
 * runs. GS Adelboden 10 Jan 2026: 2:31.23 over two runs. DH Wengen: the
 * game section starts at 1814 m, its time is an estimate (80 s). */
const REFERENCE = { SL: { run: 113.8 / 2 }, GS: { run: 151.23 / 2 }, SG: { meanSpeed: 2105 / 83.41 }, DH: { run: 80 } } as const;

describe.each(["SL", "GS", "SG", "DH"] as const)("%s course audit", { timeout: 120000 }, d => {
  it("gate widths (ICR 801.2.3, 901.2.3, 1001.3.3, 701.3.3)", async () => {
    const { a } = await load(d);
    for (const g of a) {
      const [lo, hi] = d === "SL" ? [4, 6] : d === "GS" ? [4, 8] : d === "SG" ? (g.type === "vertical" ? [8, 12] : [6, 8]) : [8, Infinity];
      expect(between(g.width, lo, hi), `gate ${g.n}: ${g.width.toFixed(2)} m`).toBe(true);
    }
  });
  it("distances between turning poles, with the FIS exceptions", async () => {
    const { a } = await load(d);
    for (const g of a.slice(1)) {
      const prev = a[g.n - 2], tp = g.turningPoleDistance!;
      if (d === "SL" && sameCombination(prev, g)) {
        // ICR 801.2.3: 0.75-1 m between the gates of a hairpin or vertical combination.
        expect(between(g.nearestPoleDistance!, .75, 1, .03), `gates ${prev.n}-${g.n}: ${g.nearestPoleDistance!.toFixed(2)} m`).toBe(true);
        continue;
      }
      const delay = g.combinationKind === "delay";
      const [lo, hi] = d === "SL" ? (delay ? [13, 18] : [6, 13]) : d === "GS" ? [10, Infinity]
        : d === "SG" ? [delay ? 15 : 25, Infinity] : [0, Infinity];
      expect(between(tp, lo, hi, .05), `gates ${prev.n}-${g.n}: ${tp.toFixed(1)} m`).toBe(true);
    }
  });
  it("direction changes (ICR 801.2.4, 901.2.4, 1001.3.4) counted from the geometry", async () => {
    const { c, a } = await load(d);
    // Which way the racing line turns where it passes each turning pole
    // (left or right, the pole on the inside): a direction change is a turn
    // the other way from the previous gate's.
    const line = measuredRacingLine(c.gates, c.length);
    const side = a.map(g => {
      const tp = g.poles.find(p => p.role === "turning" && p.panel === "inner")!;
      const k = nearestSample(line, tp.x, tp.z, indexAtZ(line, tp.z - 30), indexAtZ(line, tp.z + 30)), q = line.samples[k];
      // The pole's side of the line, where the line passes it at a distance;
      // at a vertical gate the line crosses the pole line, so the side of
      // its curvature there.
      const lateral = (tp.x - q.x) * Math.cos(q.heading) - (tp.z - q.z) * Math.sin(q.heading);
      return Math.abs(lateral) > .3 ? Math.sign(lateral) : Math.sign(q.curvature);
    });
    let changes = 0;
    for (let i = 1; i < side.length; i++) if (side[i] !== side[i - 1]) changes++;
    const drop = a[0].poles[0].y - a.at(-1)!.poles[0].y;
    if (d === "SL") expect(between(changes, Math.round(.30 * drop) - 3, Math.round(.35 * drop) + 3), `${changes} for ${drop.toFixed(0)} m`).toBe(true);
    if (d === "GS") expect(between(changes, Math.round(.11 * drop), Math.round(.15 * drop)), `${changes} for ${drop.toFixed(0)} m`).toBe(true);
    // Olympic Winter Games: 6 % of the vertical drop at least.
    if (d === "SG") expect(changes, `${changes} for ${drop.toFixed(0)} m`).toBeGreaterThanOrEqual(Math.round(.06 * drop));
    expect(changes).toBeGreaterThan(a.length / 2);
  });
  it("every pole stands on the piste, inside the safety nets", async () => {
    const { a } = await load(d);
    for (const g of a) expect(g.netClearance, `gate ${g.n}`).toBeGreaterThan(2);
  });
  it("the racing line stays on the piste, 2 m inside the safety nets", async () => {
    // Between two distant gates the line must not cut a bend of the piste
    // through the nets: the physics pushes a racer back 0.7 m inside them.
    const { c } = await load(d), line = measuredRacingLine(c.gates, c.length);
    const first = line.samples[nearestSample(line, c.gates[0].x, c.gates[0].z)].s;
    for (const p of line.samples) if (p.s >= first)
      expect(courseEdgeDistance(p.x, p.z, c), `line at (${p.x.toFixed(1)}, ${p.z.toFixed(1)})`).toBeLessThan(-2);
  });
  it("the drawn nets are where the physics and the setter put them", async () => {
    // world.ts draws the nets at courseNetX on each row of z; the physics
    // and the setter use the distance to the axis (courseEdgeDistance). The
    // drawn net is the boundary: inside 5 cm before it, outside 5 cm after.
    // (Inside a bend the nearest axis station switches and the measured
    // half-width can step there: the boundary then has a corner.)
    const { c } = await load(d);
    for (let z = 0; z <= c.length; z += 3) for (const side of [-1, 1]) {
      const r = courseNetX(z, side, c), x = (k: number) => courseCenterX(z, c) + side * (r + k);
      expect(courseEdgeDistance(x(-.05), z, c), `z ${z} side ${side}`).toBeLessThan(0);
      expect(courseEdgeDistance(x(.05), z, c), `z ${z} side ${side}`).toBeGreaterThan(0);
    }
  });
  it("the judge opening, the pole collisions and the drawn poles are the same points", async () => {
    const { c } = await load(d);
    const sim = new PoleSimulation(c);
    for (const g of c.gates) {
      const inner = gatePoles(g).filter(p => p.panel === "inner");
      for (const p of inner) {
        const hit = sim.poles.find(q => q.gate === g.id && Math.hypot(q.x - p.x, q.z - p.z) < 1e-6);
        expect(hit, `gate ${g.id} pole ${p.side}`).toBeDefined();
      }
      // Crossing between the inner poles counts; 0.3 m outside either does not.
      const cross = (lx: number) => gateCrossing(g, gateWorld(g, lx, -.5), gateWorld(g, lx, .5));
      expect(cross(0)?.valid).toBe(true);
      for (const p of inner) expect(cross(p.localX + Math.sign(p.localX) * .3)?.valid, `gate ${g.id}`).toBe(false);
    }
  });
  it("is not set straight at the finish or at an even rhythm", async () => {
    const { a } = await load(d);
    // ICR 1003.1.2 / 903.1.3: varied turns, not only down the fall line.
    const headings = a.map(g => g.headingDeg), mean = headings.reduce((s, v) => s + v, 0) / headings.length;
    const spread = Math.sqrt(headings.reduce((s, v) => s + (v - mean) ** 2, 0) / headings.length);
    expect(spread).toBeGreaterThan(8);
    const gaps = a.slice(1).filter((g, i) => !sameCombination(a[i], g)).map(g => g.turningPoleDistance!);
    const m = gaps.reduce((s, v) => s + v, 0) / gaps.length;
    const cv = Math.sqrt(gaps.reduce((s, v) => s + (v - m) ** 2, 0) / gaps.length) / m;
    // World Cup giant slaloms are set at 26.24 +/- 2.25 m from gate to gate, a
    // spread of .086 that also holds the differences between seven courses;
    // super-Gs at 49.48 +/- 5.69 m, .115 (Gilgien et al. 2015). The tenth asked
    // of every course before was more than a real giant slalom has.
    expect(cv, "spacing coefficient of variation").toBeGreaterThan(d === "GS" ? .075 : .1);
  });
  it("every gate can be carved at a credible speed (kinematics of the racing line)", async () => {
    const { c, a } = await load(d);
    const line = measuredRacingLine(c.gates, c.length);
    const ref = REFERENCE[d];
    const mean = "meanSpeed" in ref ? ref.meanSpeed : line.length / ref.run;
    // The tightest turns are taken below the mean speed; at 85 % of it the
    // lateral acceleration stays within what World Cup racers hold, about
    // 3 g (Komissarov 2019, after LeMaster).
    for (const g of a) {
      const lateral = (.85 * mean) ** 2 / g.lineRadius / 9.81;
      expect(lateral, `gate ${g.n}: R ${g.lineRadius.toFixed(1)} m at ${(.85 * mean * 3.6).toFixed(0)} km/h`).toBeLessThan(3);
    }
    // Slalom: no arc tighter than the minimum radii measured on World Cup
    // slalom racers, 3.96 +/- 0.23 m (Reid et al. 2020), less two SD.
    if (d === "SL") for (const g of a) expect(g.lineRadius, `gate ${g.n}`).toBeGreaterThan(3.5);
    // The line passes every turning pole outside the pole, not through it.
    // In giant slalom one metre: the inner boot passes .7 m from the pole and the
    // leaning body brushes the panel, as racers do (docs/VRAIS_VIRAGES.md).
    // In slalom the inner boot passes beside the pole. This asked for 0.4 m
    // when the racer, who goes a little wide of his line, touched one pole in
    // four. He strikes them now: how far from them he really passes is checked
    // in tests/piquets.test.ts (docs/PIQUETS.md).
    for (const g of a) expect(g.lineToTurningPole, `gate ${g.n}`).toBeGreaterThan(d === "SL" ? .3 : d === "GS" ? .9 : 1.2);
  });
});

describe("slalom combinations (ICR 803.2)", () => {
  // This test asked for the three hairpins and one to three vertical
  // combinations of ICR 803.2. The owner then asked for a slalom that can be
  // skied without ever braking, gates taken away if need be: on about fifty
  // slaloms set with those combinations, players who never brake missed them
  // on nearly every run. The course departs from the FIS rule on this point
  // only (docs/VIRAGES_SANS_FREIN.md).
  it("has one to three delayed gates, and neither hairpin nor vertical combination", async () => {
    const { a } = await load("SL");
    const kinds = a.flatMap(g => g.combinationKind ? [g.combinationKind] : []);
    expect(between(kinds.length, 1, 3)).toBe(true);
    expect(kinds.every(k => k === "delay")).toBe(true);
    expect(a.every(g => g.type !== "vertical")).toBe(true);
  });
});
