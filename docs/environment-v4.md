# V4 environment — Cortina
Base: bb2b99aece0a04ada6061936576d29871734adb8. Visual-only: native heights, triangle coverage, course, physics and athlete untouched. No synthetic cliffs inserted.

## Reference targets
- [Olympia piste photographs, Schuss and upper curve](https://www.neveitalia.it/ski/cortina/fotoalbum/pista-olimpia-cortina)
- [Ski Racing: Tofana Schuss](https://skiracing.com/your-helmet-whistles-through-cortinas-tofana-schuss/)
- [Photo and video of Olympia](https://www.skimania.it/pista-olympia-a-cortina/)
- [Official operator](https://www.impianticortina.it/en/olimpia-delle-tofane-one-of-the-best-ski-tracks-in-italy/)
Targets: pale fractured limestone, dark irregular spruce and larch stands, bright groomed lane, less reflective powder, blue shaded relief and distant haze. References are for comparison only, not bundled.

## Assets
Existing CC0 manifest: scripts/alpine-pack.json (snow_02, rock_face_03; files in the repository since 2 January 2027). No added network runtime dependencies.
Candidates for future authored assets: [Snow 01](https://polyhaven.com/a/snow_01), [Snowy Field HDRI](https://polyhaven.com/a/snowy_field), [Snow 02](https://polyhaven.com/a/snow_02), all CC0. Verify any individual model license before importing. No additional pack needed for this patch.
## Evidence protocol
Run VENETO_LIDAR=1 npx playwright test tests/browser/environment-v4.spec.ts after the native DEM and asset preparation. It saves ten distinct Medium sector PNGs plus one comparison per other preset and records frame interval, draw calls, primitives, allocated GPU memory and renderer. These are inspection views, not claims of a live race. The CI software renderer is not representative of a gaming GPU. Inspect outputs against the above photos before accepting; no human visual validation or benchmark results are claimed by this commit.
## Portability
Quality profile and ecology are pure TypeScript and renderer-independent. Heights stay in the original geospatial data; export world units, DEM metadata and CC0 GLB/PBR sources separately for a future UE project. No UE conversion, KTX2 or hardware instancing is introduced here.
