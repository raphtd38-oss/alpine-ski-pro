import { describe, expect, it } from "vitest";
import { RAD } from "../src/game/athlete/anatomy";
import { TOTAL_MASS } from "../src/game/athlete/dynamics";
import { EQUIPMENT } from "../src/game/course";
import { turnSide } from "../src/game/gate-geometry";
import { PoleSimulation, type PoleState } from "../src/game/poles";
import { replayAt } from "../src/game/race";
import type { Course, Discipline, Frame } from "../src/game/types";
import { PolePair, pairsOf, type Strikers } from "../src/render/gates/pair";
import { PANEL_BOTTOM, PANEL_TOP } from "../src/render/gates/panel";
import { HingedPole, POLE_LENGTH, POLE_RADIUS } from "../src/render/gates/pole";
import { Body, stageOf } from "../src/render/racer/body";
import { Striking } from "../src/render/racer/striking";
import { drawnRun, loadCourse } from "./drawn-run";

// The gates give way (docs/PIQUETS.md): a pole bends at the snow, lies down
// under the racer and stands up again behind him; a panel goes round him, and
// comes off when he goes through the middle of it.

const FLAT = () => 0;
/** One limb, from `a` to `b` and `radius` thick, that goes by at `speed` down
 * the course, drawn `rate` times a second. `see`: the poles after each picture. */
function strike(pair: PolePair, name: string, a: [number, number], b: [number, number], radius: number, speed: number, rate: number, seconds: number, see: (t: number, z: number) => void) {
  const at = (z: number) => new Float64Array([a[0], a[1], z, b[0], b[1], z]);
  let z = -1.2;
  for (let k = 0; k < seconds * rate; k++) {
    const from = at(z), dt = 1 / rate; z += speed * dt;
    const body: Strikers = { names: [name], radii: new Float64Array([radius, radius]), from, to: at(z), time: dt };
    pair.advance(dt, body); see((k + 1) * dt, z);
  }
}
const panel = () => new PolePair(0, 0, 0, 0, FLAT, [1.03, 0, -.08]);
const deg = (p: HingedPole) => p.tilt / RAD;

describe("a pole on its joint", () => {
  it("recovers from a deflection of 120 degrees, with little of a swing", () => {
    // FIS Specifications for Flex Poles, 2020, 4.6.1. Over a hole: the snow
    // would stop it before.
    const pole = new HingedPole([0, 0, 0], () => -9);
    pole.shift(0, 0, 1, 1, .001);
    for (let k = 0; k < 400 && deg(pole) < 120; k++) { const [x, y, z] = pole.along(POLE_LENGTH); pole.shift(x, -z, y, 1, .02); }
    expect(deg(pole)).toBeGreaterThan(118);
    let up = 0, over = 0;
    for (let k = 1; k <= 480 * 4; k++) {
      pole.step(1 / 480);
      if (!up && pole.way[2] <= 0) up = k / 480;
      if (up) over = Math.max(over, deg(pole));
    }
    expect(up).toBeGreaterThan(.3);
    expect(up).toBeLessThan(1.2);
    expect(over).toBeLessThan(25);
    expect(deg(pole)).toBeLessThan(.5);
    expect(pole.still).toBe(true);
  });

  it("lies down under a hand and stands up behind it, the same at 30, 60 and 120 pictures a second", () => {
    const pass = (rate: number) => {
      const pair = new PolePair(0, 0, 0, 0, FLAT), out = { top: 0, flat: 0, up: 0, deep: 0, end: 0, hits: 0 };
      strike(pair, "handL", [-.2, 1.1], [.2, 1.1], .045, 10, rate, 3, (t, z) => {
        const p = pair.inner, tilt = deg(p);
        out.top = Math.max(out.top, tilt); out.end = tilt; out.hits += pair.hits.length;
        if (!out.flat && tilt > 80) out.flat = t;
        if (tilt > 10) out.up = t;
        for (let a = .2; a <= POLE_LENGTH; a += .02) { const q = p.at(a); out.deep = Math.max(out.deep, .045 + POLE_RADIUS - Math.hypot(Math.max(0, Math.abs(q[0]) - .2), q[1] - 1.1, q[2] - z)); }
      });
      return out;
    };
    const runs = [30, 60, 120].map(pass);
    for (const r of runs) {
      expect(r.hits).toBe(1);
      expect(r.top).toBeGreaterThan(80);
      // Touched after 0.12 s: down a tenth of a second later.
      expect(r.flat).toBeGreaterThan(.12);
      expect(r.flat).toBeLessThan(.36);
      expect(r.up).toBeLessThan(1.6);
      expect(r.end).toBeLessThan(1);
      expect(r.deep).toBeLessThan(.01);
    }
    for (const r of runs) { expect(Math.abs(r.top - runs[2].top)).toBeLessThan(6); expect(Math.abs(r.up - runs[2].up)).toBeLessThan(.12); }
  });

  it("stays upright when nobody touches it", () => {
    const pair = new PolePair(0, 0, 0, 0, FLAT);
    strike(pair, "handL", [.7, 1.1], [1.1, 1.1], .045, 20, 60, 1, () => expect(deg(pair.inner)).toBeLessThan(.1));
    expect(pair.hits).toHaveLength(0);
  });
});

describe("a panel between its two poles", () => {
  it("bends with the pole that is struck, which takes the other one along a little later; both stand up again", () => {
    const pair = panel(), first = { inner: 0, outer: 0 }, top = { inner: 0, outer: 0 };
    let far = 0;
    strike(pair, "handL", [-.5, 1.2], [.06, 1.2], .045, 18, 120, 4, t => {
      for (const who of ["inner", "outer"] as const) { const tilt = deg(pair[who]!); top[who] = Math.max(top[who], tilt); if (!first[who] && tilt > 8) first[who] = t; }
      for (const a of [PANEL_BOTTOM, PANEL_TOP]) { const p = pair.inner.at(a), q = pair.outer!.at(a); far = Math.max(far, Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2])); }
    });
    expect(top.inner).toBeGreaterThan(45);
    expect(top.outer).toBeGreaterThan(20);
    expect(first.outer).toBeGreaterThan(first.inner);
    expect(deg(pair.inner)).toBeLessThan(1);
    expect(deg(pair.outer!)).toBeLessThan(1);
    // A cloth does not stretch.
    expect(far).toBeLessThan(1.033 * 1.06);
    expect(pair.panel!.open).toBe(false);
  });

  it("comes off when the body goes through the middle, not when an arm strikes the turning pole", () => {
    // FIS Specifications for Release Panels, 2019: a blow in the middle has to
    // open it, another on the turning pole must not.
    const through = panel(), beside = panel();
    strike(through, "trunk", [.5, .9], [.5, 1.5], .16, 20, 60, 1.5, () => {});
    expect(through.panel!.open).toBe(true);
    strike(beside, "upperArmL", [-.4, 1.4], [.05, 1.3], .06, 20, 60, 1.5, () => {});
    expect(beside.panel!.open).toBe(false);
    // Put back for the next run.
    through.reset();
    expect(through.panel!.open).toBe(false);
    expect(deg(through.inner)).toBe(0);
  });
});

/** The racer who is drawn on a whole course, and what he does to the gates. */
async function gates(id: Discipline, how: { stride?: number; replay?: number } = {}) {
  const course = await loadCourse(id), body = new Body(EQUIPMENT[id]), racer = new Striking();
  const all = course.gates.flatMap(gate => pairsOf(course, gate).map(p => ({ ...p, gate, turning: p.side === turnSide(gate) && !gate.vertical, hits: [] as string[], top: 0, deep: 0, left: 0, late: 0, past: Infinity, way: [0, 0] })));
  let last = { x: 0, z: 0 };
  const picture = (f: Frame, c: Course, dt: number) => {
    const stage = stageOf(f, c); racer.record(body.pose(f, c, dt, stage), stage, id === "SL", dt);
    for (const p of all) {
      if (Math.abs(p.gate.z - f.z) > 90) continue;
      if (racer.elsewhere) p.pair.reset();
      p.pair.advance(dt, racer);
      const g = p.gate, cos = Math.cos(g.heading ?? 0), sin = Math.sin(g.heading ?? 0), x0 = g.x + cos * p.x, z0 = g.z - sin * p.x, dx = (f.x - last.x) / dt, dz = (f.z - last.z) / dt;
      if (p.pair.hits.length && !p.hits.length) p.way = [dx * cos - dz * sin, dx * sin + dz * cos];
      p.hits.push(...p.pair.hits.map(h => h.part)); p.top = Math.max(p.top, deg(p.pair.inner));
      p.past = Math.min(p.past, Math.hypot(x0 - f.x, z0 - f.z));
      if (Math.hypot(x0 - f.x, z0 - f.z) > 4) { if (p.hits.length) { p.left += dt; if (p.left > 2) p.late = Math.max(p.late, ...p.pair.poles.map(deg)); } continue; }
      racer.names.forEach((_, k) => {
        const end = (o: number) => { const x = racer.to[o] - x0, z = racer.to[o + 2] - z0; return [x * cos - z * sin, racer.to[o + 1] - p.y, x * sin + z * cos]; };
        const a = end(k * 6), b = end(k * 6 + 3), ab = b.map((v, n) => v - a[n]), long = ab[0] ** 2 + ab[1] ** 2 + ab[2] ** 2;
        for (const pole of p.pair.poles) for (let h = .2; h <= POLE_LENGTH; h += .05) {
          const q = pole.at(h), u = long > 1e-9 ? Math.max(0, Math.min(1, ((q[0] - a[0]) * ab[0] + (q[1] - a[1]) * ab[1] + (q[2] - a[2]) * ab[2]) / long)) : 0;
          p.deep = Math.max(p.deep, POLE_RADIUS + racer.radii[k * 2] + (racer.radii[k * 2 + 1] - racer.radii[k * 2]) * u - Math.hypot(...ab.map((v, n) => q[n] - a[n] - u * v)));
        }
      });
    }
    last = { x: f.x, z: f.z };
  };
  let counted: PoleState[] = [], felt = 0;
  if (how.replay) {
    const frames: Frame[] = [];
    drawnRun(id, f => frames.push(f), { stride: 4 });
    for (let t = frames[0].t; t < frames.at(-1)!.t; t += how.replay) picture(replayAt(frames, t)!, course, how.replay);
  } else {
    const poles = new PoleSimulation(course);
    let before: { x: number; z: number } | undefined;
    drawnRun(id, (f, c, dt, s) => {
      const now = { ...s };
      if (before) { poles.update({ ...s, ...before }, now, dt); felt += TOTAL_MASS * (1 - Math.hypot(now.vx, now.vz) / Math.hypot(s.vx, s.vz)); }
      before = { x: s.x, z: s.z }; picture(f, c, dt);
    }, { stride: how.stride ?? 2 });
    counted = poles.poles;
  }
  // The weight that the poles take along at his speed (kg): what he gave them on
  // his way, as drawn, and what the race took from his speed.
  const gave = all.filter(p => p.hits.length).reduce((sum, p) => sum + p.pair.poles.reduce((j, q) => j + q.given[0] * p.way[0] + q.given[2] * p.way[1], 0) / (p.way[0] ** 2 + p.way[1] ** 2), 0);
  return { all, counted, gave, felt, turning: all.filter(p => p.turning), struck: all.filter(p => p.hits.length) };
}
const share = <T,>(of: readonly T[], is: (v: T) => unknown) => of.filter(is).length / of.length;
/** What strikes a pole first: the forearm and the hand on its side, those of the
 * arm that crosses his chest, or his body. */
const first = (p: { hits: string[]; side: number }) => !/guard|hand|foreArm/.test(p.hits[0]) ? "body" : p.hits[0].endsWith("L") === p.side > 0 ? "inside" : "outside";
/** His hands clear them and not his face: the outside one crosses his chest to
 * those that come before it, the other one strikes those that pass farther. */
function cleared(struck: { hits: string[]; side: number }[]) {
  expect(share(struck, p => first(p) !== "body")).toBeGreaterThan(.75);
  expect(share(struck, p => first(p) === "outside")).toBeGreaterThan(.3);
  expect(share(struck, p => /head|trunk/.test(p.hits[0]))).toBeLessThan(.1);
}
const low = (v: number[], q: number) => [...v].sort((a, b) => a - b)[Math.floor(q * (v.length - 1))];

describe("the racer who is drawn, from the start to the finish", () => {
  it("knocks most slalom poles down with his arm before anything else, and none goes through him", async () => {
    const { all, counted, turning, struck, gave, felt } = await gates("SL");
    expect(share(turning, p => p.hits.length)).toBeGreaterThan(.75);
    expect(share(turning, p => p.top > 69)).toBeGreaterThan(.5);
    expect(struck.every(p => p.turning)).toBe(true);
    // His skis pass beside the foot of the pole: 0.4 m from it or more, as a
    // study of racers advises (Goodwin, in docs/PIQUETS.md), and not a metre.
    const past = turning.map(p => p.past);
    expect(Math.min(...past)).toBeGreaterThan(.4);
    expect(low(past, .5)).toBeLessThan(.85);
    cleared(struck);
    expect(low(struck.map(p => p.deep), .9)).toBeLessThan(.03);
    expect(Math.max(...struck.map(p => p.deep))).toBeLessThan(.05);
    // Upright again two seconds later.
    expect(Math.max(...struck.map(p => p.late))).toBeLessThan(4);
    // The race counts the poles that are seen struck.
    expect(share(all, p => !!p.hits.length === !!counted.find(q => q.gate === p.gate.id && q.side === p.side)!.impacts)).toBeGreaterThan(.88);
    // And takes from him the speed that he is seen to give them.
    expect(gave / felt).toBeGreaterThan(.75); expect(gave / felt).toBeLessThan(1.33);
  }, 240000);

  it("strikes the same poles at 30 and 120 pictures a second, and in a slowed replay", async () => {
    const usual = await gates("SL");
    for (const how of [{ stride: 4 }, { stride: 1 }, { replay: 1 / 240 }]) {
      const other = await gates("SL", how);
      expect(share(usual.all, p => !!p.hits.length === !!other.all.find(q => q.gate.id === p.gate.id && q.side === p.side)!.hits.length), JSON.stringify(how)).toBeGreaterThan(.9);
      expect(Math.abs(share(usual.turning, p => p.top > 69) - share(other.turning, p => p.top > 69)), JSON.stringify(how)).toBeLessThan(.12);
      expect(Math.max(...other.struck.map(p => p.deep)), JSON.stringify(how)).toBeLessThan(.07);
    }
  }, 600000);

  it("leans into the panels of the giant slalom without tearing one off", async () => {
    const { all, counted, turning, struck, gave, felt } = await gates("GS");
    expect(share(turning, p => p.hits.length)).toBeGreaterThan(.4);
    cleared(struck);
    expect(all.some(p => p.pair.panel!.open)).toBe(false);
    expect(Math.max(...struck.map(p => p.deep))).toBeLessThan(.06);
    expect(Math.max(...struck.map(p => p.late))).toBeLessThan(4);
    expect(share(all, p => !!p.hits.length === !!counted.find(q => q.gate === p.gate.id && q.side === p.side)!.impacts)).toBeGreaterThan(.88);
    expect(gave / felt).toBeGreaterThan(.75); expect(gave / felt).toBeLessThan(1.33);
  }, 240000);

  it("passes the gates of the speed races with a brush now and then", async () => {
    for (const id of ["SG", "DH"] as const) {
      const { all, turning, struck } = await gates(id);
      expect(share(turning, p => p.hits.length), id).toBeLessThan(.4);
      expect(all.some(p => p.pair.panel!.open), id).toBe(false);
      expect(Math.max(0, ...struck.map(p => p.deep)), id).toBeLessThan(.06);
    }
  }, 300000);
});
