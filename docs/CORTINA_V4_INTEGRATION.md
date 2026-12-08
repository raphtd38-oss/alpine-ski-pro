# Cortina V4 — integration and release gates

Status: NOT RELEASED. Baseline: `bb2b99aece0a04ada6061936576d29871734adb8` (Cortina V3).
Integration branch: `v4/integration`. Keep main and public Pages unchanged until all gates pass.
The seven source branches are owned by separate workstreams; do not overwrite or force-push them.

## Intake contract
- For every workstream record the exact head SHA, diff from baseline, test run link, and reviewer verdict. An empty branch, draft, pending CI, or uninspected render is not approval.
- Integrate course and environment first; resolve shared world/terrain changes preserving both. Then model and physics; then collisions; then start and finish. Re-run combined tests at each step. Preserve history with merge commits.
- Recheck source SHAs before merge. Never force-push main. Final release PR remains draft until the integrated SHA has passed every required check.
- V4 course requires an explicit `useVenetoProgressNamespace("v4")` at initialization after successful V4 terrain configuration. This change only prepares the API: do not activate it for V3. V3 localStorage records, ghosts, and IndexedDB replay keys remain untouched; new times use V4 only. Career migrates, old times remain separate.

## Required evidence
| Area | Acceptance evidence |
| --- | --- |
| Compile and unit | npm test; npm run build; native Veneto assets audited and bundled |
| Full run | Three independent instrumented runs, all 43 gates valid, no miss/fall; record controls, time and gate diagnostics; also player-input smoke tests |
| Course | Gate widths, turning-pole spacing, 39 directional gates, headings, elevation, corridor width and slope; distinguish reconstructed from surveyed coordinates |
| Terrain | Real engine screenshots at start, Schuss, middle, Rumerlo and finish; snow, forest, rocks, lights, gate line continuity; no artificial obstacles in lane |
| Athlete | Front, rear, side, carve left/right, tuck, flight and landing; check body proportions, gear, bone motion, ski/snow contact, clipping |
| Collisions | Light, medium, severe; speed/angle/body contact; verify recovery, fall, reset and replay |
| Start | Start gate, actors, warmup, launch and timer trigger |
| Finish | Beam event once, timing remains frozen, reach, deceleration and runout; no collision through finish structure |
| Input | Actual key events and multi-touch steering/tuck/brake; portrait and landscape, cancel and independent release |
| Performance | Record browser, hardware or software GPU, quality, frame time/FPS and asset size; compare same setup against baseline |
| Mobile | Chromium emulation is not Android hardware or Safari; report WebKit separately and real iOS/Android only if tested |
| Saves | V3 archives unchanged; V4 records isolated; reload and ghost compatibility |
| Visual review | Same poses/cameras/quality before and after; use actual engine captures from matching SHA; compare to supplied video and real race references; record defects and re-test fixes |

## Release
The production workflow `.github/workflows/ci.yml` deploys only on main (not PRs).
Require integrated PR CI plus reviewed visual artifacts. After merge, verify exact main merge SHA, production verify AND deploy jobs, environment URL and public build identity. A merge alone is not deployment.
Baseline workflow: https://github.com/raphtd38-oss/alpine-ski-pro/actions/runs/47876283660
Initial course draft: https://github.com/raphtd38-oss/alpine-ski-pro/pull/74
No V4 acceptance is implied by these links.

## Future disciplines and portability (design contract, not implemented migration)
Current `Discipline` is SG-only. Before SL/GS/DH add data-driven course IDs, layout revisions, equipment/rule profiles and per-layout save/replay keys rather than silently widening SG globals.
Keep course/terrain coordinates in metres, headings in radians, velocities in m/s and fixed-step simulation independent of renderer. Document axis/handedness conversion to Unreal centimetres, preserve source coordinate reference system and height samples. Export glTF/GLB with skeleton naming, bind pose, weights, animation timing, material/texture provenance and LODs; validate reimport. Export course gates, timing points, terrain, collision rules and deterministic telemetry as versioned data. Unreal migration requires an explicit adapter and validation; TypeScript physics does not automatically execute in UE5.
