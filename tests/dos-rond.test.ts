import { describe, expect, it } from "vitest";
import { RAD } from "../src/game/athlete/anatomy";
import { EQUIPMENT } from "../src/game/course";
import { FIXED_DT } from "../src/game/physics";
import type { Discipline } from "../src/game/types";
import { Body, stageOf } from "../src/render/racer/body";
import { sub, unturned } from "../src/render/racer/space";
import { frameOf, loadCourse } from "./drawn-run";
import { MEASURED_BACK, MEASURED_HIPS } from "./measured-racers";
import { SimulatedRun } from "./simulated-player";

// The trunk of the racer who is drawn against racers measured on snow
// (docs/DOS.md): how much his back bends under the load, and how much his hips
// open and fold from one turn to the next.

const EVERY = 4, RATE = 1 / (EVERY * FIXED_DT);
const mean = (v: readonly number[]) => v.reduce((a, b) => a + b, 0) / v.length;

/** The filter of the study of the hips: Butterworth of the second order, forth
 * and back, at 1 Hz. */
function filtered(values: readonly number[]) {
  const k = Math.tan(Math.PI / RATE), n = 1 / (1 + Math.SQRT2 * k + k * k), a = k * k * n, b = 2 * (k * k - 1) * n, c = (1 - Math.SQRT2 * k + k * k) * n;
  const pass = (v: readonly number[]) => {
    let x1 = v[0], x2 = v[0], y1 = v[0], y2 = v[0];
    return v.map(x => { const y = a * (x + 2 * x1 + x2) - b * y1 - c * y2; x2 = x1; x1 = x; y2 = y1; y1 = y; return y; });
  };
  return pass(pass(values).reverse()).reverse();
}

interface Seen { t: number; edge: number; forward: number; aside: number; hips: number[] }
/** The run of the reference racer, drawn 30 times a second, and his turns: from
 * a change of edges to the next, shorter and flatter ones left out. */
async function skied(id: Discipline) {
  const course = await loadCourse(id), run = new SimulatedRun(id, { device: "racer", reaction: 0, error: 0, seed: 1 }), body = new Body(EQUIPMENT[id]), seen: Seen[] = [];
  for (let n = 0; run.running; n++) {
    run.step(); if (n % EVERY) continue;
    const s = run.state, f = frameOf(s, run.race.time), g = body.pose(f, course, EVERY * FIXED_DT, stageOf(f, course)), skis = s.mechanics!.skis;
    const up = unturned(g.pelvis.turn, g.chest.turn[1]);
    seen.push({ t: run.race.time, edge: (skis[0].roll.angle - skis[0].neutralRoll + skis[1].roll.angle - skis[1].neutralRoll) / 2,
      forward: Math.atan2(up[2], up[1]) / RAD, aside: Math.asin(up[0]) / RAD,
      hips: g.legs.map(l => { const thigh = unturned(g.pelvis.turn, sub(l.knee, l.hip)); return 180 - Math.atan2(thigh[2], -thigh[1]) / RAD; }) });
  }
  const changes = seen.flatMap((x, i) => i && seen[i - 1].edge * x.edge < 0 ? [i] : []);
  const turns = changes.slice(1).map((to, k) => [changes[k], to] as const).filter(([from, to]) =>
    seen[to].t - seen[from].t >= .5 && Math.max(...seen.slice(from, to).map(x => Math.abs(x.edge))) >= 20 * RAD);
  return { seen, turns };
}

describe.each(["SL", "GS", "SG", "DH"] as const)("the trunk in %s", id => {
  it("bends and opens like those of measured racers", async () => {
    const { seen, turns } = await skied(id);
    expect(turns.length).toBeGreaterThan(15);
    const over = (f: (x: Seen) => number, [from, to]: readonly [number, number]) => seen.slice(from, to).map(f);
    /** Mean of the turn, most, and mean from 51 to 84 % of it. */
    const bend = (f: (x: Seen) => number) => {
      const of = turns.map(t => { const v = over(f, t); return [mean(v), Math.max(...v), mean(v.slice(Math.floor(.51 * v.length), Math.floor(.84 * v.length) + 1))]; });
      return { mean: mean(of.map(v => v[0])), most: mean(of.map(v => v[1])), loaded: mean(of.map(v => v[2])) };
    };
    const forward = bend(x => x.forward), aside = bend(x => Math.abs(x.aside));
    const hips = [0, 1].map(i => filtered(seen.map(x => x.hips[i]))), outside = ([from, to]: readonly [number, number]) => mean(over(x => x.edge, [from, to])) > 0 ? 0 : 1;
    const now = { change: mean(turns.map(([from]) => (hips[0][from] + hips[1][from]) / 2)),
      outside: mean(turns.map(t => Math.max(...hips[outside(t)].slice(...t)))), inside: mean(turns.map(t => Math.min(...hips[1 - outside(t)].slice(...t)))) };
    if (process.env.SAY) console.log(`BACK ${id} forward ${Object.values(forward).map(x => x.toFixed(1))} aside ${Object.values(aside).map(x => x.toFixed(1))} hips ${Object.values(now).map(x => x.toFixed(0))}`);

    if (id === "SL" || id === "GS") {
      const real = MEASURED_BACK[id];
      for (const [k, [angle, sd]] of Object.entries(real.forward)) expect(Math.abs(forward[k as "most"] - angle), `forward, ${k}`).toBeLessThan(.6 * sd);
      for (const [k, [angle, sd]] of Object.entries(real.aside)) expect(Math.abs(aside[k as "most"] - angle), `aside, ${k}`).toBeLessThan(1.6 * sd);
      // It rounds as the snow pushes, and straightens between two turns.
      expect(forward.most).toBeGreaterThan(1.25 * forward.mean);
    }
    // The three measures of the hips together: the outside one alone may be
    // right with a pelvis that leans too much everywhere.
    const real = MEASURED_HIPS[id], off = [now.change - real.change, now.outside - real.outside, now.inside - real.inside];
    expect(Math.abs(mean(off)), `hips ${off.map(x => x.toFixed(0))}`).toBeLessThan(8);
    for (const x of off) expect(Math.abs(x), `hips ${off.map(y => y.toFixed(0))}`).toBeLessThan(19);
  }, 120_000);
});
