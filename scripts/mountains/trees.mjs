/* trees.mjs <folder> [site ...]: writes the trees that the game plants one by one around each piste (src/render/forest/plan.ts), for the painter of the mountains:
 * he leaves them out of his picture, but their shadows are on his snow. <folder>/<site>/trees.f64: east, north, altitude, height, kind (0 spruce, 1 with snow, 2 larch, 3 pine), look.
 * <folder>/<site>/trees.json: how many stand on the painted ground, and the mark of their plan. */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "vite";
import { markOf } from "./mark.mjs";

const [folder, ...sites] = process.argv.slice(2), DISCIPLINE = { planai: "SL", adelboden: "GS", cortina: "SG", wengen: "DH" }, KINDS = ["spruce", "snowySpruce", "larch", "pine"];
const vite = await createServer({ configFile: false, appType: "custom", logLevel: "error", server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
const [{ configureMeasuredCourse, COURSES }, { activeVenetoTerrain }, { plantForest, plantBeyond }, { lookOf }] =
  await Promise.all(["game/course", "game/veneto-terrain", "render/forest/plan", "render/forest/looks"].map(name => vite.ssrLoadModule(`/src/${name}.ts`)));
globalThis.fetch = async url => {
  const bytes = readFileSync("public/terrain/" + String(url).split("/").pop());
  return { ok: true, json: async () => JSON.parse(bytes), arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) };
};
for (const site of sites.length ? sites : Object.keys(DISCIPLINE)) {
  const id = DISCIPLINE[site];
  await configureMeasuredCourse(new URL("http://localhost/terrain/"), id);
  const terrain = activeVenetoTerrain(), start = performance.now(), near = plantForest(COURSES[id], "ultra"), beyond = plantBeyond(COURSES[id], "ultra"), took = performance.now() - start;
  const rows = [...near, ...beyond].flatMap(t => [...terrain.unproject(t.x, t.z), t.y + terrain.meta.startElevation, t.height, KINDS.indexOf(t.kind), lookOf(t.kind, t.seed).look]);
  mkdirSync(`${folder}/${site}`, { recursive: true });
  writeFileSync(`${folder}/${site}/trees.f64`, new Float64Array(rows));
  writeFileSync(`${folder}/${site}/trees.json`, JSON.stringify({ trees: beyond.length, mark: markOf(beyond) }) + "\n");
  console.log(site, near.length, "trees around the piste,", beyond.length, "further on;", Math.round(took), "ms");
}
await vite.close();
