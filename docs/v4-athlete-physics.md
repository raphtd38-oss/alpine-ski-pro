# V4 athlete physics — independent draft
Reference commit: bb2b99aece0a04ada6061936576d29871734adb8. No changes to main, model assets, gates, race scoring or collision logic. No new discipline is playable yet.

## Interface
- Course supplies terrainHeight/gradient and existing gate line; no gate placement is modified.
- Fixed step stays 120 Hz. Optional last stepPhysics argument selects SL, GS, SG or DH tuning; existing SG callers are unchanged.
- Model branch: world -X/+X force channels map to rig R/L because of the donated rig's 180° yaw. Use actual force split, existing independent ski edge and yaw, suspension and landingShock. Old replay frames without force channels keep the legacy estimator.
- Collision branch: existing fallen, poleImpact, gateCrashElapsed/Side/Severity remain untouched; pose code still owns collision choreography.
- Skin and skeleton unchanged. The actual two-bone IK is retained; hand targets now follow continuous individual support. No claim of mesh-level self-collision.

## References and acceptance
Scientific background: https://pubmed.ncbi.nlm.nih.gov/24374655/ ; https://pmc.ncbi.nlm.nih.gov/articles/PMC6391578/ ; https://pmc.ncbi.nlm.nih.gov/articles/PMC5845727/
Video references (not motion capture, not reviewed frame by frame in this session): https://www.eurosport.fr/ski-alpin/cortina-d-ampezzo-1/2022-2023/cortina-d-ampezzo-marco-odermatt-signe-son-retour-par-une-victoire-sur-le-super-g-devant-aleksander_sto9358085/story.shtml ; https://www.youtube.com/watch?v=TyR1990ByL4 ; https://www.youtube.com/watch?v=ZWa1NumwHPU
Design criteria: outside-leg support in loaded turns; crossover releases pressure before transfer; pelvis inside the turn with upper-body counter-angulation; reduced frontal area in tuck; no snow reaction in flight. Higher turn forces in GS than SG/DH are a calibration goal, not a measured result of these presets.

## Verification
Run npx vitest run tests/v4-athlete-physics.test.ts tests/force-contact.test.ts tests/superg-human-reconstruction.test.ts. Complete course diagnostic uses existing controller on schematic terrain, not proof of clean gate passage or a real race. Existing browser tests are required for screenshots and actual joint geometry. Compare left/right loaded, release, tuck, flight and landing against reference footage; inspect knee angles, ski clearances, pole intersections and visual silhouette. Do not merge on compilation alone.
Remaining: full rigid-body COM and ski torsion, calibrated coefficients, actual 3D self-collision, verified full race on measured terrain, actual browser screenshots/video and frame-level comparison. No measured athlete data was used.

## Checkpoint 2 — verified CI and arm refinement
Commit 208fa78c: GitHub Actions run 47889453372 passed 247 unit tests and 20 Chromium tests, build and measured Veneto terrain checks. The measured-terrain race test completed 43/43 gates, no misses, natural flights and landings; schematic diagnostic still has no natural takeoff. Actual browser artifact: https://github.com/raphtd38-oss/alpine-ski-pro/actions/runs/47889453372/artifacts/16092062579
The downloaded screenshots showed wrists too near the belt, wide elbows and some unconvincing silhouettes. In actual 29 m/s inspection, new pose knee flexion was 22.2/82.3 degrees for left turn and 81.6/30.0 for right turn, compared with human-v3 54.4/65.7 and 68.3/55.4. These are rendered bone angles, not measured human subjects. The nominal carve inspection screenshot uses the start camera; several measured-terrain shots show a finished HUD, so do not treat these as correctly staged video comparisons.
Second checkpoint: race-arm-kinematics provides shoulder-relative asymmetric wrist goals and explicit 30–135 degree elbow range. The existing director blends into these after the departure strokes and out for finish reach; human-v3 remains unchanged. Pole offsets follow local heading. Equipped in-flight pose retracts rather than extending both legs. Added pure unit tests and actual rig elbow and forward-hand checks to the browser carve test. CI not yet verified for this checkpoint. Next: inspect new captures and angles; preserve existing collision and model branches, compare against real footage, audit pole/mesh clearance; full-body COM and ski torsion remain approximations.

## Checkpoint 3 — wrist constraints and crossover
CI 47891738735 on 10ee272a failed two actual GLB wrist height assertions: +0.293 m and -0.232 m relative to pelvis. Do not waive these checks. This checkpoint projects the requested wrist into the intersection of the elbow reach shell and a pelvis-relative grip-height band (-.095 to +.165 m); it preserves planar direction where feasible and prioritizes anatomical reach when incompatible. New pure tests cover both shoulder elevations and impossible geometry. Moving-flat edge reversal now retains the transition phase rather than classifying it as static flat, and the equipped human controller maintains smooth crossover extension while the load transfers. New test samples a full edge reversal at 60 Hz. All changes await CI and actual screenshot review. No modification of main, race course or model assets.
