# V4 start — Cortina
Base bb2b99aece0a04ada6061936576d29871734adb8. Independent branch, no merge.
Visual references: [SRF Cortina start](https://www.srf.ch/play/tv/sport-clip/video/die-fahrt-von-nufer?urn=urn%3Asrf%3Avideo%3A01c65322-2949-41d3-83b7-a9bfdca10a99), [Cortina 2021 launch photograph](https://www.gqitalia.it/sport/article/cortina-2021-progetto-pista-vertigine-monica-borsatto-intervista-video), [FIS course setting](https://www.youtube.com/watch?v=tZYBnV9DGgg). Reference images only, not copied assets.
- Opening wide facade, helmet, preparation, queue, coaches, timing, wand, launch.
- Quick restart preserves 3–2–1 and the real wand impulse. No changes to course geometry or physical start impulse.
- The start lane remains x=0, spawn z=3 and timing wand z=4.05. v4/course must keep a straight, clear approach or coordinate a common local transform with the start scene and collision/physics branches. Athlete changes use the current 25-bone rig contract; no GLB replacement.
- Original procedural uniform details over nonformal Rocketbox garment nodes; visual fit still requires screenshot review. No new paid assets. Existing sound effects plus wind; spoken coaching audio not supplied.
- Browser evidence test records actual game output into test-results (video of stepped phases, not a smooth real-time performance). Existing CI uploads browser-evidence; review before merge. No claim of a successful run until CI completes.
