import type { CourseCorridor, Gate } from "./types";
import { setCourse } from "./course-setter";
import { CORTINA_SG_SPEC } from "./measured-gate-sets";
import type { Terrain } from "./setter-line";
export { glideLine, glideSpeed, halfWidthAt, SUPER_G_GLIDE, type GlideModel } from "./setter-line";

/** Super-G course setting on the measured Olympia delle Tofane terrain.
 *
 * Reference race: women's Olympic Super-G, Cortina, 12 Feb 2026 (FIS codex
 * 5183): 43 gates, 39 direction changes, 2105 m, 2195 -> 1560 m. The game sets
 * 41 and 38, with larger turns (docs/VIRAGES_SANS_FREIN.md). FIS rules:
 * ICR (17 Nov 2026) 1001.3.3 (open gates 6-8 m, vertical gates 8-12 m),
 * 1001.3.4 and 1003.1.1 (at least 25 m between the turning poles of two
 * successive gates, 15 m for a delayed gate). Gate coordinates are NOT the
 * surveyed 2026 set: they are placed by course-setter.ts on the real LiDAR
 * relief and forest corridor (spec in measured-gate-sets.ts); the gates of
 * the game are those of race-sets.ts. */
export const CORTINA_SG_SET = Object.freeze({
  gates: CORTINA_SG_SPEC.gates,
  directionChanges: CORTINA_SG_SPEC.directionChanges,
  firstGateM: CORTINA_SG_SPEC.firstGateM,
  lastGateBeforeFinishM: CORTINA_SG_SPEC.lastGateBeforeFinishM,
  minTurningPoleGapM: CORTINA_SG_SPEC.poleGapM[0],
  netClearanceM: CORTINA_SG_SPEC.netClearanceM,
  /** Largest lateral offset of a turning pole from the setter line. */
  maxAmplitudeM: CORTINA_SG_SPEC.swing.long * 1.15 + 1.2,
});

export function buildCortinaSuperG(terrain: Terrain, corridor?: CourseCorridor): Gate[] {
  return setCourse(terrain, corridor, CORTINA_SG_SPEC);
}
