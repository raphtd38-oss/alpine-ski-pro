# V5 / Planai slalom — handoff

Status: isolated domain foundation; **not playable, not release-ready**.
Base: main (package 1.18.0 at branch creation). No changes to SG or main.

## Added modules
- src/game/slalom/planai.ts: schematic terrain, 2 deterministic 64-gate layouts,
  62 labeled direction changes, 2 hairpins, 1 triple vertical and 2 delayed
  combinations per run. Gate widths and colors are validated. Figure geometry,
  turning-pole spacing, 3D terrain and actual direction changes still require
  course-setter review; no claim of homologation.
- src/game/slalom/gates.ts: explicit ski-tip/feet gate-line crossing, provisional
  straddle outcome, reversible judge and independent spring/damper hinge at 120 Hz.
  The caller must provide actual contact impulses and travel normals. Full FIS
  recovery rules and collision mapping are not implemented.
- src/game/slalom/competition.ts: 30 qualifiers, reverse start list, DNF/DSQ and
  cumulative hundredths. Qualification boundary ties are provisional (bib order).
- tests/slalom-v5.test.ts: structural and unit checks (not full descents).

## Sources
- FIS ICR Nov 2026: https://assets.fis-ski.com/f/252177/x/aaa441df78/icr-17-11-2026.pdf
  arts 801.2.2–4 (colors, 4–6 m gate widths, normal turn-pole separation 6–13 m,
  exceptions for combinations, delayed gates 13–18 m, direction-change count).
- Schladming 28 Jan 2026 FIS race report:
  https://medias1.fis-ski.com/pdf/2026/AL/0012/2026AL0012.pdf
  reference drops 214/218 m, second run 64/62 gates/turning gates.
- Existing SG physics is a constrained surface particle, not a rigid-body athlete.
  src/game/discipline-physics.ts already provides a separate SL preset.
- Older feat/playable-slalom and feat/v14-reference-slalom-feel courses use a
  generic 22-gate layout, so do not merge them wholesale into current main.

## Next integration (must be completed before publication)
1. Validate real Planai profile and combinations, refine spacing and test
   feasible trajectories with the existing 120 Hz physics and SL equipment.
2. Expand Discipline safely, dispatch terrain by course id (Veneto only for SG),
   update settings/storage keys and renderer. Audit all SG-only assumptions.
3. Build single-pole meshes and collision sampling; pass actual tips and feet
   to the judge and connect timing, retries, disqualification and two-run state.
4. Bind SL equipment to existing advanced athlete rig and implement independently
   coordinated pole plants/blocks, retraction, torso stability and crash responses.
5. Add night scene, floodlights, spectator/finish infrastructure and camera/UI.
6. Run typecheck, unit and browser tests including ten actual full descents;
   review captures and compare real video. Validate SG without weakening tests.
7. Do not merge until all release gates are satisfied. No official deployment yet.

Local verification command: npx vitest run tests/slalom-v5.test.ts
