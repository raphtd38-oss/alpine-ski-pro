// Whatever hits the skier, the solver keeps its feet on the ground: no launch,
// no invalid state (docs/VITESSE_REELLE.md, « Un choc ne casse plus la physique »).
import { describe, expect, it } from "vitest";
import { EQUIPMENT, gradient } from "../src/game/course";
import { courseNet } from "../src/game/course";
import { FIXED_DT, NET_FALL_MS, pushAlongSlope, stepPhysics } from "../src/game/physics";
import { NET_LANE, NET_TANGLE } from "../src/game/soft-net";
import { massSpeed, type Controls, type SkierState } from "../src/game/types";
import { loadCourse } from "./drawn-run";
import { SimulatedRun } from "./simulated-player";

const DISCIPLINES = ["SL", "GS", "SG", "DH"] as const, BODY = 88 * 9.81;
function dice(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** The run of a player who never errs, kept every half second. */
async function states(d: typeof DISCIPLINES[number]) {
  const c = await loadCourse(d), run = new SimulatedRun(d, { device: "mouse", reaction: 0, error: 0, noBrake: true, seed: 1 }), kept: SkierState[] = [];
  for (let i = 0; run.running; i++) { run.step(); if (i % 60 === 59 && run.race.time > 4) kept.push(structuredClone(run.state)); }
  return { c, kept };
}

describe.each(DISCIPLINES)("a blow in full run (%s)", d => {
  it("never throws the skier up nor breaks the state", async () => {
    const { c, kept } = await states(d), roll = dice(5);
    let hardest = 0, gained = 0;
    /** Energy of the skier (J/kg): speed, sinking and height. Speed of the
     * whole racer: his body swings over his skis, which run now faster and now
     * slower than he does within each turn. */
    const energy = (s: SkierState) => (massSpeed(s) ** 2 + s.mechanics!.vy ** 2) / 2 + 9.81 * s.mechanics!.pelvisY;
    for (const from of kept) for (let k = 0; k < 3; k++) {
      // Up to 12 m/s taken off or added along the slope, or 5 m/s level, any way.
      const s = structuredClone(from), way = 2 * Math.PI * roll(), size = roll();
      if (k % 2) { s.vx += 5 * size * Math.sin(way); s.vz += 5 * size * Math.cos(way); }
      else pushAlongSlope(s, 12 * size * Math.sin(way), 12 * size * Math.cos(way), c);
      let input: Controls = { steer: 0, tuck: false, brake: false, jump: false };
      const had = energy(s);
      for (let i = 0; i < 240 && !s.crashCause; i++) {
        if (i % 40 === 0) input = { steer: [-1, 0, 1][Math.floor(roll() * 3)], tuck: roll() < .2, brake: roll() < .3, jump: false };
        stepPhysics(s, input, EQUIPMENT[d], c, FIXED_DT, 1, .3, 0, d);
        hardest = Math.max(hardest, (s.normalForceLeft! + s.normalForceRight!) / BODY);
        gained = Math.max(gained, energy(s) - had);
      }
      expect(Number.isFinite(s.x + s.z + s.heading + s.mechanics!.pelvisY)).toBe(true);
    }
    console.log(`${d}: ${kept.length * 3} blows, at most ${hardest.toFixed(0)} body weights, ${gained.toFixed(1)} J/kg gained`);
    // Before, a net or a push could end at 340 body weights and 550 km/h.
    expect(hardest).toBeLessThan(36);
    // The legs may lift the body by some decimetres; the snow gives nothing.
    expect(gained).toBeLessThan(12);
  }, 240000);
});

describe("the safety net", () => {
  it.each(DISCIPLINES)("makes a skier who runs into it fall, and holds one who brushes it on the snow (%s)", async d => {
    const { c, kept } = await states(d);
    let reached = 0;
    for (const [normal, falls] of [[1.5, false], [NET_FALL_MS - 1, false], [NET_FALL_MS + 2, true], [14, true]] as const) for (const from of kept.slice(2, 12)) {
      const s = structuredClone(from), way = Math.sign(courseNet(s.x, s.z, c).nx || 1);
      // Just inside the net, along it, going into it at this speed.
      for (let i = 0; i < 3000 && courseNet(s.x, s.z, c).edge < -.9; i++) s.x += .05 * way;
      const net = courseNet(s.x, s.z, c), along = 9;
      s.vx = net.nx * normal - net.nz * along * way; s.vz = net.nz * normal + Math.abs(net.nx) * along;
      s.heading = Math.atan2(s.vx, s.vz); s.mechanics = undefined; s.height = 0;
      const [gx, gz] = gradient(s.x, s.z, c); s.verticalSpeed = gx * s.vx + gz * s.vz;
      let peak = 0, up = 0, touched = false;
      for (let i = 0; i < 36; i++) {
        stepPhysics(s, { steer: 0, tuck: false, brake: false, jump: false }, EQUIPMENT[d], c, FIXED_DT, 1, .3, 0, d);
        peak = Math.max(peak, (s.normalForceLeft! + s.normalForceRight!) / BODY); up = Math.max(up, s.height); touched ||= s.fallen > 0;
      }
      // Where the piste widens faster than the skier drifts, he never gets there.
      if (!touched) continue;
      reached++;
      expect(s.crashCause === "boundary", `${normal} m/s into the net`).toBe(falls);
      // The net gives way, less than he needs to be caught in it when he stays on his skis.
      expect(courseNet(s.x, s.z, c).edge).toBeLessThan(falls ? NET_LANE + .01 : NET_TANGLE);
      if (!falls) { expect(up).toBeLessThan(.3); expect(peak).toBeLessThan(12); }
    }
    expect(reached).toBeGreaterThanOrEqual(30);
  }, 120000);
});
