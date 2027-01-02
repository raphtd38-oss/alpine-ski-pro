// On fresh snow the edges hold less (docs/VRAIS_VIRAGES.md, « La neige fraîche »)
// and the racer knows it: he plans his speed and sets his edges for the snow of
// the day. Before, he skied as on race snow: the reference racer of the super-G
// fell at the eighth gate, and so did every simulated player.
import { beforeAll, describe, expect, it } from "vitest";
import { loadCourse } from "./drawn-run";
import { play, SimulatedRun, type Player } from "./simulated-player";

describe.each(["SL", "GS", "SG", "DH"] as const)("%s on fresh snow", d => {
  let gates = 0;
  beforeAll(async () => { gates = (await loadCourse(d)).gates.length; }, 60000);
  it("lets the racer and the players pass every gate without braking", () => {
    const run = (player: Player) => { const r = play(d, { ...player, weather: "snow", noBrake: true }); return r.finished ? gates - r.passed : Infinity; };
    const racer = new SimulatedRun(d, { device: "racer", reaction: 0, error: 0, seed: 1, weather: "snow" }); while (racer.running) racer.step();
    const dry = new SimulatedRun(d, { device: "racer", reaction: 0, error: 0, seed: 1 }); while (dry.running) dry.step();
    const missed = (["keys", "mouse"] as const).flatMap(device => [1, 2, 3, 4].map(seed => run({ device, reaction: .2, error: .05, seed })));
    console.log(`${d} fresh snow: racer ${racer.race.time.toFixed(2)} s against ${dry.race.time.toFixed(2)}, gates missed ${missed.join(" ")}`);
    expect(racer.race.result?.valid).toBe(true);
    // Slower snow, longer turns: he loses a few seconds, not the race.
    expect(racer.race.time / dry.race.time).toBeGreaterThan(1.02); expect(racer.race.time / dry.race.time).toBeLessThan(1.12);
    expect(missed.filter(n => n === 0).length, missed.join(" ")).toBeGreaterThanOrEqual(7);
  }, 240000);
});
