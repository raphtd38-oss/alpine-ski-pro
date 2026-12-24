// The legs fold before a bump and lengthen behind it, so that the skis stay on
// the snow at race speed, and land bent (docs/VITESSE_REELLE.md).
import { describe, expect, it } from "vitest";
import { EQUIPMENT, gradient, measuredTerrain } from "../src/game/course";
import { FIXED_DT, initialState, stepPhysics } from "../src/game/physics";
import { loadCourse } from "./drawn-run";
import { SimulatedRun, type Player } from "./simulated-player";

const DEG = 180 / Math.PI, STILL = { steer: 0, tuck: false, brake: false, jump: false };
const DISCIPLINES = ["SL", "GS", "SG", "DH"] as const;
const PLAYERS: Player[] = [
  { device: "racer", reaction: 0, error: 0, seed: 1 },
  { device: "mouse", reaction: 0, error: 0, noBrake: true, seed: 1 },
];

/** Share of a run in the air, its flights, and the most his legs carry (body
 * weights, over 25 ms). The snow also stops the skis and the boots, a blow of
 * a few milliseconds that never reaches the body. */
async function flights(d: typeof DISCIPLINES[number], player: Player) {
  const c = await loadCourse(d), run = new SimulatedRun(d, player), s = run.state;
  const list: { seconds: number; sink: number; knees: number[] }[] = [], fall = [0, 0, 0];
  let ticks = 0, air = 0, off = 0, sink = 0, knees = [0, 0], peak = 0;
  while (run.running) {
    if (s.height > .005) {
      const [gx, gz] = gradient(s.x, s.z, c);
      sink = (gx * s.vx + gz * s.vz - s.mechanics!.vy) / Math.hypot(gx, 1, gz);
      knees = s.mechanics!.skis.map(k => k.knee * DEG);
    }
    run.step();
    const { vy } = s.mechanics!, k = ticks++ % 3;
    if (ticks > 3) peak = Math.max(peak, 1 + (vy - fall[k]) / (3 * FIXED_DT * 9.81));
    fall[k] = vy;
    if (s.height > .005) { air++; off++; continue; }
    if (off * FIXED_DT > .12) list.push({ seconds: off * FIXED_DT, sink, knees });
    off = 0;
  }
  return { share: air / ticks, list, peak, finished: run.race.phase === "finished" };
}

describe.each(DISCIPLINES)("skis on the snow at race speed (%s)", d => {
  it("flies only off the jumps, and lands on bent legs", async () => {
    for (const player of PLAYERS) {
      const r = await flights(d, player), long = r.list.filter(f => f.seconds > .35);
      console.log(`${d} ${player.device}: ${(100 * r.share).toFixed(1)} % of the run in the air, flights ${
        r.list.map(f => `${f.seconds.toFixed(2)} s (sinks at ${f.sink.toFixed(1)} m/s on knees at ${f.knees.map(k => k.toFixed(0)).join("/")} deg)`).join(", ") || "none"}, at most ${r.peak.toFixed(1)} body weights`);
      expect(r.finished).toBe(true);
      // Before: 6 % of the super-G and of the downhill, 0.4 s and 0.6 s flights
      // at the breaks of the slope, with nothing to turn on.
      expect(r.share).toBeLessThan(d === "DH" ? .05 : .012);
      if (d === "SL" || d === "SG") expect(long).toHaveLength(0);
      // The knees were at their stop, 5 deg, on every landing.
      for (const f of r.list) for (const k of f.knees) { expect(k).toBeGreaterThan(25); expect(k).toBeLessThan(75); }
      // Measured on racers (Gilgien et al. 2018): 3.2 in giant slalom, 2.8 in
      // super-G. More under the big jump of Wengen, which they did not have.
      expect(r.peak).toBeLessThan(d === "DH" ? 5 : 3.2);
    }
  }, 120000);
});

describe("a bump taken straight", () => {
  /** Runs straight down an even slope over one smooth bump, the skier's hips and
   * knees being read all along. */
  async function cross(speed: number, high: number, long: number) {
    const c = await loadCourse("GS"), ground = measuredTerrain(c)!, was = { height: ground.height, slope: ground.slope };
    const at = 60, pitch = .27, phase = (z: number) => 2 * Math.PI * (z - at) / long, on = (z: number) => z > at && z < at + long;
    ground.height = (_x, z) => -pitch * z + (on(z) ? high / 2 * (1 - Math.cos(phase(z))) : 0);
    ground.slope = (_x, z) => [0, -pitch + (on(z) ? high * Math.PI / long * Math.sin(phase(z)) : 0)];
    try {
      const s = { ...initialState(), z: 5, vz: speed, verticalSpeed: -pitch * speed }, trail: { z: number; knee: number; hip: number; load: number; up: number }[] = [];
      while (s.z < at + 2 * long) {
        stepPhysics(s, STILL, EQUIPMENT.GS, c, FIXED_DT, 1, .3, 0, "GS");
        const m = s.mechanics!;
        trail.push({ z: s.z, knee: DEG * (m.skis[0].knee + m.skis[1].knee) / 2, hip: m.pelvisY + pitch * s.z, load: (s.normalForceLeft! + s.normalForceRight!) / (88 * 9.81), up: s.height });
      }
      const over = (from: number, to: number) => trail.filter(p => p.z >= at + from * long && p.z < at + to * long);
      return { trail, over, still: over(-1, -.5) };
    } finally { Object.assign(ground, was); }
  }
  const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;

  it.each([[14, .7, 16], [20, .8, 24], [26, 1, 34]])("keeps the skis on the snow at %d m/s: the legs fold on it and lengthen behind it", async (speed, high, long) => {
    const { trail, over, still } = await cross(speed, high, long), usual = mean(still.map(p => p.knee));
    const top = Math.max(...over(.3, .7).map(p => p.knee)), behind = Math.min(...over(.75, 1.4).map(p => p.knee));
    const rise = Math.max(...trail.map(p => p.hip)) - mean(still.map(p => p.hip)), off = trail.filter(p => p.up > .005).length * FIXED_DT;
    // Stiff legs would leave the snow over it: v^2 times its bend is more than gravity.
    const free = speed ** 2 * high / 2 * (2 * Math.PI / long) ** 2 / 9.81;
    console.log(`${speed} m/s over ${high} m in ${long} m (${free.toFixed(2)} g at the top): knees ${usual.toFixed(0)} deg, ${top.toFixed(0)} on it, ${behind.toFixed(0)} behind; the hips rise ${(rise * 100).toFixed(0)} cm, ${off.toFixed(2)} s in the air, at most ${Math.max(...trail.map(p => p.load)).toFixed(1)} body weights`);
    expect(free).toBeGreaterThan(1.05);
    expect(top).toBeGreaterThan(usual + 15);
    expect(behind).toBeLessThan(usual);
    // The legs take part of the bump: the body does not go up it whole.
    expect(high - rise).toBeGreaterThan(.2);
    expect(off).toBeLessThan(.06);
  }, 60000);
});
