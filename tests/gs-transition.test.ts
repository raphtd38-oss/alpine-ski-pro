// Giant slalom edge-change bench. See docs/GS_TRANSITIONS.md.
// Edge changes run on flat snow at a held speed, so only the athlete's own
// reaction is measured.
import { describe, expect, it, vi } from "vitest";
import { EQUIPMENT } from "../src/game/course";
import { DISCIPLINE_PHYSICS } from "../src/game/discipline-physics";
import { initialState, FIXED_DT, stepPhysics } from "../src/game/physics";
import { fullSteerAcceleration } from "../src/game/steer-response";

const flat = vi.hoisted(() => ({ on: false }));
vi.mock("../src/game/course", async (orig) => {
  const real: any = await orig();
  return { ...real,
    terrainHeight: (...a: any[]) => flat.on ? 0 : real.terrainHeight(...a),
    gradient: (...a: any[]) => flat.on ? [0, 0] : real.gradient(...a) };
});

const DEG = 180 / Math.PI;
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** Full-lock edge change at a held speed: a turn to one side until the
 * heading has swung 20°, then full lock the other way until it has swung
 * 20° past the start. Times are counted from the tick the command reverses. */
function edgeChange(v0: number) {
  flat.on = true;
  const course: any = { id: "GS", length: 1e5, width: 1e4, gates: [] };
  const s: any = initialState(); s.z = 10; s.vz = v0;
  const step = (steer: number) => {
    stepPhysics(s, { steer, tuck: false, brake: false, jump: false }, EQUIPMENT.GS, course, FIXED_DT, 1, .3, 0, "GS");
    const k = v0 / Math.hypot(s.vx, s.vz); s.vx *= k; s.vz *= k;
  };
  for (let i = 0; i < 120; i++) step(0);
  const h0 = s.heading;
  let side = 0;
  for (let i = 0; i < 900 && !side; i++) {
    step(-1);
    const d = wrap(s.heading - h0);
    if (Math.abs(d) >= 20 / DEG) side = Math.sign(d);
  }
  // Load-weighted edge toward the new (steer +1) turn.
  const newEdge = () => {
    const [a, b] = s.mechanics.skis;
    const ea = a.roll.angle - a.neutralRoll, eb = b.roll.angle - b.neutralRoll;
    return (ea * a.load + eb * b.load) / Math.max(1, a.load + b.load);
  };
  const start = newEdge();
  let release = 0, set = 0, swing = 0, minPressure = Infinity;
  for (let i = 1; i <= 480 && !swing; i++) {
    step(1);
    const e = newEdge();
    if (!release && e > -.1) release = i;
    if (!set && e > -start * .85) set = i;
    if (i * FIXED_DT <= .5) minPressure = Math.min(minPressure, s.pressure);
    if (wrap(s.heading - h0) * -side >= 20 / DEG) swing = i;
  }
  flat.on = false;
  const ms = (n: number) => Math.round(n * FIXED_DT * 1000);
  return { v0, startEdgeDeg: +(start * DEG).toFixed(1), releaseMs: ms(release), setMs: ms(set),
    swingMs: ms(swing), minPressure: +minPressure.toFixed(2) };
}

describe("Giant slalom edge change (flat snow, held speed, full lock)", () => {
  const rows = [12, 16, 20, 24].map(edgeChange);
  console.log("GS edge change " + JSON.stringify(rows));

  it("releases the old edge in under 190 ms", () => {
    for (const r of rows) {
      expect(r.releaseMs, `${r.v0} m/s`).toBeGreaterThan(0);
      expect(r.releaseMs, `${r.v0} m/s`).toBeLessThan(190);
    }
  });

  it("sets 85 % of the new edge within 0.4 s, as in racing", () => {
    for (const r of rows) {
      expect(r.setMs, `${r.v0} m/s`).toBeGreaterThan(0);
      expect(r.setMs, `${r.v0} m/s`).toBeLessThan(400);
    }
  });

  it("swings the heading 40° from one carved arc to the next in under 1.35 s", () => {
    for (const r of rows) {
      expect(r.swingMs, `${r.v0} m/s`).toBeGreaterThan(0);
      expect(r.swingMs, `${r.v0} m/s`).toBeLessThan(1350);
    }
  });

  // Racers unload their skis from one turn to the next: over the first tenth of
  // a giant slalom turn the snow carries .79 body weight on average (Gilgien et
  // al. 2018), less at the moment itself. .45 was asked here when the body still
  // went exactly where the skis went (docs/VRAIS_VIRAGES.md). From full lock to
  // full lock the skis must still never leave the snow.
  it("keeps the skis on the snow through the crossover", () => {
    for (const r of rows) expect(r.minPressure, `${r.v0} m/s`).toBeGreaterThan(.25);
  });

  it("keeps the steady carve of the giant slalom skis (about 1.8 g at full lock)", () => {
    expect(fullSteerAcceleration("GS", 20) / 9.81).toBeGreaterThan(1.7);
    expect(fullSteerAcceleration("GS", 28) / 9.81).toBeGreaterThan(1.75);
  });

  it("uses a stronger start push than the speed events", () => {
    expect(DISCIPLINE_PHYSICS.GS.startPush).toBeGreaterThan(DISCIPLINE_PHYSICS.SG.startPush);
  });
});
