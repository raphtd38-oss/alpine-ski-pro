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
