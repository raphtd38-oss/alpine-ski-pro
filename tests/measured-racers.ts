import type { Discipline } from "../src/game/types";

/* Knees of twenty racers of the French national team, measured on snow with
 * electrogoniometers over 253 runs (deg, 180 is a straight leg): Alhammoud,
 * Hansen, Meyer, Hautier and Morel (2020), On-Field Ski Kinematic According to
 * Leg and Discipline in Elite Alpine Skiers, Frontiers in Sports and Active
 * Living, doi 10.3389/fspor.2020.00056 (PMC7739787), table 2. `outside` is the
 * longest outside leg of a turn, `inside` the most folded inside one. `change`,
 * both legs as the edges change, is worked out from the same table: the
 * extreme of each leg less its mean angular velocity times the time it takes,
 * mean of both legs and of both phases. Standard deviations: 8 to 17. */
export const MEASURED_KNEES: Record<Discipline, { change: number; outside: number; inside: number }> = {
  SL: { change: 93, outside: 129, inside: 67 },
  GS: { change: 102, outside: 132, inside: 64 },
  SG: { change: 98, outside: 127, inside: 60 },
  DH: { change: 95, outside: 128, inside: 58 },
};
