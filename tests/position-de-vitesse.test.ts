import { describe, expect, it } from "vitest";
import { RAD } from "../src/game/athlete/anatomy";
import { EQUIPMENT, gradient } from "../src/game/course";
import { FIXED_DT } from "../src/game/physics";
import { massVelocity } from "../src/game/types";
import { Body, stageOf } from "../src/render/racer/body";
import { add, sub, turned, unit } from "../src/render/racer/space";
import { frameOf, loadCourse } from "./drawn-run";
import { MEASURED_TUCK, TUCKED_UNDER } from "./measured-racers";
import { SimulatedRun } from "./simulated-player";

/* The tuck of the drawn racer, held against races that were measured
 * (docs/POSITION_DE_VITESSE.md): how long he is in it, how low, and how still.
 * The racer of the game skis the whole course. His hips, with those of the other
 * races: dos-rond.test.ts. */

/** Pictures between two measures, and the time between them (s). */
const EVERY = 4, STEP = EVERY * FIXED_DT;
/** Middle, and ends of the middle nine tenths. */
const spread = (values: number[]) => { const v = [...values].sort((a, b) => a - b); return [.05, .5, .95].map(q => v[Math.floor(q * (v.length - 1))]); };
interface Seen { t: number; radius: number; top: number; tuck: number; back: number; down: number }
async function skied(id: "SG" | "DH"): Promise<Seen[]> {
  const course = await loadCourse(id), run = new SimulatedRun(id, { device: "racer", reaction: 0, error: 0, seed: 1 }), body = new Body(EQUIPMENT[id]), seen: (Seen & { way: number; speed: number })[] = [];
  for (let n = 0; run.running; n++) {
    run.step(); if (n % EVERY) continue;
    const s = run.state, f = frameOf(s, run.race.time), stage = stageOf(f, course), g = body.pose(f, course, STEP, stage), [vx, vz] = massVelocity(s), way = Math.atan2(vx, vz);
    const [gx, gz] = gradient(s.x, s.z, course), along = Math.atan(-(gx * Math.sin(way) + gz * Math.cos(way))), crown = add(g.head.at, turned(g.head.turn, [0, .09, 0]));
    const [x, , z] = stage.toWorld(crown), over = stage.ground(crown[0], crown[2]), steep = Math.hypot(1, ...gradient(x, z, course));
    const line = unit(sub(g.neck.at, g.hips));
    seen.push({ t: run.race.time, way, speed: Math.hypot(vx, vz), radius: Infinity, top: (crown[1] - over) / steep + .131, tuck: body.tuck,
      // Lean of the back over the snow, and how far under it the face points.
      back: Math.atan2(line[2], line[1]) / RAD - along / RAD, down: -Math.asin(turned(g.head.turn, [0, 0, 1])[1]) / RAD - along / RAD });
  }
  const W = 6;
  return seen.slice(W, -W).map((x, i) => { const a = seen[i], b = seen[i + 2 * W], by = Math.atan2(Math.sin(b.way - a.way), Math.cos(b.way - a.way)) / (b.t - a.t); return { ...x, radius: x.speed / Math.max(1e-4, Math.abs(by)) }; }).filter(x => x.t > 3);
}

describe.each(["SG", "DH"] as const)("the tuck in %s", id => {
  it("is as frequent, as low and as still as on real courses", async () => {
    const seen = await skied(id), share = (f: (x: Seen) => boolean) => seen.filter(f).length / seen.length, real = MEASURED_TUCK[id];
    const tucked = share(x => x.radius > 125 && x.top < TUCKED_UNDER), full = seen.filter(x => x.tuck > .9);
    const back = spread(full.map(x => x.back)), down = spread(full.map(x => x.down));
    if (process.env.SAY) console.log(`TUCK ${id} tucked ${tucked.toFixed(3)} (${real.tucked}) turning ${share(x => x.radius <= 125).toFixed(3)} (${real.turning}) full ${(full.length / seen.length).toFixed(3)} back ${back.map(x => x.toFixed(0))} down ${down.map(x => x.toFixed(0))} top ${spread(full.map(x => x.top)).map(x => x.toFixed(2))}`);
    expect(tucked, "share of the time tucked").toBeGreaterThan(.75 * real.tucked); expect(tucked).toBeLessThan(1.25 * real.tucked);
    expect(spread(full.map(x => x.top))[1], "helmet over the snow").toBeLessThan(TUCKED_UNDER);
    // Low, with a back along the snow that keeps still: the legs take the bumps.
    expect(back[1], "back over the snow").toBeGreaterThan(65); expect(back[1]).toBeLessThan(80);
    expect(back[2] - back[0], "nodding").toBeLessThan(11);
    // His neck and his eyes still reach the piste ahead.
    expect(down[2], "face under the snow line").toBeLessThan(32);
  }, 120_000);
});
