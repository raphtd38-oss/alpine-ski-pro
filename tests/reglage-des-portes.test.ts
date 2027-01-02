// Sets the gates of a course again. Not a check: it runs only when asked,
//   PARCOURS=SL MINUTES=45 npx vitest run tests/reglage-des-portes.test.ts
// and writes src/game/race-sets/sl.json (or the file SORTIE). It starts from the
// gates of the game, from the course setter with DEPART=traceur, or from
// another table of gates with DEPART=<file>.
//
// Simulated players, most of them without ever braking, ski the course. A gate
// near one they miss, or pass too close to its pole, is moved; the players ski
// that stretch again, and the move stays when they miss less. The FIS rules of
// the setter hold at each move, and the course may not turn less than 95 % of
// what it did at the start (VIRAGES=1: no less at all): a straight course is no
// answer. HASARD=<n> tries other moves. PORTES=17-21 moves only these gates,
// often all of them at once, and judges only the stretch around them; with
// JOUEURS=<n>, n times more players.
import { it } from "vitest";
import { readFileSync, writeFileSync } from "fs";
import { configureMeasuredCourse, courseEdgeDistance, measuredTerrain } from "../src/game/course";
import { gateSpacing } from "../src/game/course-v4";
import { turningPole, turnSide } from "../src/game/gate-geometry";
import { checkGates, setCourse } from "../src/game/course-setter";
import { GATE_SETS } from "../src/game/measured-gate-sets";
import { raceSet, raceSetTable } from "../src/game/race-sets";
import { measuredRacingLine, measuredRacingTargets, startLine } from "../src/game/race-spline";
import { startPose } from "../src/game/start-gate";
import type { Discipline, Gate } from "../src/game/types";
import { crossings } from "./gate-crossings";
import { SimulatedRun, type Player } from "./simulated-player";

const d = process.env.PARCOURS as Discipline | undefined;
/** A pole passed closer than this (m) counts, up to a quarter of a gate. */
const NEAR = { SL: .5, GS: .7, SG: 1, DH: 1.2 };
/** Least distance (m) of the racer's line from the middle of a gate he turns
 * round, on the side of its pole. */
const OWN_SIDE = { SL: .3, GS: .5, SG: .8, DH: 1 };
/** How far from square to a gate the racer's line may cross it (rad): a setter
 * makes his gates face the racers. */
const ASKEW = .42;
/** Moves tried (m). */
const SHIFTS = { SL: [.4, .8, 1.3], GS: [.6, 1.2, 2.2], SG: [1, 2, 4], DH: [1.5, 3, 5] };
/** Players: how many, and how much each one counts. */
const PANEL: [Omit<Player, "seed">, number, number][] = [
  // Arrows held through the turn, the racer dosing the edge: from the skilled
  // player to the one who presses a tenth of a second early or late.
  [{ device: "keys", reaction: .2, error: .05, timing: .05, noBrake: true }, 5, 1],
  [{ device: "keys", reaction: .28, error: .05, timing: .08, noBrake: true }, 5, .8],
  [{ device: "keys", reaction: .35, error: .08, timing: .12, noBrake: true }, 4, .4],
  // Players who always turn too late, or too soon.
  [{ device: "keys", reaction: .25, error: .05, timing: .05, early: -.1, noBrake: true }, 3, .8],
  [{ device: "keys", reaction: .25, error: .05, timing: .05, early: .2, noBrake: true }, 3, .8],
  [{ device: "mouse", reaction: 0, error: 0, noBrake: true }, 1, 3],
  [{ device: "mouse", reaction: .2, error: .05, noBrake: true }, 4, 1],
  [{ device: "keys", reaction: .28, error: .05, timing: .08 }, 2, .6],
  // A careful player, who keeps to three fifths of the racer's pace.
  [{ device: "keys", reaction: .28, error: .05, timing: .08, pace: .6 }, 3, .8],
  // The player's own edge: arrows tapped, or the mouse as it is.
  [{ device: "keys", reaction: .2, error: .05, edge: "player", noBrake: true }, 2, .3],
  [{ device: "mouse", reaction: .2, error: .05, edge: "player", noBrake: true }, 2, .3],
  // The test racer, at racing speed and held back: most course tests use it.
  [{ device: "racer", reaction: 0, error: 0 }, 1, 2],
  [{ device: "racer", reaction: 0, error: 0, limitMS: 22 }, 1, 1],
];

function noise(a: number) {
  return () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

it.skipIf(!d)("sets the gates of a course for players who never brake", async () => {
  (globalThis as { fetch: unknown }).fetch = async (u: URL) => {
    const b = readFileSync(u);
    return { ok: true, arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), json: async () => JSON.parse(b.toString()) };
  };
  const race = d!, c = await configureMeasuredCourse(new URL("../public/terrain/", import.meta.url), race);
  const terrain = measuredTerrain(c)!, spec = GATE_SETS[race], uniform = noise(+(process.env.HASARD ?? 77));
  const from = process.env.DEPART;
  const set = from === "traceur" ? setCourse(terrain, c.corridor, spec)
    : raceSet(race, from ? JSON.parse(readFileSync(from, "utf8")) : undefined);
  /** Gates that may move, and the stretch that judges them. */
  const [low, high] = process.env.PORTES?.split("-").map(Number) ?? [1, set.length - 1], crowd = +(process.env.JOUEURS ?? 1);
  const file = process.env.SORTIE ?? new URL(`../src/game/race-sets/${race.toLowerCase()}.json`, import.meta.url), last = set.length - 1;
  const first = process.env.PORTES ? Math.max(0, low - 4) : 0, until = process.env.PORTES ? Math.min(last, high + 7) : last;
  /** The gates of the course from now on: the racer's line starts at the hut. */
  const stand = (gates: Gate[]) => { c.gates = startLine(gates, startPose(race)); };
  stand(set);
  /** The FIS rules (the pole gap on the map too, not only along the snow), the
   * racer's line on the side of the pole he turns round, nearly square to the
   * gate, and 2.5 m inside the nets. What is broken, or nothing. */
  const broken = (gates: Gate[]) => {
    try { checkGates(gates, terrain, c.corridor, { ...spec, gates: gates.length }); } catch (e) { return String(e); }
    const near = gateSpacing(gates).findIndex((g, i) => i && g.turningPoleDistanceM! < spec.poleGapM[0]), at = crossings(gates, c.length);
    if (near > 0) return `gate ${near} too close on the map`;
    const crooked = gates.findIndex((g, i) => Math.abs(at[i].askew) > ASKEW || g.turning && at[i].own < OWN_SIDE[race]);
    if (crooked >= 0) return `gate ${crooked} crossed at ${(at[crooked].askew * 57.3).toFixed(1)}°, ${at[crooked].own.toFixed(2)} m on its side`;
    const edge = measuredRacingLine(gates, c.length).samples.find((p, i) => !(i % 4) && p.z >= gates[0].z && courseEdgeDistance(p.x, p.z, c) >= -2.5);
    return edge ? `line near the net at z ${edge.z.toFixed(0)}` : "";
  };
  /** Mean turn of the racer's targets from gate to gate (rad). */
  const turning = (gates: Gate[]) => {
    const t = measuredRacingTargets(gates.map(g => ({ ...g })), terrain.finishZ);
    let sum = 0;
    for (let i = 1; i <= gates.length; i++) {
      const a = Math.atan2(t[i].x - t[i - 1].x, t[i].z - t[i - 1].z), b = Math.atan2(t[i + 1].x - t[i].x, t[i + 1].z - t[i].z);
      sum += Math.abs(Math.atan2(Math.sin(b - a), Math.cos(b - a)));
    }
    return sum / gates.length;
  };
  type Entry = { player: Player; weight: number; end: SimulatedRun; at: Map<number, SimulatedRun> };
  /** What a run lost between two gates: gates missed, a fall, poles passed too close. */
  const lost = (e: { player: Player; weight: number }, run: SimulatedRun, a: number, b: number) => {
    let sum = 0;
    for (let i = a; i <= Math.min(b, last); i++) {
      if (run.race.gateStatus[i] === "missed") sum++;
      else if (run.margins[i] !== undefined) sum += .25 * Math.min(1, Math.max(0, 1 - run.margins[i] / NEAR[race])) ** 2;
    }
    if (!run.running && run.race.phase !== "finished" && run.race.nextGate >= a && run.race.nextGate <= b) sum += 4;
    return sum * e.weight;
  };
  /** Skis from a gate on (0: from the start), keeping the run at every gate. */
  const ski = (e: Omit<Entry, "end"> & { end?: SimulatedRun }, from: number): Entry => {
    const saved = from ? e.at.get(from) : undefined;
    if (from && !saved) return e as Entry; // ended before
    const run = saved?.copy() ?? new SimulatedRun(race, e.player), at = new Map([...e.at].filter(([k]) => k <= from));
    for (let gate = run.race.nextGate; run.running && run.race.nextGate <= until;) {
      run.step();
      if (run.race.nextGate > gate && run.running) at.set(gate = run.race.nextGate, run.copy());
    }
    return { player: e.player, weight: e.weight, end: run, at };
  };
  const invite = (seed: number) => PANEL.flatMap(([player, n, weight]) =>
    Array.from({ length: n * (player.error ? crowd : 1) }, (_, i) => ski({ player: { ...player, seed: seed + i }, weight: player.error ? weight / crowd : weight, at: new Map() }, 0)));
  const total = (list: Entry[]) => list.reduce((sum, e) => sum + lost(e, e.end, first, until), 0);
  const report = (what: string, list: Entry[]) => console.log(`${race} ${what}: lost ${total(list).toFixed(1)}, turn ${(turning(c.gates) * 57.3).toFixed(1)} deg, clean ${
    PANEL.map(([p]) => { const runs = list.filter(e => (Object.keys({ ...p, ...e.player }) as (keyof Player)[]).every(k => k === "seed" || e.player[k] === p[k as "device"]));
      return `${runs.filter(e => e.end.race.gateStatus.every((g, i) => g === "passed" || i < first || i > until)).length}/${runs.length}`; }).join(" ")}`);

  let seed = 100, players = invite(seed), best = total(players), kept = 0;
  const least = turning(c.gates) * +(process.env.VIRAGES ?? .95), end = Date.now() + +(process.env.MINUTES ?? 45) * 60000;
  report(`start${broken(c.gates) && `, against the rules (${broken(c.gates)})`}`, players);
  while (Date.now() < end) {
    // A gate at or just before one that costs, the costly ones more often.
    const cost = set.map((_, i) => i < first || i > until ? 0 : players.reduce((sum, e) => sum + lost(e, e.end, i, i), 0));
    let pick = uniform() * cost.reduce((a, b) => a + b, 0), worst = 0;
    while (worst < last && (pick -= cost[worst]) > 0) worst++;
    const j = Math.max(low, Math.min(high, worst + 1 - Math.floor(uniform() * 4)));
    const shift = SHIFTS[race][Math.floor(uniform() * 3)] * (uniform() < .5 ? -1 : 1), kind = uniform();
    const along = kind > .85, pair = kind < .25, was = c.gates, whole = !!process.env.PORTES && uniform() < .6;
    stand(was.map((g, i) => {
      if (whole) {
        if (i < low || i > high) return { ...g };
        const side = (uniform() + uniform() - 1) * SHIFTS[race][1] * 1.5, down = (uniform() + uniform() - 1) * SHIFTS[race][1];
        return { ...g, x: g.x + side * Math.cos(g.heading ?? 0) + down * Math.sin(g.heading ?? 0), z: g.z - side * Math.sin(g.heading ?? 0) + down * Math.cos(g.heading ?? 0) };
      }
      if (i !== j && !(pair && i === j + 1 && i <= high)) return { ...g };
      const sin = Math.sin(g.heading ?? 0), cos = Math.cos(g.heading ?? 0);
      return along ? { ...g, x: g.x + shift * sin, z: g.z + shift * cos } : { ...g, x: g.x + shift * cos, z: g.z - shift * sin };
    }));
    // The gates moved, and the ones next to them, face the racer again.
    const at = crossings(c.gates, c.length);
    stand(c.gates.map((g, i) => {
      if (g.vertical || i < low || i > high || !(whole || Math.abs(i - j) < 3) || Math.abs(at[i].askew) < ASKEW / 3) return g;
      const pole = turningPole(g), heading = (g.heading ?? 0) + at[i].askew, half = turnSide(g) * g.width / 2;
      return { ...g, heading, x: pole.x - half * Math.cos(heading), z: pole.z + half * Math.sin(heading) };
    }));
    if (broken(c.gates) || turning(c.gates) < least) { c.gates = was; continue; }
    // The stretch around it first, the players in trouble there first.
    const a = whole ? first : Math.max(0, j - 4), b = whole ? until : Math.min(until, j + 7), before = players.reduce((sum, e) => sum + lost(e, e.end, a, b), 0);
    let after = 0;
    for (const e of [...players].sort((p, q) => lost(q, q.end, a, b) - lost(p, p.end, a, b))) {
      const run = a ? e.at.get(a)?.copy() : new SimulatedRun(race, e.player);
      if (!run) { after += lost(e, e.end, a, b); continue; }
      while (run.running && run.race.nextGate <= b) run.step();
      after += lost(e, run, a, b);
      if (after >= before) break;
    }
    if (after > before - .15) { c.gates = was; continue; }
    const next = players.map(e => ski(e, a)), sum = total(next);
    if (sum >= best) { c.gates = was; continue; }
    players = next; best = sum; kept++;
    writeFileSync(file, raceSetTable(c.gates));
    // Other players from time to time: the set must not suit only these.
    if (best < 1 || kept % 12 === 0) { players = invite(seed += 50); best = total(players); report(`${kept} moves`, players); }
  }
  writeFileSync(file, raceSetTable(c.gates));
  report("end", invite(5000));
}, 3 * 3600000);
