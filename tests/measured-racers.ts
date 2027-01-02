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

/** Hips of the same racers, same table (deg, 180 is standing up): the most open
 * outside one of a turn, the most closed inside one, with their standard
 * deviations, and both as the edges change, worked out like the knees. Their
 * angles are filtered at 1 Hz. */
export const MEASURED_HIPS: Record<Discipline, { change: number; outside: number; inside: number; sd: [number, number] }> = {
  SL: { change: 107, outside: 126, inside: 93, sd: [15, 21] },
  GS: { change: 112, outside: 128, inside: 90, sd: [18, 18] },
  SG: { change: 89, outside: 106, inside: 70, sd: [9, 6] },
  DH: { change: 80, outside: 89, inside: 66, sd: [6, 3] },
};

/** Bend of the back of racers on snow, chest against pelvis, by inertial units on
 * the breastbone and on the sacrum (deg, with its standard deviation): mean of
 * the turn, most, and mean from 51 to 84 % of the turn, where the snow pushes
 * the hardest. Giant slalom: seven racers of the European Cup, 224 turns on
 * skis of 50 mm, Spörri, Kröll, Fasel, Aminian and Müller (2018), Standing Height
 * as a Prevention Measure for Overuse Injuries of the Back in Alpine Ski Racing,
 * doi 10.1177/2325967117747843 (PMC5761919). Slalom: the same authors (2016),
 * Course Setting as a Prevention Measure for Overuse Injuries of the Back in
 * Alpine Ski Racing, doi 10.1177/2325967116630719 (PMC4772347), where the most is
 * that of the loaded part of the turn. Nothing measured was found for the
 * super-G, the downhill and the tuck. */
export const MEASURED_BACK = {
  SL: { forward: { most: [12.7, 9.0], loaded: [10.6, 8.4] }, aside: { most: [8.7, 2.0], loaded: [5.9, 2.5] } },
  GS: { forward: { mean: [26.9, 11.1], most: [39.7, 15.3], loaded: [35.0, 13.6] }, aside: { most: [15.0, 5.5], loaded: [12.1, 4.2] } },
} as const;

/* Share of a World Cup race spent turning and tucked: Gilgien, Kröll, Spörri,
 * Crivelli and Müller (2018), Application of dGNSS in Alpine Ski Racing: Basis
 * for Evaluating Physical Demands and Safety, Frontiers in Physiology 9:145,
 * doi 10.3389/fphys.2018.00145 (PMC5845727), table 2. Turning: the centre of
 * mass on a radius under 125 m. Tucked: straighter than that, with the antenna
 * on the helmet lower than 60 % of the body plus 6 cm. */
export const MEASURED_TUCK = {
  GS: { turning: .928, tucked: .018 },
  SG: { turning: .794, tucked: .162 },
  DH: { turning: .548, tucked: .368 },
} as const;
/** That height for the racer of the game, 1.82 m tall, less 3 cm of antenna (m). */
export const TUCKED_UNDER = .6 * 1.82 + .06 - .03;
