# Alpine Ski Pro — V4 Finish: reprise inter-chats

PR: https://github.com/raphtd38-oss/alpine-ski-pro/pull/79
Branch: v4/finish. Base: bb2b99aece0a04ada6061936576d29871734adb8.
Initial implementation: 6e9451d28d8b4b1ab6528edf1cdcf38223996505.
Initial CI: https://github.com/raphtd38-oss/alpine-ski-pro/actions/runs/47889693852

## Rules for every contributor
No Work, Codex or paid credits; no main merge/deploy. Fetch latest branch HEAD and this file before changing code; do not overwrite concurrent commits. Use small tested commits, append a dated checkpoint here when code changes, and post CI/artifact links on PR #79. If CI is still running, inspect status and independently review next improvements; do not cancel useful checks with cosmetic-only commits. Never claim tests or screenshots passed without evidence. Coordinate interface changes with v4/course, v4/athlete-physics, v4/athlete-model, v4/environment. Preserve existing storage keys and ghosts.

## Current implementation (initial checkpoint 2026-12-07)
- src/game/finish-timing.ts: shared finish geometry, low dual optical channels, analytic swept collision proxies and steering/brake controls. Not actual joint collision yet.
- src/game/race.ts: timing and passage validation; result remains separate from runout.
- src/game/storage.ts / src/main.ts: finish-v4 namespace; prior records preserved; delayed runout and frozen display.
- src/render/world.ts: blue line, cell housings, spectators, fenced arena and media/team areas.
- src/render/engine.ts: TV approach/side/braking/reaction framing.
- tests/finish-v4.test.ts and tests/browser/superg.spec.ts: added speed/invalid-crossing tests and braking capture.
- docs/v4-finish.md: design decisions and references.

## Priority queue
1. Inspect latest CI against exact head. Fix regressions in all tests (especially legacy timing and storage assertions); keep old replay compatibility.
2. Refine geometric crossing: continuous actual sphere/beam overlap, lateral limits, fallen/airborne handling, separate A/B signals, correct validity and DSQ display; integrate authoritative fixed-step rig transforms when available. Ensure render pose agrees with timing; no fabricated time gain.
3. Prove braking from 12/24/36/45 m/s on measured terrain. Verify sufficient runout width and length, avoid clipping safety fences, stop naturally rather than on a timer.
4. Implement ranked reactions, look at results board, snow spray, animated cheering; improve grandstands, flags, media, leader zone and screen. Keep mobile performance.
5. Produce genuine browser captures of finish line, tribunes, hand/beam interaction, braking and reaction. Compare against previous screenshots and real competition references. Link CI artifact with exact SHA.
6. Reconcile contracts with sibling branches; no merge without owner approval.

## Checkpoint format (append each iteration)
UTC date | branch HEAD | changed files | tests actually executed and result | artifact URLs | known defects | next actionable step.
If no code changes, report via PR comment rather than triggering another build. All work remains public in repository; do not store credentials or personal data.

## Reprise
Any new chat can read this document plus docs/v4-finish.md, PR #79 comments, branch HEAD and latest Actions logs to continue without this conversation.

## Checkpoint: swept optical intersection
2026-12-07 | parent 466690a8c5717f85cc175a50a214ba6ef6b0b42d | CI 47890105364 failed; original 248/249, historic hand-first regression. Root cause: checking leading Z extremity alone then rejecting by Y missed valid later sphere overlap on a slope. Changed to finite-segment quadratic intersection and forward terrain-relative glove proxy. Preserved historical test unchanged; strengthened speed tests to require hand and added analytic geometry tests. CI for this commit pending. Remaining: real rig joint matching, runout and rank reactions. No merge.

## Checkpoint: deterministic braking and local rank reactions
2026-12-07 | parent 814ff2ed476d902526ffa8323f6d01813190c338 | CI 47893445082 unit tests/build succeeded, browser in progress at inspection. New src/game/finish-runout.ts continues fixed-step race surface physics, uses static friction only below walking pace on mild slopes, computes rank from actual local records, targets timing screen. main.ts runs reaction timing at physics rate; athlete head/chest/arm reactions and screen rank; invalid finish UI no longer claims missed gates when none missed. Four profile runout stop tests and reaction/position tests added, browser capture added. No claim measured terrain runout or visual success until CI. 12-second UI fail-safe remains, investigate if reached. No main merge.

## Checkpoint: measured finish photocell clearance (integration QA)
2026-12-07 | parent e993cd8e8d68a092532cdf6bbdf787bbcd14b00d | CI 47894180557: 256 unit tests pass; measured 43/43 gates, finishBeamTime null, 19 browser tests pass and 1 fails. Native crossfall may obstruct or vertically offset straight optical chord. Candidate raises both housings by measured maximum convex cross-section deviation, caches geometry, adds anatomically bounded shin/knee/hip contacts, extends padded posts, and logs measured finish geometry with the original failing assertion intact. No timing fallback is faked. New CI required; if actual cross-section cannot accommodate optical height, coordinate local grooming with course branch. No merge to main.

## Checkpoint: restore browser diagnostic compilation
2026-12-07 20:00 UTC | parent 14fc19587626c6358b8ba5d03d71638fa68e4cfd | CI 47903867687: 257/257 unit tests passed, build failed TS2307 in veneto-lidar.spec.ts lines 61–62 (browser-only absolute imports). Use variable dynamic imports, matching existing Playwright pattern; no assertions changed. Browser not executed on parent. Next: verify measured diagnostic and optical contact, then runout. No merge.

## Checkpoint: native stop evidence and legacy replay compatibility
2026-12-07 22:02 UTC | parent 6735fdb04c3dcf380edbed564acd26ce149181ca | CI https://github.com/raphtd38-oss/alpine-ski-pro/actions/runs/47906334807 completed success. Added native terrain full-stop assertions, lateral/longitudinal envelope checks, frozen beam time and actual braking/reaction screenshot capture plus telemetry attachment. Fixed replayAt masking old finishGesture with zero finishReach; regression test added. New CI pending; measured stop may fail and require runout grading/steering. No visual or FIS certification claimed. No merge or storage writes.

## Checkpoint: native runout drift correction
2026-12-08 | parent dc060bed881e4ec5535e5e9b8f26306300fb1738 | CI https://github.com/raphtd38-oss/alpine-ski-pro/actions/runs/47929798280: 258 unit tests passed, 19 browser passed, native stop failed (x=16.733, vx=.07965, vz=0, stoppedFor=0). Candidate anticipates lateral drift, increases steering authority during braking and models engaged-edge static hold with ice-adjusted grade threshold only below .85 m/s, grounded and upright. Added static hold tests; native assertions unchanged. Coefficient is a game assumption, not measured snow data. New CI required. Artifact https://github.com/raphtd38-oss/alpine-ski-pro/actions/runs/47929798280/artifacts/16110615956 not visually inspected this run. No merge.

## Final overnight handoff — 2026-12-08
Parent 9298f027536b0f9f34b80dbec6ba69ba169b3ec2: CI https://github.com/raphtd38-oss/alpine-ski-pro/actions/runs/47959158763 failed 258/259 unit tests, specifically 12 m/s runout did not stop; build and browser skipped, no artifacts listed. Candidate restores previously passing 1.15 m/s walking-speed static threshold and synthetic-profile steering while retaining native drift anticipation and ice-adjusted static hold. No assertion weakened; diagnostic added. New CI not yet verified. Next agent: check exact HEAD CI, fix any remaining native lateral envelope failure by inspecting actual stop telemetry and coordinating prepared runout geometry with course branch; do not simply widen assertions. Then inspect real browser artifacts, compare FIS references in docs/v4-finish.md, integrate fixed-step rig glove transforms and verify stadium visuals. No main merge or storage changes.

## 2026-12-08 — terminal crawl on native runout
Parent 866051bc1e8e6a2a28124ec3c645244509dfbda4, CI 47967465174: 259 unit tests, 19 browser tests passed; all 43 gates and finish timing passed, but still 2.37 m/s after 12 s on measured runout and finishStoppedFor=0. Candidate adds bounded low-speed snowplough resistance, normal/grip/ice dependent, tapered below 6 m/s, zero impact on race speed, static hold unchanged. Regression test for sustained downhill gravity, speed and ice. No timeout or browser assertion weakened. Revalidate native stop, lateral position, and timing.
