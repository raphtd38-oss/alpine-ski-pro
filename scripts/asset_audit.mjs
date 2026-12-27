#!/usr/bin/env node
/**
 * Fail closed when a developer adds binary 3D/texture files without documented
 * provenance. Inspects binary GLB headers, JSON structure and known file budgets.
 * No network requests, external npm packages or GPU required.
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { createHash } from "node:crypto";
import { extname, join, relative } from "node:path";
import assert from "node:assert/strict";
const pack = JSON.parse(readFileSync(new URL("./alpine-pack.json", import.meta.url), "utf8"));
const requirePack = process.argv.includes("--require-pack");
const JSON_MODE = process.argv.includes("--json");
const manifest = new Map();
manifest.set("public/assets/racer/racer.glb", {
  source: "Momentum Human Rig (Meta) + Blender Human Base Meshes + original race equipment (scripts/racer)",
  license: "Apache 2.0 body (docs/licenses/MHR-Apache-2.0.txt), CC0 1.0 face, original equipment; docs/ASSETS.md",
  max: 6_600_000,
});
manifest.set("public/assets/forest/forest.glb", {
  source: "Original trees of the project, modelled and photographed by scripts/forest",
  license: "Original project work; docs/ASSETS.md, docs/FORET.md",
  max: 5_200_000,
});
manifest.set("public/assets/people/people.glb", {
  source: "https://github.com/microsoft/Microsoft-Rocketbox (faces, hands, bodies under the clothes, recorded motions) + clothes, hats and equipment made for this game (scripts/people)",
  license: "MIT (c) 2020 Microsoft (docs/licenses/Rocketbox-MIT.txt), original clothes and equipment; docs/ASSETS.md, docs/PERSONNES.md",
  max: 10_500_000,
});
manifest.set("public/assets/start/hut.glb", {
  source: "Objects of the start house modelled for this game (scripts/start); jackets cut on a body of https://github.com/microsoft/Microsoft-Rocketbox; helmet and binding from scripts/racer",
  license: "Original project work; body MIT (c) 2020 Microsoft (docs/licenses/Rocketbox-MIT.txt); docs/ASSETS.md, docs/CABANE_DEPART.md",
  max: 2_600_000,
});
manifest.set("public/assets/start/mats.glb", {
  source: "Two safety mats modelled for this game (scripts/start/mats.py): covers simulated over their foam",
  license: "Original project work; docs/ASSETS.md, docs/MATELAS.md",
  max: 300_000,
});
manifest.set("public/assets/finish/arena.glb", {
  source: "Everything that stands round the finish, modelled for this game (scripts/finish): cloths simulated, light and rounded edges baked with Blender's Cycles",
  license: "Original project work; docs/ASSETS.md, docs/ARRIVEE.md",
  max: 1_600_000,
});
manifest.set("public/assets/village/houses.webp", {
  source: "Eight houses modelled for this game and lit with Blender's Cycles (scripts/village)",
  license: "Original project work; docs/ASSETS.md, docs/MONTAGNES.md",
  max: 200_000,
});
for (const site of ["cortina", "adelboden", "planai", "wengen"]) for (const light of ["sun", "clouds"]) manifest.set(
  `public/mountains/${site}-${light}.webp`,
  { source: "Mountains round the course painted with Blender's Cycles (scripts/mountains) from public surveys, Sentinel-2, ESA WorldCover and Overture Maps",
    license: "Original rendering; sources and their licences in docs/ASSETS.md and public/mountains/NOTICE.txt", max: 1_900_000 },
);
manifest.set("artwork/references/waiting-skier-assetsmith.glb", {
  source: "User-provided AssetSmith static skier 22/11/2026; floor trimmed & texture reduced, no skeleton",
  license: "Owner-provided; verify AssetSmith distribution terms before commercial sale",
  exact: 3_919_020,
  max: 3_919_020,
  sha256: "4bede6e0266f5343fd375868c1c8a0e5a4840ddff19290e136a620951300dd66",
});
for (const model of pack.models) manifest.set(
  "public/assets/alpine/" + model.key + ".glb",
  { source: pack.source + " (model " + model.id + ")", license: pack.license,
    exact: model.bytes, max: 1_000_000 },
);
for (const texture of pack.textures) manifest.set(
  "public/assets/alpine/" + texture.key + ".jpg",
  { source: texture.source ?? pack.textureSource, license: texture.license ?? pack.textureLicense,
    exact: texture.bytes, md5: texture.md5, max: 3_000_000 },
);
const extensions = new Set([
  ".glb", ".gltf", ".fbx", ".obj", ".blend", ".ktx2",
  ".jpg", ".jpeg", ".png", ".webp", ".hdr", ".exr",
]);
const errors = [], files = [];
function scan(root) {
  if (!existsSync(root)) return;
  for (const dirent of readdirSync(root, { withFileTypes: true })) {
    const name = join(root, dirent.name);
    if (dirent.isDirectory()) scan(name);
    else if (dirent.isFile() && extensions.has(extname(name).toLowerCase())) {
      files.push(name.split("\\").join("/"));
    }
  }
}
function inspectGLB(bytes) {
  assert.ok(bytes.length >= 28, "GLB file too small");
  assert.equal(bytes.readUInt32LE(0), 0x46546c67, "Invalid GLB magic");
  assert.equal(bytes.readUInt32LE(4), 2, "Not glTF 2.0");
  assert.equal(bytes.readUInt32LE(8), bytes.length, "GLB length mismatch");
  let offset = 12, json = null;
  while (offset + 8 <= bytes.length) {
    const len = bytes.readUInt32LE(offset);
    const type = bytes.readUInt32LE(offset + 4);
    offset += 8;
    assert.ok(len % 4 === 0 && offset + len <= bytes.length,
      "Invalid GLB chunk bounds");
    if (type === 0x4e4f534a) {
      assert.equal(json, null, "Duplicate GLB JSON chunk");
      json = JSON.parse(bytes.toString("utf8", offset, offset + len));
    }
    offset += len;
  }
  assert.equal(offset, bytes.length, "Trailing bytes after GLB chunks");
  assert.ok(json && json.asset && json.asset.version === "2.0",
    "Missing glTF 2.0 asset declaration");
  assert.ok(Array.isArray(json.meshes) && json.meshes.length,
    "GLB has no mesh");
  let triangles = 0;
  for (const mesh of json.meshes) {
    for (const primitive of mesh.primitives ?? []) {
      if ((primitive.mode ?? 4) !== 4) continue;
      const idx = primitive.indices;
      const pos = primitive.attributes?.POSITION;
      if (idx !== undefined) triangles += Math.floor((json.accessors?.[idx]?.count ?? 0) / 3);
      else triangles += Math.floor((json.accessors?.[pos]?.count ?? 0) / 3);
    }
  }
  return {
    meshes: json.meshes.length,
    materials: json.materials?.length ?? 0,
    skins: json.skins?.length ?? 0,
    animations: json.animations?.length ?? 0,
    triangles,
    extensions: json.extensionsUsed ?? [],
  };
}
scan("public/assets");
scan("artwork/references");
for (const name of files) {
  const registered = manifest.get(name);
  if (!registered) {
    errors.push(name + " : asset inconnu / provenance et licence non enregistrées");
    continue;
  }
  try {
    const size = statSync(name).size;
    if (registered.exact && size !== registered.exact)
      throw Error("upstream size changed (" + size + " vs " + registered.exact + ")");
    if (size > registered.max) throw Error("size budget exceeded " + size);
    if (registered.md5)
      assert.equal(createHash("md5").update(readFileSync(name)).digest("hex"),
        registered.md5, "Texture content differs from the audited source");
    if (registered.sha256)
      assert.equal(createHash("sha256").update(readFileSync(name)).digest("hex"),
        registered.sha256,"3D model content differs from owner-verified SHA-256");
    const asset = { path: name, bytes: size, license: registered.license,
      source: registered.source };
    if (name.endsWith(".glb"))
      Object.assign(asset, inspectGLB(readFileSync(name)));
    files[files.indexOf(name)] = asset;
  } catch (error) {
    errors.push(name + " : " + String(error));
  }
}
if (requirePack) {
  for (const [name, entry] of manifest) {
    if (entry.license === "CC0-1.0" && !existsSync(name))
      errors.push(name + " : modèle/texture CC0 attendu dans le build manquant");
  }
}
const report = { scanned: files.filter((entry) => typeof entry !== "string"),
  missingOptional: [...manifest.keys()].filter((name) => !existsSync(name)),
  errors };
if (JSON_MODE) console.log(JSON.stringify(report, null, 2));
else {
  for (const item of report.scanned)
    console.log([item.path, Math.round(item.bytes / 1024) + " KiB",
      item.license, item.triangles === undefined ? "" :
      item.triangles + " tris / " + item.skins + " skins / " +
      item.animations + " animations"].filter(Boolean).join(" | "));
  if (report.missingOptional.length && !requirePack)
    console.log("Assets facultatifs absents localement : " +
      report.missingOptional.length + " (télécharger avec npm run assets:alpine)");
  for (const err of errors) console.error("[asset audit] " + err);
  console.log("Asset audit: " + (errors.length ? "FAILED" : "OK"));
}
if (errors.length) process.exitCode = 1;
