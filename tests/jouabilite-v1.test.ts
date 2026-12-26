// Playability V1: a keyboard reversal after a turn must set the new edge and
// turn the skis the commanded way (docs/JOUABILITE_V1.md). Before, the edge
// stayed flat for 0.8 s and the skis kept pivoting into the old turn: the
// owner's « il te met une feinte… il bloque des fois à tourner ».
import { beforeAll, describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { COURSES, EQUIPMENT, configureVenetoCourse } from "../src/game/course";
import { initialState, FIXED_DT, stepPhysics } from "../src/game/physics";
import { Race } from "../src/game/race";
import { startPose, startGateImpulseFraction } from "../src/game/start-gate";
import { SteerShaper } from "../src/game/steer-shaping";
import { sampleSnowSurface } from "../src/game/surface";
import { steeringFromDirections, STEER_KEYS, keyLabels } from "../src/game/input";

beforeAll(async () => {
  (globalThis as any).fetch = async (u: URL) => {
    const b = readFileSync(u);
    return { ok: true, arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength),
      json: async () => JSON.parse(b.toString()) };
  };
  await configureVenetoCourse(new URL("../public/terrain/", import.meta.url));
});

/** The player leaves the start, carves right (key held 0.8 s), lets go, then
 * holds left: the case recorded in the owner's video, on the other side since
 * the mountains were turned the right way round (docs/ENDROIT.md). */
function reversal() {
  const course = COURSES.SG, race = new Race(course, "SG"), s = Object.assign(initialState(), startPose("SG"));
  race.start(true); while (race.phase === "countdown") race.tickCountdown(FIXED_DT);
  const shaper = new SteerShaper();
  const key = (t: number) => t >= 6 && t < 6.8 ? -1 : t >= 7.4 && t < 8.2 ? 1 : 0;
  const trace: { t: number; heading: number; outside: number }[] = [];
  for (let tick = 0, t = 0; tick < 120 * 8.2; tick++) {
    const k = key(t);
    const c = shaper.apply({ steer: k, tuck: k === 0, brake: false, jump: false }, false, Math.hypot(s.vx, s.vz), FIXED_DT, "SG");
    const snow = sampleSnowSurface(s.x, s.z, course, "clear"), prev = { ...s };
    stepPhysics(s, { ...c, push: race.launchTime < 2.6 }, EQUIPMENT.SG, course, FIXED_DT, snow.grip, snow.ice, snow.depth);
    race.launchTime += FIXED_DT;
    const f = startGateImpulseFraction("SG", prev.z, s.z, prev.x, s.x);
    if (f !== null) race.openStartGate(f, FIXED_DT);
    race.update(prev, s, FIXED_DT, c.tuck);
    t += FIXED_DT;
    const m = s.mechanics!;
    // Ski 0 is the outside ski of the left turn (the one the physics
    // does not reduce to 90 % of the edge goal).
    trace.push({ t, heading: s.heading, outside: m.skis[0].roll.angle - m.skis[0].neutralRoll });
  }
  expect(s.crashCause).toBeUndefined();
  return trace;
}

describe("Keyboard reversal after a turn (Super-G, Cortina)", () => {
  it("sets the new outside edge within 0.25 s instead of keeping the ski flat", () => {
    const trace = reversal();
    const at = (t: number) => trace.reduce((a, b) => Math.abs(b.t - t) < Math.abs(a.t - t) ? b : a);
    // Outside ski, measured before: 0.3° at +0.25 s and at most 9.5° in
    // the first 0.5 s. The inside ski keeps the old rule (see the doc).
    expect(at(7.65).outside).toBeGreaterThan(25 * Math.PI / 180);
    expect(Math.max(...trace.filter(p => p.t > 7.4 && p.t < 7.9).map(p => p.outside))).toBeGreaterThan(45 * Math.PI / 180);
  }, 60000);

  it("turns the skis the commanded way, not further into the old turn", () => {
    const trace = reversal();
    const at = (t: number) => trace.reduce((a, b) => Math.abs(b.t - t) < Math.abs(a.t - t) ? b : a);
    // Left is +heading. Measured before: -6.9° (the skis kept pivoting right).
    expect(at(7.9).heading - at(7.4).heading).toBeGreaterThan(0);
    expect(at(8.2).heading - at(7.4).heading).toBeGreaterThan(4 * Math.PI / 180);
  }, 60000);
});

describe("French keyboards", () => {
  it("steers, tucks and brakes with the AZERTY letters as well as QWERTY and arrows", () => {
    expect(STEER_KEYS.left).toEqual(expect.arrayContaining(["KeyA", "KeyQ", "ArrowLeft"]));
    expect(STEER_KEYS.right).toEqual(expect.arrayContaining(["KeyD", "ArrowRight"]));
    expect(STEER_KEYS.tuck).toEqual(expect.arrayContaining(["KeyW", "KeyZ", "ArrowUp"]));
    expect(STEER_KEYS.brake).toEqual(expect.arrayContaining(["KeyS", "ArrowDown"]));
    // No action key is shared with a steering key.
    const all = Object.values(STEER_KEYS).flat();
    for (const action of ["KeyR", "KeyC", "KeyG", "Space", "Escape"]) expect(all).not.toContain(action);
    expect(new Set(all).size).toBe(all.length);
    expect(steeringFromDirections(true, false)).toBe(1);
  });

  it("labels the keys by the letters printed on the player's keyboard", () => {
    expect(keyLabels("azerty")).toEqual({ left: "Q", right: "D", tuck: "Z", brake: "S" });
    expect(keyLabels("qwerty")).toEqual({ left: "A", right: "D", tuck: "W", brake: "S" });
  });
});
