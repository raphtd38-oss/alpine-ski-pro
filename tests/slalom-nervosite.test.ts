// Slalom speed and reactivity bench. See docs/SLALOM_NERVOSITE.md.
// Edge changes run on flat snow at a held speed, so only the athlete's own
// reaction is measured; the start runs the measured Planai slalom.
import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "fs";
import { EQUIPMENT } from "../src/game/course";
import { DISCIPLINE_PHYSICS } from "../src/game/discipline-physics";
import { initialState, FIXED_DT, stepPhysics } from "../src/game/physics";
import { SteerShaper, digitalSteer, analogSteer, BUILD_SECONDS } from "../src/game/steer-shaping";
import { speedBlurStrength, BLUR_MAX } from "../src/render/speed-blur";
import { computeSkiSoundMix } from "../src/game/audio-mix";
import { speedFov, SLALOM_FOV } from "../src/game/camera-rig";

const flat = vi.hoisted(() => ({ on: false }));
vi.mock("../src/game/course", async (orig) => {
  const real: any = await orig();
  return { ...real,
    terrainHeight: (...a: any[]) => flat.on ? 0 : real.terrainHeight(...a),
    gradient: (...a: any[]) => flat.on ? [0, 0] : real.gradient(...a) };
});
globalThis.fetch = (async (url: URL) => {
  const bytes = readFileSync("public/terrain/" + String(url).split("/").pop());
  return { ok: true, json: async () => JSON.parse(bytes.toString()),
    arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) };
}) as unknown as typeof fetch;

const DEG = 180 / Math.PI;
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** Full-lock edge change at a held speed: a turn to one side until the
 * heading has swung 25°, then full lock the other way until it has swung 25°
 * past the start. Times are counted from the tick the command reverses. */
function edgeChange(v0: number) {
  flat.on = true;
  const course: any = { id: "SL", length: 1e5, width: 1e4, gates: [] };
  const s: any = initialState(); s.z = 10; s.vz = v0;
  const step = (steer: number) => {
    stepPhysics(s, { steer, tuck: false, brake: false, jump: false }, EQUIPMENT.SL, course, FIXED_DT, 1, .3, 0, "SL");
    const k = v0 / Math.hypot(s.vx, s.vz); s.vx *= k; s.vz *= k;
  };
  for (let i = 0; i < 120; i++) step(0);
  const h0 = s.heading;
  let side = 0;
  for (let i = 0; i < 600 && !side; i++) {
    step(-1);
    const d = wrap(s.heading - h0);
    if (Math.abs(d) >= 25 / DEG) side = Math.sign(d);
  }
  // Load-weighted edge toward the new (steer +1) turn: negative while the
  // old edge holds.
  const newEdge = () => {
    const [a, b] = s.mechanics.skis;
    const ea = a.roll.angle - a.neutralRoll, eb = b.roll.angle - b.neutralRoll;
    return (ea * a.load + eb * b.load) / Math.max(1, a.load + b.load);
  };
  const start = newEdge();
  let firstTick = 0, release = 0, swing = 0, minPressure = Infinity, peakEdge = 0;
  for (let i = 1; i <= 360 && !swing; i++) {
    step(1);
    const e = newEdge();
    if (!firstTick && e - start > .2 / DEG) firstTick = i;
    if (!release && e > -.1) release = i;
    if (i * FIXED_DT <= .4) minPressure = Math.min(minPressure, s.pressure);
    peakEdge = Math.max(peakEdge, e);
    if (wrap(s.heading - h0) * -side >= 25 / DEG) swing = i;
  }
  flat.on = false;
  const ms = (n: number) => Math.round(n * FIXED_DT * 1000);
  return { v0, startEdgeDeg: +(start * DEG).toFixed(1), firstTick, releaseMs: ms(release), swingMs: ms(swing), minPressure: +minPressure.toFixed(2),
    peakEdgeDeg: +(peakEdge * DEG).toFixed(1) };
}

describe("Slalom edge change (flat snow, held speed, full lock)", () => {
  const rows = [8, 11, 14, 17].map(edgeChange);
  console.log("Slalom edge change " + JSON.stringify(rows));

  it("reacts to the reversed command within three physics ticks", () => {
    for (const r of rows) {
      expect(r.firstTick, `${r.v0} m/s`).toBeGreaterThan(0);
      expect(r.firstTick, `${r.v0} m/s`).toBeLessThanOrEqual(3);
    }
  });

  it("releases the old edge in under 175 ms", () => {
    for (const r of rows) {
      expect(r.releaseMs, `${r.v0} m/s`).toBeGreaterThan(0);
      expect(r.releaseMs, `${r.v0} m/s`).toBeLessThan(175);
    }
  });

  it("swings the heading 50° from one carved arc to the next in little more than a second", () => {
    for (const r of rows) {
      expect(r.swingMs, `${r.v0} m/s`).toBeGreaterThan(0);
      expect(r.swingMs, `${r.v0} m/s`).toBeLessThan(1300);
    }
  });

  // As in giant slalom (tests/gs-transition.test.ts): the skis are unloaded from
  // one turn to the next, as racers' are, and stay on the snow.
  it("keeps the skis on the snow through the crossover", () => {
    for (const r of rows) expect(r.minPressure, `${r.v0} m/s`).toBeGreaterThan(.25);
  });
});

describe("Technical-event profile stays confined to slalom and giant slalom", () => {
  // Giant slalom got its own transition profile in the next milestone
  // (tests/gs-transition.test.ts, docs/GS_TRANSITIONS.md).
  it("leaves the super-G and downhill bodies neutral", () => {
    for (const d of ["SG", "DH"] as const) {
      const p = DISCIPLINE_PHYSICS[d];
      expect([p.bankRate, p.bankLead, p.kneeFloor, p.retraction, p.startPush]).toEqual([1, 0, 0, 0, 1]);
    }
  });
  // Super-G and downhill now drive their edges as well: at the neutral rate the
  // edge change took .37 to .48 s, and overshot (docs/VRAIS_VIRAGES.md).
  it("sets the edges the quicker, the shorter the turns", () => {
    const [sl, gs, sg, dh] = (["SL", "GS", "SG", "DH"] as const).map(d => DISCIPLINE_PHYSICS[d]);
    expect(sl.edgeRate).toBeGreaterThan(gs.edgeRate); expect(gs.edgeRate).toBeGreaterThan(sg.edgeRate); expect(sg.edgeRate).toBeGreaterThanOrEqual(dh.edgeRate);
    expect(sl.edgeBrake).toBeGreaterThan(gs.edgeBrake); expect(gs.edgeBrake).toBeGreaterThan(sg.edgeBrake); expect(sg.edgeBrake).toBeGreaterThan(dh.edgeBrake);
  });
});

describe("Speed-dependent steering (player input only)", () => {
  it("makes a key tap a fraction of full lock that falls with speed", () => {
    expect(digitalSteer(1, 0, 5)).toBeCloseTo(.72, 5);
    expect(digitalSteer(1, 0, 25)).toBeCloseTo(.48, 5);
    expect(digitalSteer(-1, 0, 14)).toBeLessThan(0);
    expect(digitalSteer(0, 1, 14)).toBe(0);
  });

  it("reaches full lock within 100 ms of holding a key and restarts on a reversal", () => {
    const shaper = new SteerShaper(), c = { steer: 1, tuck: false, brake: false, jump: false };
    let out = shaper.apply(c, false, 18, 1 / 120).steer;
    expect(out).toBeLessThan(.7);
    for (let t = 0; t < BUILD_SECONDS; t += 1 / 120) out = shaper.apply(c, false, 18, 1 / 120).steer;
    expect(out).toBeCloseTo(1, 5);
    const reversed = shaper.apply({ ...c, steer: -1 }, false, 18, 1 / 120).steer;
    expect(reversed).toBeLessThan(-.45);
    expect(reversed).toBeGreaterThan(-.7);
  });

  it("flattens the stick centre at speed and keeps full lock at full deflection", () => {
    expect(analogSteer(.3, 5)).toBeCloseTo(.3, 5);
    expect(analogSteer(.3, 25)).toBeLessThan(.2);
    expect(analogSteer(-1, 25)).toBe(-1);
    expect(analogSteer(1, 25)).toBe(1);
  });
});

describe("Speed cues", () => {
  it("blurs only above 36 km/h, discreetly", () => {
    expect(speedBlurStrength(9)).toBe(0);
    expect(speedBlurStrength(17)).toBeGreaterThan(0);
    expect(speedBlurStrength(40)).toBeCloseTo(BLUR_MAX, 5);
    expect(BLUR_MAX).toBeLessThanOrEqual(.6);
  });

  it("widens the slalom field of view with speed, sooner than the default rig", () => {
    const sl = (v: number) => speedFov(SLALOM_FOV.baseDeg, v, SLALOM_FOV.gainDeg, SLALOM_FOV.scaleMs);
    expect(sl(0)).toBeCloseTo(SLALOM_FOV.baseDeg, 5);
    expect(sl(15) - sl(0)).toBeGreaterThan(speedFov(50, 15) - speedFov(50, 0));
    expect(sl(30)).toBeLessThan(SLALOM_FOV.baseDeg + SLALOM_FOV.gainDeg + .01);
  });

  it("raises the carving sound with edge pressure and keeps the old mix without it", () => {
    const mix = (pressure?: number) => computeSkiSoundMix(15, .35, 1, true, 1, { chatter: .2, pressure });
    const without = mix(), neutral = mix(1);
    expect(neutral.carving).toBeCloseTo(without.carving, 6);
    expect(neutral.filterHz).toBeCloseTo(without.filterHz, 6);
    expect(mix(2).carving).toBeGreaterThan(without.carving);
    expect(mix(2).filterHz).toBeGreaterThan(without.filterHz);
    expect(mix(.3).carving).toBeLessThan(without.carving);
  });
});
