import { normalizeGamePace, type GamePace } from "./game-pace";
import { normalizeSetup, type SkiSetup } from "./ski-setup";
import { hundredths } from "./timing";
import type { Discipline, Result, Weather } from "./types";

export type RunConfiguration = { setup: SkiSetup; weather: Weather; pace: GamePace };

export function configurationAtStart(settings: {
  equipment: Discipline;
  setups?: Partial<Record<Discipline, SkiSetup>>;
  weather: Weather;
  pace?: GamePace;
}): RunConfiguration {
  const { equipment, setups, weather, pace } = settings;
  return { setup: normalizeSetup(equipment, setups?.[equipment]), weather, pace: normalizeGamePace(pace) };
}

// Never infer an old record's settings from the skis currently in the workshop.
function readConfiguration(r: Result): RunConfiguration | undefined {
  const c = r.configuration;
  if (!c?.setup || r.equipment !== r.course || !["clear", "overcast", "snow"].includes(c.weather) ||
      normalizeGamePace(c.pace) !== c.pace) return;
  const setup = normalizeSetup(r.equipment, c.setup);
  if (!Object.entries(setup).every(([key, value]) => c.setup[key as keyof SkiSetup] === value)) return;
  return { setup, weather: c.weather, pace: c.pace };
}

function validSplits(r: Result): boolean {
  return Array.isArray(r.splits) && r.splits.every((s, i) =>
    Number.isFinite(s) && s > (i ? r.splits[i - 1] : 0) && s < r.time);
}

/** One ranking for both menus. Invalid optional details must not erase a time. */
export function readRecords(rows: unknown, course: Discipline): Result[] {
  if (!Array.isArray(rows)) return [];
  return rows
    .filter((r): r is Result => r?.valid === true && r.course === course &&
      ["SL", "GS", "SG", "DH"].includes(r.equipment) && typeof r.date === "string" &&
      Number.isFinite(r.time) && r.time > 0 && Array.isArray(r.splits))
    .sort((a, b) => a.time - b.time)
    .slice(0, 10)
    .map(r => ({
      ...r,
      splits: validSplits(r) ? r.splits : [],
      configuration: readConfiguration(r),
    }));
}

export interface Sector {
  /** Replay position in unrounded race seconds. */
  start: number;
  /** Displayed duration and difference in hundredths. */
  duration: number;
  delta?: number;
}

/** Splits are cumulative. Subtract the displayed crossing times, so sector
 * differences add up to the exact difference between the two displayed runs. */
export function compareSectors(run: Result, reference?: Result): Sector[] {
  if (!run.valid || !run.splits.length || !validSplits(run)) return [];
  const ref = reference?.valid && reference.course === run.course &&
    reference.splits.length === run.splits.length && validSplits(reference)
    ? [...reference.splits, reference.time] : undefined;
  return [...run.splits, run.time].map((end, i) => {
    const start = i ? run.splits[i - 1] : 0;
    const duration = hundredths(end) - hundredths(start);
    const delta = ref ? duration - (hundredths(ref[i]) - hundredths(i ? ref[i - 1] : 0)) : undefined;
    return { start, duration, delta };
  });
}

/** An estimate from comparable local runs only, never persisted as a result. */
export function bestSectors(records: Result[], run: Result): number[] {
  const best = compareSectors(run).map(s => s.duration);
  for (const r of records) {
    if (r.course !== run.course || r.splits.length !== run.splits.length) continue;
    compareSectors(r).forEach(({ duration }, i) => { best[i] = Math.min(best[i], duration); });
  }
  return best;
}
