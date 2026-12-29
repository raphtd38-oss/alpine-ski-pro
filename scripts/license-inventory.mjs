// Rebuild the per-file appendix from the checkout and both exact npm locks.
// npm run prebuild && npm run assets:alpine before refreshing this file.
import { readFileSync, readdirSync, writeFileSync, existsSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";
const json = (path) => JSON.parse(readFileSync(path, "utf8"));
let body = `# Inventaire par fichier

Généré par scripts/license-inventory.mjs. Chaque référence renvoie à la ligne du [registre](../ASSET_LICENSES.md), qui porte auteur, source, droits, mentions et suite. Les empreintes identifient les versions contrôlées. Aucune entrée inconnue n'est autorisée implicitement.

| Fichier | Registre | SHA-256 |
|---|---|---|
`;
function classify(f) {
  if (f.endsWith("NOTICE.txt")) return "Avis";
  if (f.includes("/mountains/")) return "Panoramas";
  if (f.includes("/terrain/")) {
    if (/context|landcover/.test(f)) return "Environs";
    return (
      (f.includes("cortina")
        ? "Veneto"
        : f.includes("planai")
          ? "Planai"
          : "Suisse") + (f.endsWith(".json") ? " + Axes" : "")
    );
  }
  if (f.includes("alpine/")) return f.endsWith(".glb") ? "Village CC0" : "PBR";
  if (f.includes("/audio/"))
    return f.endsWith(".mp3") ? "ElevenLabs" : "Synthèse";
  if (f.endsWith("icon.svg") || f.endsWith(".ico")) return "Identité";
  if (f.includes("/racer/")) return "Athlète";
  if (f.includes("/people/")) return "Personnes";
  if (f.includes("/forest/")) return "Forêt";
  if (f.endsWith("hut.glb")) return "Cabane";
  if (f.endsWith("mats.glb") || f.endsWith("arena.glb"))
    return "Matelas et arrivée";
  if (f.endsWith("houses.webp")) return "Maisons";
  throw Error("Ressource à qualifier " + f);
}
const files = readdirSync("public", { recursive: true, withFileTypes: true })
  .filter((e) => e.isFile())
  .map((e) => join(e.parentPath, e.name).replaceAll("\\", "/"));
if (
  !files.includes("public/audio/pole-return.wav") ||
  files.filter((f) => f.startsWith("public/assets/alpine/")).length !== 15
)
  throw Error(
    "Run npm run prebuild and npm run assets:alpine -- --strict first",
  );
for (const file of [...files, "desktop/icon.ico"].sort()) {
  body +=
    "| `" +
    file +
    "` | " +
    classify(file) +
    " | `" +
    createHash("sha256").update(readFileSync(file)).digest("hex") +
    "` |\n";
}
body += `
## Modules npm

La source de chaque archive, son intégrité et ses dépendances sont verrouillées dans le fichier indiqué. Le titulaire, lorsqu’il est disponible localement, est celui de la métadonnée auteur. Conserver les avis originaux, notamment les mentions MIT, BSD et Apache et les licences OFL. Les outils de construction restent hors du paquet. ORANGE indique une vérification encore nécessaire si le module est redistribué.

| Verrou | Chemin | Version | Auteur déclaré | Licence déclarée | Registre |
|---|---|---|---|---|---|
`;
for (const dir of ["", "desktop/"]) {
  const lock = dir + "package-lock.json";
  for (const [key, p] of Object.entries(json(lock).packages)) {
    if (!key) continue;
    const path = dir + key + "/package.json";
    const author = existsSync(path) ? json(path).author : null;
    const name =
      typeof author === "string" ? author.split("<")[0].trim() : author?.name;
    const registry =
      key === "node_modules/playcanvas"
        ? "PlayCanvas"
        : key.includes("/@fontsource/")
          ? "Barlow"
          : p.dev
            ? "Outils"
            : "Types";
    body +=
      "| " +
      lock +
      " | [" +
      key +
      "](" +
      p.resolved +
      ") | " +
      p.version +
      " | " +
      (name || "—").replaceAll("|", "/") +
      " | " +
      (p.license || "À établir") +
      " | " +
      registry +
      " |\n";
  }
}
writeFileSync("commercial/INVENTAIRE.md", body);
