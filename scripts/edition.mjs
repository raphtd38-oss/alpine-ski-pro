import { auditPackage } from "./commercial-audit.mjs";
// A clean, allow-listed distribution, independent of dist/ and optional web packs.
import { createHash } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { exportData, sitesFor } from "./open-data.mjs";
import { build } from "vite";
import { copyFile, mkdir, readdir, readFile } from "node:fs/promises";
import { dirname, join } from "node:path";

const mode = process.argv[2];
if (!["demo", "full"].includes(mode)) throw Error("Expected demo or full");
const demo = mode === "demo";
const outDir = "release/" + mode;
const exclusive =
  /\/game\/(?:superg\.ts|(?:race-sets|rival-times)\/(?:dh|gs|sg)\.(?:json|ts))$/;

// Replace imports before bundling, including the analytical fallback profile.
// Deliberately fail if the renderer ever tries to ski that profile in a demo.
const strip = {
  name: "planai-only",
  enforce: "pre",
  resolveId(id) {
    if (/^\.\/(race-sets|rival-times)\/(dh|gs|sg)(\.json)?$/.test(id))
      return "\0no-data";
    if (/^\.\.?\/(game\/)?superg$/.test(id)) return "\0no-profile";
  },
  load(id) {
    if (id === "\0no-data") return "export default undefined";
    if (id === "\0no-profile")
      return `
      const unavailable=()=>{throw Error("Profile unavailable")};
      export const CORTINA_2026={}, SUPER_G_GATE_COUNT=0, SUPER_G_ROLLERS=[],
        superGSector=()=>"spruce", superGRelief=unavailable, superGCenterX=unavailable,
        superGGateZ=unavailable, superGGateCenterX=unavailable, superGGateWidth=unavailable,
        cortinaReferenceElevation=unavailable;`;
  },
  generateBundle() {
    for (const id of this.getModuleIds()) {
      if (exclusive.test(id.replaceAll("\\", "/")))
        this.error("Exclusive module: " + id);
    }
  },
};
await build({
  mode,
  publicDir: false,
  plugins: demo ? [strip] : [],
  build: { outDir, emptyOutDir: true },
});
async function include(
  file,
  dest = file.replace(/^public\//, "").replace(/^docs\//, ""),
) {
  const to = join(outDir, dest);
  await mkdir(dirname(to), { recursive: true });
  await copyFile(file, to);
}
for (const file of [
  "icon.svg",
  "assets/finish/arena.glb",
  "assets/forest/forest.glb",
  "assets/people/people.glb",
  "assets/people/people-motion.bin",
  "assets/racer/racer.glb",
  "assets/start/hut.glb",
  "assets/start/mats.glb",
  "assets/village/houses.webp",
  "terrain/NOTICE.txt",
  "mountains/NOTICE.txt",
])
  await include("public/" + file);
for (const site of sitesFor(mode)) {
  const base = site === "cortina" ? "cortina-veneto" : site;
  for (const name of [
    base + ".f32",
    base + ".json",
    site + "-context.bin",
    site + "-context.json",
    site + "-landcover.u8",
  ])
    await include("public/terrain/" + name);
  for (const suffix of [".bin", ".json", "-sun.webp", "-clouds.webp"])
    await include("public/mountains/" + site + suffix);
}
// Only the six measured-course textures are used. Pin their bytes even
// when the developer has imported the optional web pack locally.
const hashes = {
  "rock-arm":
    "a1f8e60eaf4f119071840e36e165d3a9185be62bd3ac7068ab6d886aa639d29f",
  "rock-diffuse":
    "ea48e0e47ad42c8bd312476178b1248ec66f0eb19156a26a1c222f2a40caaf2d",
  "rock-normal":
    "c6423169583f31715cf0636954bad524e806848a5f2861fcea6794275f726ff0",
  "snow-diffuse":
    "523a4e69c90b96d787dd69b897f29a2b3761a017024405c60aa630d1e8e9009a",
  "snow-normal":
    "9495ec680616b8340e2cbecbd151bff84c690cfad4209e90cc98d2d0ba81f810",
  "snow-roughness":
    "b6dea8039ac2a5beaed6fd41834fb55540cc76b492edd1d48ba2da2f30f1cb75",
};
const pack = JSON.parse(await readFile("scripts/alpine-pack.json", "utf8"));
await mkdir("public/assets/alpine", { recursive: true });
for (const [key, hash] of Object.entries(hashes)) {
  const file = "public/assets/alpine/" + key + ".jpg";
  let bytes;
  try {
    bytes = await readFile(file);
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    const response = await fetch(pack.textures.find((t) => t.key === key).url, {
      signal: AbortSignal.timeout(30000),
    });
    if (!response.ok) throw Error(key + " HTTP " + response.status);
    bytes = Buffer.from(await response.arrayBuffer());
  }
  if (createHash("sha256").update(bytes).digest("hex") !== hash)
    throw Error("Texture changed: " + key);
  await writeFile(file, bytes, { flag: "wx" }).catch((error) => {
    if (error.code !== "EEXIST") throw error;
  });
  await include(file);
}
await exportData(outDir, mode);
const licenses = JSON.parse(await readFile("commercial/notices.json", "utf8"));
for (const name of licenses) await include("docs/licenses/" + name + ".txt");
if (demo) {
  for (const file of await readdir(outDir, { recursive: true })) {
    if (/(adelboden|wengen|cortina)|\.(mp3|wav|map)$/i.test(file))
      throw Error("Unexpected file " + file);
    if (!file.endsWith(".js")) continue;
    const code = await readFile(join(outDir, file), "utf8");
    for (const id of ["gs", "sg", "dh"]) {
      const rival = await readFile(
        "src/game/rival-times/" + id + ".ts",
        "utf8",
      );
      if (code.includes(rival.match(/"([a-z0-9]{30,})"/)[1]))
        throw Error("Rival times leaked: " + id);
    }
  }
}
await auditPackage(outDir, mode);
