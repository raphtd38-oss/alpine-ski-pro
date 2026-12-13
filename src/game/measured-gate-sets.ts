import type { Discipline } from "./types";
import { CORTINA_SG_SPEC, type GateSetSpec } from "./cortina-superg-set";

/** Gate sets of the four measured courses, placed by buildGateSet on the
 * real terrain. Counts come from the reference races (see
 * docs/CARTES_MESUREES.md); geometry from the FIS International Competition
 * Rules (ICR, Nov 2026, arts 801.2.2-801.2.4 and the discipline sections):
 *
 * - SL (Schladming, Planai, 28 Jan 2026, codex 0012): 64 gates, 62 direction
 *   changes over 214 m (29 %; FIS 30-35 % +/- 3). Gates 4-6 m wide, 6-13 m
 *   between turning poles. Single bare poles, no panels.
 * - GS (Adelboden, Chuenisbärgli, 10 Jan 2026): 53 gates, 51 direction
 *   changes over 420 m (12.1 %; FIS 11-15 %). Panel gates 4-8 m wide, at
 *   least 10 m between turning poles.
 * - DH (Wengen, Lauberhorn, 17 Jan 2026, start lowered to the Hundschopf):
 *   wide panel gates (at least 8 m) that mostly guide the line; the game
 *   section starts at the foot of the Hundschopf (see the doc).
 *
 * The lateral budgets are those the CURRENT physics holds with the race-line
 * test driver (measured in tests/measured-courses.test.ts), not World Cup
 * values: a real SL turn reaches 2.5-3 g, which needs milestone 3.
 */
export const PLANAI_SL_SPEC: GateSetSpec = Object.freeze({
  label: "Planai SL", gateKind: "slalom" as const,
  gates: 64, directionChanges: 62,
  firstGateM: 9, lastGateBeforeFinishM: 11,
  widthM: 5, widthJitterM: .4,
  apexAccelerationMS2: 14, apexFastFromMS: 10, apexFastSlope: .5, apexMinMS2: 9,
  minAmplitudeM: 1.9, maxAmplitudeM: 3.2,
  schussGrade: .9, schussAmplitudeM: 2,
  netClearanceM: 3,
  minTurningPoleGapM: 6, minStationGapM: 1,
  spacingFloorMS: 9,
  glide: { mu: .22, cda: .55, vMax: 13 },
  lineSigmaM: 20, lineInsetM: 8,
});

export const ADELBODEN_GS_SPEC: GateSetSpec = Object.freeze({
  label: "Adelboden GS", gateKind: "speed" as const,
  gates: 53, directionChanges: 51,
  firstGateM: 22, lastGateBeforeFinishM: 24,
  widthM: 6, widthJitterM: .6,
  apexAccelerationMS2: 7, apexFastFromMS: 20, apexFastSlope: .3, apexMinMS2: 5,
  minAmplitudeM: 1.8, maxAmplitudeM: 4.5,
  schussGrade: .7, schussAmplitudeM: 3,
  netClearanceM: 4,
  minTurningPoleGapM: 10, minStationGapM: 6,
  spacingFloorMS: 16,
  glide: { mu: .14, cda: .45, vMax: 24 },
  lineSigmaM: 30, lineInsetM: 10,
});

export const WENGEN_DH_SPEC: GateSetSpec = Object.freeze({
  label: "Wengen DH", gateKind: "speed" as const,
  gates: 27, directionChanges: 23,
  firstGateM: 60, lastGateBeforeFinishM: 40,
  widthM: 10, widthJitterM: 1,
  apexAccelerationMS2: 6, apexFastFromMS: 26, apexFastSlope: .3, apexMinMS2: 4,
  minAmplitudeM: 1, maxAmplitudeM: 4,
  schussGrade: .45, schussAmplitudeM: 1.5,
  netClearanceM: 6,
  minTurningPoleGapM: 30, minStationGapM: 12,
  spacingFloorMS: 24,
  glide: { mu: .06, cda: .3, vMax: 38 },
  lineSigmaM: 60, lineInsetM: 14,
});

export const GATE_SETS: Readonly<Record<Discipline, GateSetSpec>> = Object.freeze({
  SG: CORTINA_SG_SPEC, SL: PLANAI_SL_SPEC, GS: ADELBODEN_GS_SPEC, DH: WENGEN_DH_SPEC,
});
