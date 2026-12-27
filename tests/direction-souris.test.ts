// Mouse steering (docs/DIRECTION_SOURIS.md): the pointer's offset from the
// middle of the screen steers like a stick. A player who follows the line
// with it, a little late, must be able to finish the Cortina Super-G clean
// without any assistance.
import { beforeAll, describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { COURSES, EQUIPMENT, configureVenetoCourse } from "../src/game/course";
import { initialState, FIXED_DT, stepPhysics } from "../src/game/physics";
import { Race } from "../src/game/race";
import { PoleSimulation } from "../src/game/poles";
import { raceLineControls } from "../src/game/race-line-driver";
import { sampleSnowSurface } from "../src/game/surface";
import { startGateImpulseFraction, startPose } from "../src/game/start-gate";
import { PlayerSteer } from "../src/game/player-steer";
import { PilotAssist } from "../src/game/pilot-assist";
import { MOUSE_DEAD_ZONE, MOUSE_FULL_LOCK, steeringFromMouse } from "../src/game/input";

beforeAll(async () => {
  (globalThis as any).fetch = async (u: URL) => {
    const b = readFileSync(u);
    return { ok: true, arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength),
      json: async () => JSON.parse(b.toString()) };
  };
  await configureVenetoCourse(new URL("../public/terrain/", import.meta.url));
});

/** The player tucks only on the straights. */
const TUCK_STEER = .05;
/** Where the player puts the pointer (half-widths) to ask for `steer`. */
const offsetFor = (steer: number) => steer === 0 ? 0 :
  -Math.sign(steer) * (MOUSE_DEAD_ZONE + Math.min(1, Math.abs(steer)) * (MOUSE_FULL_LOCK - MOUSE_DEAD_ZONE));

/** The player looks at the line (the race-line driver's command), moves the
 * mouse there every 50 ms, and the move reaches the skier `reaction` later.
 * Same chain as the game when the player sets the edge himself: mouse → analog
 * shaping → the racer's body, which gets ready for the course → assistance → physics. */
function mouseRun(reaction: number) {
  const course = COURSES.SG, race = new Race(course, "SG"), poles = new PoleSimulation(course);
  const s = Object.assign(initialState(), startPose("SG"));
  race.start(true); while (race.phase === "countdown") race.tickCountdown(FIXED_DT);
  const shaper = new PlayerSteer(), assist = new PilotAssist();
  const moves: { at: number; offset: number; brake: boolean; tuck: boolean }[] = [];
  let now = { offset: 0, brake: false, tuck: false }, t = 0;
  for (let tick = 0; tick < 120 * 200 && race.phase === "racing" && !s.crashCause; tick++, t += FIXED_DT) {
    if (tick % 6 === 0) {
      const line = raceLineControls(s, course, race.nextGate);
      moves.push({ at: t + reaction, offset: offsetFor(line.steer), brake: !!line.brake, tuck: !line.brake && Math.abs(line.steer) < TUCK_STEER && !!line.tuck });
    }
    while (moves.length && moves[0].at <= t) now = moves.shift()!;
    const v = Math.hypot(s.vx, s.vz), snow = sampleSnowSurface(s.x, s.z, course, "clear");
    let c = shaper.apply({ steer: steeringFromMouse(now.offset), tuck: now.tuck, brake: now.brake, jump: false }, true, "player", s, course, race.nextGate, FIXED_DT, "SG");
    c = assist.apply(c, s, course, race.nextGate, FIXED_DT, "simulation", snow.grip);
    const prev = { ...s };
    stepPhysics(s, { ...c, push: !!c.push || race.launchTime < 2.6 }, EQUIPMENT.SG, course, FIXED_DT, snow.grip, snow.ice, snow.depth);
    race.launchTime += FIXED_DT;
    const f = startGateImpulseFraction("SG", prev.z, s.z, prev.x, s.x);
    if (f !== null) race.openStartGate(f, FIXED_DT);
    poles.update(prev, s, FIXED_DT);
    if (poles.lastBannerCrash) race.registerBannerCrash(poles.lastBannerGate);
    race.update(prev, s, FIXED_DT, c.tuck);
  }
  return race;
}

describe("Mouse steering", () => {
  it("maps the pointer's offset from the middle to the steering, left of centre to the left", () => {
    expect(steeringFromMouse(0)).toBe(0);
    expect(steeringFromMouse(MOUSE_DEAD_ZONE * .9)).toBe(0);
    expect(steeringFromMouse(-MOUSE_FULL_LOCK)).toBe(1);
    expect(steeringFromMouse(MOUSE_FULL_LOCK)).toBe(-1);
    expect(steeringFromMouse(-1)).toBe(1);
    expect(steeringFromMouse(.3)).toBeCloseTo(-(.3 - MOUSE_DEAD_ZONE) / (MOUSE_FULL_LOCK - MOUSE_DEAD_ZONE), 6);
    expect(steeringFromMouse(Number.NaN)).toBe(0);
  });

  it("lets a player who follows the line 0.12 s late finish the Cortina Super-G clean, without assistance", () => {
    const race = mouseRun(.12);
    expect(race.phase).toBe("finished");
    expect(race.gateStatus.every(g => g === "passed")).toBe(true);
    expect(race.result?.valid).toBe(true);
  }, 120000);
});
