# V5 / Planai slalom — handoff

Status: isolated opt-in PlayCanvas preview implemented; **not validated, not release-ready**.
Base: main (package 1.18.0 at branch creation). main remains untouched. Shared type and terrain dispatch changes retain SG defaults; SG menu now has a preview link only on this branch.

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

## Integration pass (9 Dec)
- src/game/slalom/session.ts integrates the shared fixed-step solver, actual SL ID,
  SL equipment, synthetic icy terrain, tip/feet proxies, hinged pole contact
  approximations, countdown and end-of-run timing.
- src/slalom-preview.ts uses PlayCanvas and the classic skinned Athlete with
  procedural 165cm skis and straight poles. This is intentionally not the
  advanced SG seamless model, which has baked-in speed skis. Dedicated SL
  biomechanics, chin guard, shin guards and mesh-derived contact remain undone.
- Open the branch build at `/?discipline=SL`, or click the Planai prototype link
  on the SG menu. SG remains the default. No public deployment has occurred.
- Preview: two runs (solo combined result, not a full field), reset, pause,
  three camera views, keyboard and gamepad, basic floodlights, poles, snow and
  forest. No surveyed DEM, stadium crowd, replay, SL ghosts or full FIS timing.
- tests/slalom-session.test.ts exercises 10 simulated sessions, which may DNF
  or DSQ; these are not 10 certified clean descents.
- tests/browser/slalom-preview.spec.ts boots the scene, starts it, checks time
  and pause and captures a genuine browser screenshot when run.
- Before any merge, confirm CI on the exact head, inspect browser screenshots,
  resolve errors, tune the course for a clean human-like descent, finish
  competition/biomechanics and verify SG regression suite.

## 9 Dec — second integration pass
- SL-only active ski pivot: bounded yaw rate (3.6 rad/s), edge angle still
  smoothed, velocity still integrated from gravity, grip and drag. SG keeps
  its original formulas. Braking now preserves a usable SL steering edge;
  ice scrub is a function of actual slip and edge, never gate position.
- Narrower turning-pole offsets and close combinations; consecutive poles
  within a vertical/hairpin figure are checked against 0.75–1.00 m spacing.
  Course is still synthetic, not surveyed or FIS homologated.
- Fractional start at z=4, fractional finish, ordered feet passage timestamps,
  sealed missed gates, finish corridor and four intermediate splits.
- Straight poles have separate unscaled grip frames; add SL hand, shin and chin
  protectors, independent arm block and pole-plant blend. Classic rig is still
  a compromise; advanced anatomical/GLB SL athlete not finished.
- Night environment: optional licensed diffuse/normal snow maps, cutout safety
  net, start hut, finish arch, static spectator tiers, five camera viewpoints.
- Prior exact CI head 0bd23279...: 357 unit tests passed, build passed,
  browser jobs passed; deployment skipped. New head must be validated again.
- Numerical diagnostic with type-erased fetched source and SL-only terrain
  adapter: old direction solver best 29/64; new 63/64. A test-only spline
  controller that holds the line through the last vertical gate achieved
  64/64 on both runs (~69 s each) with ordinary steering/brake inputs.
  This is not a browser or human-playability certification.
- tests/slalom-clean-runs.test.ts now requires ten clean 64-gate runs using
  the production session/physics modules, five line styles per run. It is
  intentionally strict: do not weaken the gate judge or assertions to pass.
- Remaining blockers: verify CI for current head, obtain and inspect new
  engine screenshots, validate by human keyboard/gamepad play, finish
  authentic SL athlete, snow tracks/replays and full field competition.
- No merge or official publication until the original release gates are met.
