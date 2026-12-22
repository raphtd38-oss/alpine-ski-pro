import { expect, it, vi } from "vitest";
import { EQUIPMENT } from "../src/game/course";
import { initialState, FIXED_DT, stepPhysics } from "../src/game/physics";
import { steerResponse } from "../src/game/steer-response";
import type { Course, Discipline } from "../src/game/types";

// Flat, even snow: only the edge change is measured (docs/CHANGEMENT_DE_CARRE.md).
vi.mock("../src/game/course", async original => ({ ...await original<object>(), terrainHeight: () => 0, gradient: () => [0, 0] }));

/** Full steer one way for `turn` s (braked or not), `pause` s of nothing, then
 * `steer` the other way at a held speed. Time (s) until the path bends the new
 * way with half the steady lateral acceleration of that steer. */
function reversal(d: Discipline, speed: number, braked: boolean, turn: number, pause: number, steer: number) {
  const course = { id: d, length: 1e5, width: 1e4, gates: [] } as unknown as Course, s = initialState();
  s.z = 10; s.vz = speed;
  const wanted = steerResponse(d, speed, steer) * .5, first = 1, stop = first + turn, second = stop + pause;
  for (let i = 0, t = 0; t < second + 2; i++, t = i * FIXED_DT) {
    const one = t >= first && t < stop, two = t >= second, { vx, vz } = s;
    stepPhysics(s, { steer: one ? .97 : two ? -steer : 0, tuck: false, brake: one && braked, jump: false }, EQUIPMENT[d], course, FIXED_DT, 1, .3, 0, d);
    const v = Math.hypot(s.vx, s.vz);
    if (v < speed) { s.vx *= speed / v; s.vz *= speed / v; }
    expect(s.crashCause).toBeFalsy();
    if (two && (s.vx * vz - s.vz * vx) / Math.max(1, v) / FIXED_DT < -wanted) return t - second;
  }
  return Infinity;
}

// Before: worst 1.37 s in slalom and 1.19 s in giant slalom, always after a
// braked turn: the skis stayed flat and skidded into the old turn while the
// player steered fully the other way.
it.each([["SL", [7, 9, 11, 13], .95, .31], ["GS", [12, 15, 18, 21], 1.05, .39], ["SG", [18, 23, 28], .85, .45], ["DH", [18, 24, 30], .8, .47]] as const)(
  "answers the opposite steer without a dead time in %s, even after a braked turn", (d, speeds, worst, mean) => {
    const times: number[] = [];
    for (const v of speeds) for (const braked of [false, true]) for (const turn of [.4, .8]) for (const pause of [0, .15])
      for (const steer of [.3, .5, .97]) times.push(reversal(d, v, braked, turn, pause, steer));
    const average = times.reduce((a, b) => a + b, 0) / times.length;
    console.log(`Edge change ${d}: mean ${average.toFixed(3)} s, worst ${Math.max(...times).toFixed(2)} s`);
    expect(Math.max(...times)).toBeLessThan(worst);
    expect(average).toBeLessThan(mean);
  }, 180000);
