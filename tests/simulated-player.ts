// A player who can be compared from one course or control to the next: it is
// not the test racer (race-line-driver.ts), which answers at once and never
// errs. Same chain as the game: input → shaping → smoothing → assistance → physics.
import { COURSES, EQUIPMENT } from "../src/game/course";
import { initialState, FIXED_DT, stepPhysics } from "../src/game/physics";
import { Race } from "../src/game/race";
import { PoleSimulation } from "../src/game/poles";
import { plannedSpeed, raceLineControls } from "../src/game/race-line-driver";
import { sampleSnowSurface } from "../src/game/surface";
import { startGateImpulseFraction, startPose } from "../src/game/start-gate";
import { SteerShaper, analogSteer } from "../src/game/steer-shaping";
import { SteerEase } from "../src/game/game-pace";
import { PilotAssist } from "../src/game/pilot-assist";
import type { AssistLevel } from "../src/game/assist-level";
import type { Discipline } from "../src/game/types";

export interface Player {
  device: "keys" | "mouse";
  /** Time from what the player sees to the input (s). */
  reaction: number;
  /** Error on the steer judged right, standard deviation (share of full steer). */
  error: number;
  seed: number;
  assist?: AssistLevel;
  /** Share of the reference racer's speed margin the player uses (1: racing
   * pace; lower: a careful player who brakes earlier). */
  pace?: number;
  /** The player brakes whenever it is too fast, turning or not. By default it
   * brakes when the reference racer does, which never does near full steer. */
  brakesInTurns?: boolean;
}

/** Steering rate of the default « Calme » pace for keys (1/s, game-pace.ts). */
const KEY_RATE = 6;
/** The player looks and decides every 50 ms, extrapolates 85 % of its own
 * reaction time, and lets go of a key within 10 % of the steer it wants. */
const LOOK_TICKS = 6, ANTICIPATION = .85, TOLERANCE = .1;

function random(seed: number) {
  let a = seed * 7919 + 13;
  const uniform = () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return () => Math.sqrt(-2 * Math.log(1 - uniform())) * Math.cos(2 * Math.PI * uniform());
}

/** One Super-G run on the course loaded, on the game's pace and clear weather. */
export const playSuperG = (player: Player) => play("SG", player);
/** One run of any discipline on the course loaded, in the same conditions. */
export function play(discipline: Discipline, { device, reaction, error, seed, assist: level = "simulation", pace = 1, brakesInTurns = false }: Player) {
  const gauss = random(seed), course = COURSES[discipline], race = new Race(course, discipline), poles = new PoleSimulation(course);
  const s = Object.assign(initialState(), startPose(discipline));
  race.start(true); while (race.phase === "countdown") race.tickCountdown(FIXED_DT);
  const shaper = new SteerShaper(), ease = new SteerEase(), assist = new PilotAssist();
  const pending: { at: number; key: number; aim: number; brake: boolean; tuck: boolean }[] = [];
  let input = { key: 0, aim: 0, brake: false, tuck: false }, key = 0, applied = 0, drift = 0, heading = s.heading, t = 0, top = 0;
  /** Speed every tenth of a second of the run (km/h). */
  const speeds: number[] = [];
  for (let tick = 0; tick < 120 * 170 && race.phase === "racing" && !s.crashCause; tick++, t += FIXED_DT) {
    const v = Math.hypot(s.vx, s.vz); top = Math.max(top, v);
    if (tick % 12 === 0) speeds.push(v * 3.6);
    if (tick % LOOK_TICKS === 0) {
      // Where the skier will be when this input takes effect, at the present turn rate.
      const psi = v > 1.5 ? Math.atan2(s.vx, s.vz) : s.heading;
      const rate = Math.atan2(Math.sin(psi - heading), Math.cos(psi - heading)) / (LOOK_TICKS * FIXED_DT), ahead = reaction * ANTICIPATION;
      heading = psi;
      const end = psi + rate * ahead, mean = psi + rate * ahead / 2;
      const seen = v > 3 ? { ...s, x: s.x + v * Math.sin(mean) * ahead, z: s.z + v * Math.cos(mean) * ahead,
        vx: v * Math.sin(end), vz: v * Math.cos(end) } : s;
      const line = raceLineControls(seen, course, race.nextGate, pace);
      drift = drift * .9 + gauss() * error * .44;
      const aim = Math.max(-1, Math.min(1, line.steer + drift)), wanted = analogSteer(aim, v);
      // The steer this input will meet: the keys already pressed still act.
      let steer = applied;
      if (device === "keys") {
        const sh = Object.assign(new SteerShaper(), shaper), ea = Object.assign(new SteerEase(), ease);
        let next = 0, held = input;
        for (let i = 0; i < Math.round(reaction / FIXED_DT); i++) {
          while (next < pending.length && pending[next].at <= t + i * FIXED_DT) held = pending[next++];
          steer = ea.apply(sh.apply({ steer: held.key, tuck: false, brake: held.brake, jump: false }, false, v, FIXED_DT, discipline).steer, KEY_RATE, FIXED_DT);
        }
      }
      if (Math.abs(wanted) < TOLERANCE) key = 0;
      else if (Math.sign(wanted) !== Math.sign(steer) || Math.abs(steer) < Math.abs(wanted) - TOLERANCE) key = Math.sign(wanted);
      else if (Math.abs(steer) > Math.abs(wanted) + TOLERANCE) key = 0;
      pending.push({ at: t + Math.max(.03, reaction + gauss() * .015), key, aim, brake: brakesInTurns ? v > plannedSpeed(course, seen, pace) + .3 : !!line.brake,
        tuck: !line.brake && Math.abs(wanted) < TOLERANCE && !!line.tuck });
    }
    while (pending.length && pending[0].at <= t) input = pending.shift()!;
    const keys = device === "keys";
    let c = shaper.apply({ steer: keys ? input.key : input.aim, tuck: input.tuck, brake: input.brake, jump: false }, !keys, v, FIXED_DT, discipline);
    if (keys) c = { ...c, steer: ease.apply(c.steer, KEY_RATE, FIXED_DT) };
    applied = c.steer;
    const snow = sampleSnowSurface(s.x, s.z, course, "clear");
    c = assist.apply(c, s, course, race.nextGate, FIXED_DT, level, snow.grip);
    const prev = { ...s };
    stepPhysics(s, { ...c, push: !!c.push || race.launchTime < 2.6 }, EQUIPMENT[discipline], course, FIXED_DT, snow.grip, snow.ice, snow.depth, discipline);
    race.launchTime += FIXED_DT;
    const f = startGateImpulseFraction(discipline, prev.z, s.z, prev.x, s.x);
    if (f !== null) race.openStartGate(f, FIXED_DT);
    poles.update(prev, s, FIXED_DT);
    if (poles.lastBannerCrash) race.registerBannerCrash(poles.lastBannerGate);
    race.update(prev, s, FIXED_DT, c.tuck);
  }
  return { finished: race.phase === "finished", passed: race.gateStatus.filter(g => g === "passed").length, time: race.time, topKmh: top * 3.6, speeds };
}
