import type { Course, Discipline, Weather } from "./types";
import { CIRCUITS, type Circuit } from "./circuits";
import { RIVAL_TIMES } from "./rival-times";

/**
 * The racers to beat. They are invented, names included; their times are not:
 * each one is a simulated skier who ran the course on the game physics, with
 * their own reaction time, precision and daring (tests/adversaires.test.ts).
 * docs/ADVERSAIRES.md.
 */

/** Strongest first. The number is how many places the racer loses in downhill
 * and, by half, gains in slalom: technicians are above zero, speed skiers
 * below. */
const ROSTER: readonly (readonly [name: string, nation: string, technique: number])[] = [
  ["FIRNBACHER", "AUT", 1],
  ["SNEDAL", "NOR", -2],
  ["GRATWILER", "SUI", 3],
  ["VALBRUN", "FRA", 6],
  ["CIMARELLI", "ITA", -6],
  ["ISBREKK", "NOR", 5],
  ["FELSENMATT", "SUI", -5],
  ["KESSELRIED", "AUT", -3],
  ["NORRHAGE", "SWE", 7],
  ["EISWALDER", "GER", 2],
  ["ROCCAFONDA", "ITA", 4],
  ["COMBAVERT", "FRA", -4],
  ["TANNWALDER", "AUT", 6],
  ["PLANINEK", "SLO", 2],
  ["RIDGEFIELD", "USA", -5],
  ["LUMIVAARA", "FIN", 7],
  ["STEINALP", "SUI", -6],
  ["NORTHCOTE", "CAN", -3],
  ["MONTFERRAL", "FRA", 5],
  ["BERGHOLT", "GER", -1],
  ["FJELLRYGG", "NOR", -7],
  ["VENTASSO", "ITA", 3],
  ["GLETSCHMANN", "SUI", 1],
  ["ZIMOREK", "CZE", 4],
  ["HOCHRAIN", "AUT", 0],
  ["NEVADELL", "AND", -2],
  ["YUKIMORI", "JPN", 6],
  ["PRAVALLON", "FRA", -1],
  ["FALLBROOK", "USA", 2],
  ["ALPSTETT", "SUI", -4],
  ["SKALNIAK", "POL", 3],
  ["ROCHEBLANCHE", "FRA", 1],
  ["MONTEVALLE", "ITA", -5],
  ["SILVERHEIM", "SWE", 4],
  ["BRENNSTAD", "NOR", -2],
  ["ALTHÜTTER", "AUT", 2],
  ["CIMADORO", "ITA", 5],
  ["BIRKENFELS", "GER", -3],
  ["GLACEY", "CAN", 1],
  ["LEDINSKI", "SLO", 3],
  ["PICMAURIN", "FRA", -2],
  ["KUOPPAVAARA", "FIN", 2],
  ["RAVENSCAR", "GBR", -4],
  ["MONTSEGURA", "ESP", 4],
  ["WINTERHAG", "SUI", 0],
  ["HVIDBERG", "DEN", 1],
  ["TATRANSKI", "SVK", 2],
  ["STONEHAVEN", "USA", -3],
  ["PRALOGNIER", "FRA", 3],
  ["VALFREDDA", "ITA", -1],
  ["ALMWIESER", "AUT", 2],
  ["MOORGATE", "GBR", 0],
];

/** Racers down the course before the player, who wears the next number. */
export const STARTERS = 26;
export const PODIUM = 3;

/** Place of a racer in the order of strength of one discipline, 0 to 51. */
export function strength(index: number, discipline: Discipline): number {
  const share = { SL: .5, GS: .5, SG: -.5, DH: -1 }[discipline];
  return Math.max(0, Math.min(ROSTER.length - 1, index - ROSTER[index][2] * share));
}

export interface Rival {
  bib: number;
  name: string;
  nation: string;
  /** Race time at each gate (s), up to the last one passed. */
  gates: readonly number[];
  /** Finish time (s); none for a racer who did not finish. */
  time?: number;
}
type Finisher = Rival & { time: number };
/** One line of the result list. */
export interface Place { rank: number; bib: number; name: string; nation: string; time: number; player: boolean }
/** How a racer stands at a gate or at the finish, as if they had all started
 * together. Seconds are above zero for a racer who trails. */
export interface Chase {
  rank: number;
  /** Closest racer ahead, or behind for the first. */
  name: string;
  gap: number;
  /** Seconds to the best time of the others. */
  lead: number;
}

/** Official times are cut to the hundredth, and equal times share a rank. */
const hundredths = (t: number) => Math.floor(t * 100 + 1e-6);
/** Seconds between two official times. */
export const officialGap = (time: number, reference: number) => (hundredths(time) - hundredths(reference)) / 100;
export const ordinal = (rank: number) => rank === 1 ? "1er" : `${rank}e`;

/** Two base-36 digits per gate: hundredths since the gate before. */
function decode(code: string, pace: number): number[] {
  let sum = 0;
  return (code.match(/../g) ?? []).map(pair => (sum += parseInt(pair, 36)) * pace / 100);
}

/** The start list of one circuit in one discipline, on the snow of the day. */
export class Field {
  /** In start order, numbers 1 to 26. */
  readonly racers: readonly Rival[];
  /** Those who finished, fastest first. */
  readonly ranked: readonly Finisher[];
  constructor(readonly discipline: Discipline, readonly circuit: Circuit, weather: Weather = "clear") {
    const { from } = CIRCUITS[circuit], { gates, racers } = RIVAL_TIMES[discipline];
    const pace = weather === "snow" ? RIVAL_TIMES[discipline].snow : 1;
    // Start order: drawn once for each discipline and circuit.
    const drawn = Array.from({ length: STARTERS }, (_, i) => from + i)
      .sort((a, b) => draw(a, discipline, circuit) - draw(b, discipline, circuit));
    this.racers = drawn.map((index, i) => {
      const [name, nation] = ROSTER[index], times = decode(racers[index], pace);
      return { bib: i + 1, name, nation, gates: times.slice(0, gates), time: times[gates] };
    });
    this.ranked = this.racers.filter((r): r is Finisher => r.time !== undefined).sort((a, b) => a.time - b.time);
  }
  get name() { return CIRCUITS[this.circuit].name; }
  get leader() { return this.ranked[0]; }

  /** Standing of a racer who passes this gate after `time`. */
  chase(gate: number, time: number): Chase { return this.compare(time, r => r.gates[gate]); }
  /** Standing of a racer who finishes in `time`. */
  finish(time: number): Chase { return this.compare(time, r => r.time); }
  private compare(time: number, timeOf: (r: Rival) => number | undefined): Chase {
    const others = this.racers.filter(r => timeOf(r) !== undefined)
      .map(r => ({ name: r.name, gap: officialGap(time, timeOf(r)!) })).sort((a, b) => a.gap - b.gap);
    const ahead = others.filter(r => r.gap > 0), fastest = others.at(-1)!;
    return { rank: 1 + ahead.length, ...(ahead[0] ?? fastest), lead: fastest.gap };
  }

  /** The result list with the player in it. */
  standing(time: number, name: string, nation = "", bib = STARTERS + 1): Place[] {
    const player = { bib, name, nation, time, player: true };
    const all = [player, ...this.ranked.map(({ bib, name, nation, time }) => ({ bib, name, nation, time, player: false }))]
      .sort((a, b) => hundredths(a.time) - hundredths(b.time));
    return all.map(r => ({ ...r, rank: 1 + all.filter(o => officialGap(r.time, o.time) > 0).length }));
  }
}

/** Lines of a result list worth showing: the podium and the ones around the
 * player, or the best ones when the player has no time. */
export function excerpt(places: readonly Place[], lines: number): Place[] {
  const at = places.findIndex(p => p.player), room = lines - PODIUM;
  if (places[at].time === Infinity) return [...places.slice(0, lines - 1), places[at]];
  const from = Math.max(PODIUM, Math.min(places.length - room, at - Math.floor(room / 2)));
  return [...places.slice(0, PODIUM), ...places.slice(from, from + room)];
}

/** The racers to beat on this course, unless it is not the one they ran. */
export function startList(course: Course<Discipline>, circuit: Circuit, weather?: Weather): Field | undefined {
  return course.site && course.gates.length === RIVAL_TIMES[course.id].gates ? new Field(course.id, circuit, weather) : undefined;
}

function draw(index: number, discipline: string, circuit: number): number {
  let h = 2166136261 ^ circuit;
  for (const c of `${discipline}${ROSTER[index][0]}`) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return (h ^ (h >>> 13)) >>> 0;
}
export const ROSTER_SIZE = ROSTER.length;
