import type { Discipline } from "./types";
import type { SetterSpec } from "./course-setter";
import { SUPER_G_GLIDE } from "./setter-line";
import { turnLoss } from "./turn-loss";

/** How each discipline is set on its measured site (course-setter.ts).
 * These specs give the start; the gates of the game are the tables of
 * race-sets.ts, where players who never brake then had gates moved
 * (docs/VIRAGES_SANS_FREIN.md). Every distance and width comes from the FIS
 * International Competition Rules (ICR), edition of 17 November 2026:
 *
 * - SL, ICR 801.2.3: gates 4-6 m wide; 6-13 m between turning poles; a
 *   delayed gate 13-18 m from turning pole to turning pole. ICR 801.2.4:
 *   30-35 % of the vertical drop +/- 3 direction changes. ICR 804: set as
 *   Single Pole Slalom, as in the World Cup: only the turning pole, except
 *   at the first and last gates and at delayed gates (804.2).
 *   Not kept: the three hairpins and one to three vertical combinations of
 *   ICR 803.2. On about fifty slaloms set with them, players who never brake
 *   missed them on nearly every run; the owner asked for a slalom that can be
 *   skied that way. The setter can still place them (`combos`).
 * - GS, ICR 901.2.3: gates 4-8 m wide, at least 10 m between the nearest
 *   turning poles. ICR 903.1.3: long, medium and short turns, full width.
 *   Two full gates everywhere: Single Gate GS (ICR 904) is permitted only in
 *   FIS-level races (904.1), not in the World Cup.
 * - SG, ICR 1001.3.3: open gates 6-8 m, vertical gates 8-12 m. ICR
 *   1001.3.4 / 1003.1.1: at least 25 m between turning poles, 15 m for a
 *   delayed gate. ICR 1003.1.2: long and medium turns, not only down the
 *   fall line.
 * - DH, ICR 701.3.3: gates at least 8 m wide. ICR 703.1: set to delineate
 *   the racing line, speed controlled before difficult jumps.
 *
 * The exact 2026 gate positions are not published; these sets are placed by
 * the method of course-setter.ts on the measured terrain. The load of each
 * turn (aMaxG) stays below what the simulated skis hold at full steer (about
 * 1.77 g, steer-response-table.ts), less the pull of the side slope
 * (deversLoad) and the lighter press of the skis on a steep pitch
 * (pitchLoad).
 *
 * Counts, with those of the 2026 race on the same piste:
 * - SL (Schladming, Planai, 28 Jan 2026, codex 0012; 64 gates, 62 changes):
 *   61 gates, 59 direction changes over 214 m (28 %).
 * - GS (Adelboden, Chuenisbärgli, 10 Jan 2026; 53 gates, 51 changes): 49
 *   gates, 47 direction changes over 420 m (11 %).
 * - SG (Cortina, Olympia delle Tofane, 12 Feb 2026, codex 5183; 43 gates, 39
 *   changes): 41 gates, 38 direction changes.
 * - DH (Wengen, Lauberhorn): 22 gates for the game section, which starts at
 *   1814 m, below the long traverse under the Hundschopf
 *   (docs/DEPART_DESCENTE.md).
 */
export const PLANAI_SL_SPEC: SetterSpec = Object.freeze({
  label: "Planai SL", discipline: "SL" as const,
  gates: 61, directionChanges: 59,
  firstGateM: 9, lastGateBeforeFinishM: 11,
  openWidthM: [4.4, 5.6] as [number, number], verticalWidthM: [5.3, 5.9] as [number, number],
  poleGapM: [6, 13] as [number, number], delayGapM: [13, 18] as [number, number], comboGapM: [.75, 1] as [number, number],
  rhythm: { kind: "distance" as const, short: 7.4, medium: 8.8, long: 10.4 },
  swing: { short: 1.9, medium: 2.4, long: 2.9 }, minSwingM: 1.2,
  sectionGates: [4, 8] as [number, number],
  turnSpeedMS: 11.5, aMaxG: 1.4, deversLoad: 1, pitchLoad: true, minRadiusM: 5.5,
  combos: [{ kind: "delay" as const, size: 1, at: [.4, .6] as [number, number] }],
  netClearanceM: 3, traverseShare: .45, traverseWavelengthM: 220, deversShiftM: 1.5,
  approachWeight: 0, schussGrade: .9, schussSwingM: 2,
  glide: { mu: .22, cda: .55, vMax: 13 }, lineSigmaM: 20, lineInsetM: 8, seed: 2,
  // World Cup slaloms are set as Single Pole Slalom (ICR 804).
  singlePole: true,
});

export const ADELBODEN_GS_SPEC: SetterSpec = Object.freeze({
  label: "Adelboden GS", discipline: "GS" as const,
  gates: 49, directionChanges: 47,
  firstGateM: 22, lastGateBeforeFinishM: 24,
  openWidthM: [5, 7.5] as [number, number],
  poleGapM: [10, Infinity] as [number, number], delayGapM: [18, 26] as [number, number],
  rhythm: { kind: "distance" as const, short: 17, medium: 22.5, long: 29 },
  swing: { short: 4, medium: 6.3, long: 8.6 }, minSwingM: 2.5,
  sectionGates: [3, 6] as [number, number],
  turnSpeedMS: 16.5, aMaxG: 1.4, deversLoad: 1, pitchLoad: true, minRadiusM: 12.7,
  combos: [{ kind: "delay" as const, size: 1, at: [.35, .65] as [number, number] }],
  netClearanceM: 4, traverseShare: .5, traverseWavelengthM: 320, deversShiftM: 2.5,
  approachWeight: .5, schussGrade: .75, schussSwingM: 3,
  glide: { mu: .14, cda: .45, vMax: 24 }, lineSigmaM: 30, lineInsetM: 10, seed: 5,
});

export const CORTINA_SG_SPEC: SetterSpec = Object.freeze({
  label: "Cortina SG", discipline: "SG" as const,
  gates: 41, directionChanges: 38,
  firstGateM: 52, lastGateBeforeFinishM: 36,
  openWidthM: [6.2, 7.8] as [number, number], verticalWidthM: [8, 12] as [number, number],
  // ICR 1003.1.1 allows a delayed gate from 15 m; this set keeps 25 m
  // between all poles of successive gates, as everywhere else on it. The
  // delayed gate stands in the piste's 46° bend: 39 m let the racer carve it
  // at the course's radius instead of a 26 m one (docs/JALON1_PORTES.md).
  poleGapM: [25, Infinity] as [number, number], delayGapM: [36, 44] as [number, number], minStepM: 30,
  rhythm: { kind: "time" as const, short: 1.45, medium: 1.85, long: 2.35 },
  swing: { short: 5.9, medium: 8.4, long: 11 }, minSwingM: 2.5,
  sectionGates: [2, 4] as [number, number],
  // 1.2 g is about two thirds of what the game's Super-G skis hold at full
  // steer (1.77 g, steer-response-table.ts): the rest is the player's margin.
  turnSpeedMS: 20, aMaxG: 1.2, deversLoad: 1, landingSwingM: 2, minRadiusM: 19,
  combos: [
    { kind: "glide" as const, size: 1, at: [.08, .3] as [number, number] },
    { kind: "delay" as const, size: 1, at: [.3, .6] as [number, number] },
  ],
  netClearanceM: 5, traverseShare: .2, traverseWavelengthM: 700, deversShiftM: 2,
  approachWeight: .55, schussGrade: .5, schussSwingM: 2,
  glide: SUPER_G_GLIDE, lineSigmaM: 50, lineInsetM: 12, seed: 7,
});

export const WENGEN_DH_SPEC: SetterSpec = Object.freeze({
  label: "Wengen DH", discipline: "DH" as const,
  gates: 22, directionChanges: 18,
  firstGateM: 60, lastGateBeforeFinishM: 40,
  openWidthM: [8.5, 11.5] as [number, number],
  poleGapM: [30, Infinity] as [number, number],
  rhythm: { kind: "time" as const, short: 2, medium: 2.8, long: 3.6 },
  swing: { short: 3.5, medium: 4.5, long: 6 }, minSwingM: 1.5,
  sectionGates: [1, 3] as [number, number],
  turnSpeedMS: 33, aMaxG: 1.3, deversLoad: 1, pitchLoad: true, landingSwingM: 2, wallShiftM: 7, minRadiusM: 21,
  combos: [
    { kind: "glide" as const, size: 1, at: [.1, .35] as [number, number] },
    { kind: "glide" as const, size: 1, at: [.4, .65] as [number, number] },
    { kind: "glide" as const, size: 1, at: [.7, .92] as [number, number] },
  ],
  netClearanceM: 6, traverseShare: .1, traverseWavelengthM: 900, deversShiftM: 1.5,
  approachWeight: .75, schussGrade: .45, schussSwingM: 1.5,
  glide: { mu: .06, cda: .3, vMax: 38 }, lineSigmaM: 60, lineInsetM: 14, seed: 2026_01_21,
});

export const GATE_SETS: Readonly<Record<Discipline, SetterSpec>> = Object.freeze({
  SG: CORTINA_SG_SPEC, SL: PLANAI_SL_SPEC, GS: ADELBODEN_GS_SPEC, DH: WENGEN_DH_SPEC,
});

/** Skier who never brakes, for whom the open gates are balanced (`freeRun` in
 * course-setter.ts). Lengths, sidecut radii, drag and mass are those of the
 * game's skis and racers; the loads leave a player about half of what the
 * skis hold at full steer (steer-response-table.ts). */
export const UNBRAKED: Readonly<Record<Discipline, NonNullable<SetterSpec["freeRun"]>>> = Object.freeze({
  SL: { loss: turnLoss(1.65, 12.5), cda: .42, massKg: 88, loadG: 1, turnRad: .75, roundM: 12 },
  GS: { loss: turnLoss(1.93, 30), cda: .37, massKg: 88, loadG: 1.1, turnRad: 1, roundM: 22 },
  SG: { loss: turnLoss(2.12, 46), cda: .30, massKg: 88, loadG: 1.15, turnRad: 1.2, roundM: 34 },
  DH: { loss: turnLoss(2.18, 50), cda: .28, massKg: 88, loadG: .6, turnRad: .45, roundM: 60 },
});
