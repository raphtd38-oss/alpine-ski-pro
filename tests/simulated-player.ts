// A player who can be compared from one course or control to the next: it is
// not the test racer (race-line-driver.ts), which answers at once and never
// errs. Same chain as the game: input → shaping → smoothing → assistance → physics.
import { COURSES, EQUIPMENT } from "../src/game/course";
import { initialState, FIXED_DT, stepPhysics } from "../src/game/physics";
import { Race } from "../src/game/race";
import { PoleSimulation } from "../src/game/poles";
import { FOR_A_PLAYER, plannedSpeed, raceLineControls } from "../src/game/race-line-driver";
import { sampleSnowSurface, snowHold } from "../src/game/surface";
import { startGateImpulseFraction, startPose } from "../src/game/start-gate";
import { analogAxis, analogSteer } from "../src/game/steer-shaping";
import { PlayerSteer, type EdgeControl } from "../src/game/player-steer";
import { PilotAssist } from "../src/game/pilot-assist";
import { turningPole } from "../src/game/gate-geometry";
import type { AssistLevel } from "../src/game/assist-level";
import type { Discipline, Weather } from "../src/game/types";

export interface Player {
  /** "racer": the test racer itself, who answers at once and never errs. */
  device: "keys" | "mouse" | "racer";
  /** Time from what the player sees to the input (s). */
  reaction: number;
  /** Error on the steer judged right, standard deviation (share of full steer). */
  error: number;
  /** Error on the moment an arrow goes down or up, standard deviation (s). */
  timing?: number;
  /** Habit of pressing sooner (above 0) or later than the turn asks for (s). */
  early?: number;
  seed: number;
  /** « Prise de carre » : the racer sets the edge the turn needs and the player
   * holds the arrow through it ("racer", the game's default), or the arrow is
   * full lock and the player taps it ("player"). */
  edge?: EdgeControl;
  assist?: AssistLevel;
  /** Include the race's straddle check in end-to-end trials. The historical
   * line calibration measures centre crossings independently of contacts. */
  judgeStraddles?: boolean;
  /** Share of the reference racer's speed margin the player uses (1: racing
   * pace; lower: a careful player who brakes earlier). */
  pace?: number;
  /** Share of what his skis hold that the athlete counts on in the turns, in
   * place of the one the game keeps for a player (`FOR_A_PLAYER`): the racers to
   * beat each have their own. */
  margin?: number;
  /** The player brakes whenever it is too fast, turning or not; a number: only
   * when it is too fast by this share. By default it brakes when the reference
   * racer does, which never does near full steer. */
  brakesInTurns?: boolean | number;
  /** Time (s) the player takes to go down into the tuck once it could. */
  loose?: number;
  /** The player never touches the brake. */
  noBrake?: boolean;
  /** The test racer brakes above this speed (m/s). */
  limitMS?: number;
  /** "clear" by default. */
  weather?: Weather;
}

/** The player looks and decides every 50 ms, extrapolates 85 % of its own
 * reaction time, and lets go of a key within 10 % of the steer it wants. */
const LOOK_TICKS = 6, ANTICIPATION = .85, TOLERANCE = .1;
/** Steer from which a player presses the arrow, and below which it lets go. */
const PRESS = .22, RELEASE = .14;

/** Normal deviates whose state can be copied with the run. */
class Noise {
  private a: number;
  constructor(seed: number) { this.a = seed * 7919 + 13; }
  private uniform() {
    this.a = (this.a + 0x6D2B79F5) | 0;
    let t = Math.imul(this.a ^ (this.a >>> 15), 1 | this.a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  next() { return Math.sqrt(-2 * Math.log(1 - this.uniform())) * Math.cos(2 * Math.PI * this.uniform()); }
}

/** Deep copy that keeps classes; `shared` objects are not copied. */
function copied<T>(value: T, shared: Map<unknown, unknown>): T {
  if (value === null || typeof value !== "object") return value;
  if (shared.has(value)) return shared.get(value) as T;
  if (ArrayBuffer.isView(value)) return (value as unknown as Float32Array).slice() as unknown as T;
  const out = Array.isArray(value) ? [] : Object.create(Object.getPrototypeOf(value));
  shared.set(value, out);
  for (const k of Object.keys(value)) (out as Record<string, unknown>)[k] = copied((value as Record<string, unknown>)[k], shared);
  return out as T;
}

/** A run that goes on tick by tick on the course loaded, and can be copied on
 * the way: two sets of gates are then compared from the same moment on. */
export class SimulatedRun {
  readonly course;
  readonly race: Race;
  readonly state;
  top = 0;
  /** Speed every tenth of a second of the run (km/h). */
  readonly speeds: number[] = [];
  /** The jump key, held or not: a run sets it on the way. */
  jump = false;
  /** How far outside the turning pole the skier crossed each gate (m). */
  readonly margins: number[] = [];
  private poles: PoleSimulation;
  private readonly noise: Noise;
  private readonly steer: PlayerSteer;
  private readonly assist = new PilotAssist();
  private readonly pending: { at: number; key: number; aim: number; brake: boolean; tuck: boolean }[] = [];
  private input = { key: 0, aim: 0, brake: false, tuck: false };
  private key = 0; private late = 0; private upright = 0; private applied = 0; private drift = 0; private heading: number; private t = 0; private tick = 0;

  constructor(readonly discipline: Discipline, readonly player: Player) {
    this.course = COURSES[discipline];
    this.steer = new PlayerSteer(player.margin);
    this.noise = new Noise(player.seed);
    this.race = new Race(this.course, discipline);
    this.poles = new PoleSimulation(this.course);
    this.state = Object.assign(initialState(), startPose(discipline));
    this.race.start(true);
    while (this.race.phase === "countdown") this.race.tickCountdown(FIXED_DT);
    this.heading = this.state.heading;
  }

  /** Steer the racer has just been given (-1 to 1). */
  get steering() { return this.applied; }
  get running() { return this.tick < 120 * 170 && this.race.phase === "racing" && !this.state.crashCause; }

  /** The same run, to be continued apart, on the gates the course has now. */
  copy(): SimulatedRun {
    this.race.frames = []; // the replay is of no use here, and long to copy
    const run = copied(this as SimulatedRun, new Map<unknown, unknown>([[this.course, this.course], [this.player, this.player], [this.poles, null]]));
    run.poles = new PoleSimulation(this.course);
    return run;
  }

  /** Steer the arrows already pressed will have built when a new one takes effect. */
  private expected(reaction: number, v: number) {
    const steer = copied(this.steer, new Map()), { state: s, race, course, discipline, pending } = this;
    let next = 0, held = this.input, value = this.applied;
    for (let i = 0; i < Math.round(reaction / FIXED_DT); i++) {
      while (next < pending.length && pending[next].at <= this.t + i * FIXED_DT) held = pending[next++];
      value = steer.apply({ steer: held.key, tuck: false, brake: held.brake, jump: false }, false, "player", s, course, race.nextGate, FIXED_DT, discipline).steer;
    }
    return value;
  }

  step() {
    const { state: s, race, course, discipline, pending } = this;
    const { device, reaction, error, timing = 0, early = 0, loose = 0, assist: level = "simulation", pace = 1, brakesInTurns = false, noBrake = false } = this.player;
    const v = Math.hypot(s.vx, s.vz), t = this.t, keys = device === "keys", edge = this.player.edge ?? "racer";
    s.snowHold = snowHold(this.player.weather ?? "clear");
    this.top = Math.max(this.top, v);
    if (this.tick % 12 === 0) this.speeds.push(v * 3.6);
    if (this.tick % LOOK_TICKS === 0 && device !== "racer") {
      // Where the skier will be when this input takes effect, at the present turn rate.
      const psi = v > 1.5 ? Math.atan2(s.vx, s.vz) : s.heading, was = this.heading;
      const rate = Math.atan2(Math.sin(psi - was), Math.cos(psi - was)) / (LOOK_TICKS * FIXED_DT), ahead = reaction * ANTICIPATION + early;
      this.heading = psi;
      const end = psi + rate * ahead, mean = psi + rate * ahead / 2;
      const seen = v > 3 ? { ...s, x: s.x + v * Math.sin(mean) * ahead, z: s.z + v * Math.cos(mean) * ahead,
        vx: v * Math.sin(end), vz: v * Math.cos(end) } : s;
      const calm = pace * (this.player.margin ?? FOR_A_PLAYER[discipline]), line = raceLineControls(seen, course, race.nextGate, calm);
      this.drift = this.drift * .9 + this.noise.next() * error * .44;
      const aim = Math.max(-1, Math.min(1, line.steer + this.drift)), before = this.key;
      if (keys && edge === "racer") {
        // Holds the arrow for as long as the line turns.
        const side = Math.sign(aim);
        this.key = Math.abs(aim) > (before === side ? RELEASE : PRESS) ? side : 0;
        if (this.key !== before && timing) this.late = this.noise.next() * timing;
      } else if (keys) {
        // Taps it, reckoning with the steer the arrows already pressed will give.
        const wanted = analogSteer(aim, v), steer = this.expected(reaction, v);
        if (Math.abs(wanted) < TOLERANCE) this.key = 0;
        else if (Math.sign(wanted) !== Math.sign(steer) || Math.abs(steer) < Math.abs(wanted) - TOLERANCE) this.key = Math.sign(wanted);
        else if (Math.abs(steer) > Math.abs(wanted) + TOLERANCE) this.key = 0;
      }
      const brake = noBrake ? false : !brakesInTurns ? !!line.brake
        : v > plannedSpeed(course, seen, calm) * (1 + (brakesInTurns === true ? 0 : brakesInTurns)) + .3;
      const tuck = !line.brake && Math.abs(analogSteer(aim, v)) < TOLERANCE && !!line.tuck;
      if (!tuck) this.upright = t;
      pending.push({ at: t + Math.max(.03, reaction + this.late + this.noise.next() * .015), key: this.key, aim, brake, tuck: tuck && t - this.upright >= loose });
    }
    while (pending.length && pending[0].at <= t) this.input = pending.shift()!;
    const { input } = this;
    let c = this.steer.apply({ steer: keys ? input.key : analogAxis(input.aim, v), tuck: input.tuck, brake: input.brake, jump: false },
      !keys, edge, s, course, race.nextGate, FIXED_DT, discipline);
    if (device === "racer") {
      const line = raceLineControls(s, course, race.nextGate);
      c = v > (this.player.limitMS ?? Infinity) ? { ...line, tuck: false, brake: true } : line;
    }
    this.applied = c.steer;
    const snow = sampleSnowSurface(s.x, s.z, course, this.player.weather ?? "clear");
    c = this.assist.apply({ ...c, jump: this.jump }, s, course, race.nextGate, FIXED_DT, level, snow.grip);
    const prev = { ...s };
    stepPhysics(s, { ...c, push: !!c.push || race.launchTime < 2.6 }, EQUIPMENT[discipline], course, FIXED_DT, snow.grip, snow.ice, snow.depth, discipline);
    race.launchTime += FIXED_DT;
    const f = startGateImpulseFraction(discipline, prev.z, s.z, prev.x, s.x);
    if (f !== null) race.openStartGate(f, FIXED_DT);
    this.poles.update(prev, s, FIXED_DT);
    if (this.poles.lastBannerCrash) race.registerBannerCrash(this.poles.lastBannerGate);
    if (this.player.judgeStraddles && this.poles.lastStraddleGate >= 0) race.registerStraddle(this.poles.lastStraddleGate);
    const gate = race.nextGate;
    race.update(prev, s, FIXED_DT, c.tuck);
    if (race.nextGate > gate) {
      const g = course.gates[gate], pole = turningPole(g), h = g.heading ?? 0;
      this.margins[gate] = -(g.turnSide ?? 1) * ((s.x - pole.x) * Math.cos(h) - (s.z - pole.z) * Math.sin(h));
    }
    this.tick++; this.t += FIXED_DT;
  }
}

/** One Super-G run on the course loaded, on the game's pace and clear weather. */
export const playSuperG = (player: Player) => play("SG", player);
/** One run of any discipline on the course loaded, in the same conditions. */
export function play(discipline: Discipline, player: Player) {
  const run = new SimulatedRun(discipline, player);
  while (run.running) run.step();
  const { race } = run;
  /** Numbers of the gates missed, or of the gate where the run ended. */
  const missed = race.gateStatus.flatMap((g, i) => g === "missed" ? [`${i + 1}`] : []);
  if (race.phase !== "finished") missed.push(`end ${race.nextGate + 1}`);
  return { missed, finished: race.phase === "finished", passed: race.gateStatus.filter(g => g === "passed").length, time: race.time, topKmh: run.top * 3.6, speeds: run.speeds };
}
