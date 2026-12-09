# Alpine Ski Pro V6 — GS and DH beta handoff

Branch: v6/gs-dh. Baseline: published SL/SG main. No release without CI.

## Reference and scope
- GS: Adelboden / Chuenisbärgli. Official organizer: https://weltcup-adelboden.ch/en/rennen/ (1290 m race length, 420 m drop, 50–55 gates). 10 Jan 2026 FIS event 0022: https://www.fis-ski.com/DB/general/event-details.html?eventid=58015&seasoncode=2026&sectorcode=AL (53 gates / 51 turns in reference result sheet). Model uses 1200 m horizontal station, 53 gates per heat and two separately set heats.
- DH: Wengen / Lauberhorn. https://www.lauberhorn.ch/en/races/downhill/ and https://www.jungfrau.ch/en-gb/jungfrau-ski-region/grindelwald-wengen/lauberhorn-race-track/ (reference length 4480 m), drop 1028 m. Model uses 4340 m horizontal station, 38 authored gates and one heat. Landmark stations, gate count and positions are illustrative rather than surveyed.
- FIS equipment 2026/27: https://assets.fis-ski.com/f/252177/x/509846f40d/specifications_for_alpine_competition_equipment_19-11-2026.pdf. GS 193 cm/30 m and DH 218 cm/50 m. Gameplay grip, drag, stiffness and response are tuned, not laboratory measured.

## Implementation
- src/game/speed/courses.ts: two independent courses, terrain, gate geometry, equipment, sector names, GS heat variation, DH convex rollers with gate-free approach and landing areas.
- Shared physics accepts GS/DH IDs. GS bounded ski pivot; DH uses speed steering, automatic crest takeoff and existing crash solver. SL and SG branches retain original tuning and routing.
- src/game/speed/session.ts: fixed 120Hz, ski-tip and feet proxy judgment, ordered gate passage, four-pole banner collision, DNF/DSQ, sub-tick start and finish, four splits. Independent local timing archives. DH one heat; GS cumulative two-heat solo result.
- src/speed-preview.ts: separate PlayCanvas daylight scene, PBR snow textures (optional), chunked terrain, backcountry ridges, trees, safety nets, speed flags, hinged poles, DH blue edge lines, start hut, finish stadium and spectators, five camera views and keyboard/gamepad input. Classic rig uses correctly sized skis and straight GS or curved DH poles. Not a dedicated AAA character.
- Menu links: ?discipline=GS and ?discipline=DH. Default SG and SL routes preserved.
- Tests: tests/gs-dh.test.ts (10 clean simulated runs plus geometry/records); tests/browser/gs-dh.spec.ts (real browser startup, movement, pause, screenshot).

## Diagnostic results (before final browser validation)
Fetched production source was type-erased and evaluated with an equivalent speed-terrain adapter. A test-only controller used ordinary steer, brake and tuck commands; it did not alter state or gate judgment. Twelve GS trials finished 53/53; six DH trials finished 38/38. Representative GS heat times 79.03 and 78.71 s. DH fastest sampled 170.80 s, peak 124.57 km/h, maximum airborne height 2.67 m, accumulated flight 5.16 s. These results are not human gameplay or an executed Vitest/Playwright suite.

## Release blockers
- Verify actual TypeScript build and full GitHub Actions regression suite including ten clean runs and both browser screenshots.
- Inspect screenshots and test human keyboard/gamepad play. Improve real Swiss terrain from licensed DEM, detailed landmarks, environment, athlete, audio, replay/ghost system, complete opponent competition and timing hardware. No claim of homologation or AAA realism.
- Keep main unchanged until release checks pass. No background work or publication claimed.
