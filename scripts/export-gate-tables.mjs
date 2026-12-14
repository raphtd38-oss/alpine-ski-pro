// Per-gate tables of the four measured courses (docs/traces/*.csv, *.json):
// the poles as drawn, collided and judged, the terrain under them, the
// racing line and the blue dye, with the FIS limits of the ICR (17 Nov 2026)
// applied to each gate. Run: node scripts/export-gate-tables.mjs
import { createServer } from "vite";
import { readFileSync, mkdirSync, writeFileSync } from "fs";

globalThis.fetch = async url => {
  const bytes = readFileSync("public/terrain/" + String(url).split("/").pop());
  return { ok: true, json: async () => JSON.parse(bytes.toString()),
    arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) };
};

const server = await createServer({ server: { middlewareMode: true }, appType: "custom", logLevel: "error" });
const { COURSES, configureMeasuredCourse } = await server.ssrLoadModule("/src/game/course.ts");
const { auditCourse } = await server.ssrLoadModule("/src/game/course-audit.ts");

const combined = (a, b) => (a.combinationKind === "hairpin" || a.combinationKind === "vertical") &&
  a.combinationKind === b.combinationKind && a.combinationIndex === b.combinationIndex;
/** FIS rule for one gate: [width range, distance check, text]. */
function fis(d, g, prev) {
  const notes = [];
  const width = d === "SL" ? [4, 6] : d === "GS" ? [4, 8] : d === "SG" ? (g.type === "vertical" ? [8, 12] : [6, 8]) : [8, Infinity];
  const article = { SL: "801.2.3", GS: "901.2.3", SG: "1001.3.3", DH: "701.3.3" }[d];
  // ICR 804: a Single Pole Slalom gate has no outside pole, so no width.
  if (!g.singlePole && (g.width < width[0] - 1e-6 || g.width > width[1] + 1e-6)) notes.push(`largeur ${g.width.toFixed(2)} m hors ${width[0]}-${width[1]} m (ICR ${article})`);
  let rule = "";
  if (prev) {
    if (d === "SL" && combined(prev, g)) {
      rule = "0,75-1 m entre portes de la combinaison (ICR 801.2.3)";
      if (g.nearestPoleDistance < .72 || g.nearestPoleDistance > 1.03) notes.push(`écart ${g.nearestPoleDistance.toFixed(2)} m`);
    } else {
      const delay = g.combinationKind === "delay";
      const [lo, hi, text] = d === "SL" ? (delay ? [13, 18, "porte de retard 13-18 m (ICR 801.2.3)"] : [6, 13, "6-13 m (ICR 801.2.3)"])
        : d === "GS" ? [10, Infinity, "≥ 10 m (ICR 901.2.3)"]
        : d === "SG" ? (delay ? [15, Infinity, "porte de retard ≥ 15 m (ICR 1003.1.1)"] : [25, Infinity, "≥ 25 m (ICR 1001.3.4)"])
        : [0, Infinity, "pas d'intervalle imposé (ICR 703.1)"];
      rule = text;
      if (g.turningPoleDistance < lo - .05 || g.turningPoleDistance > hi + .05) notes.push(`piquets de virage à ${g.turningPoleDistance.toFixed(1)} m`);
    }
  }
  if (g.netClearance < 2) notes.push(`piquet à ${g.netClearance.toFixed(1)} m du filet`);
  // Gate 1 is centred on the line out of the start: no direction change.
  if ((d === "SG" || d === "DH") && g.type !== "glide" && g.n > 1 && (g.dyeToTurningPole === null || g.dyeToTurningPole > .005))
    notes.push("marquage bleu ne touchant pas le piquet de virage");
  return { rule, ok: notes.length === 0, notes };
}

const SITE = { SL: "planai-schladming", GS: "adelboden", SG: "cortina", DH: "wengen" };
const columns = ["porte", "type", "piquet_unique", "combinaison", "virage", "largeur_m",
  "piquet_virage_x", "piquet_virage_z", "piquet_virage_alt_m", "piquet_ext_x", "piquet_ext_z", "piquet_ext_alt_m",
  "dist_piquets_virage_3d_m", "dist_piquets_virage_plan_m", "dist_piquets_proches_m", "decalage_lateral_m",
  "pente_deg", "devers_deg", "cap_deg", "ligne_de_pente_deg", "orientation_vs_pente_deg", "marge_filet_m",
  "rayon_ligne_m", "ligne_piquet_m", "vitesse_3g_kmh", "marquage_piquet_m", "marques_trous", "regle_fis", "conforme", "ecarts"];
mkdirSync("docs/traces", { recursive: true });
const summary = [];
for (const d of ["SL", "GS", "SG", "DH"]) {
  await configureMeasuredCourse(new URL("http://localhost/terrain/"), d);
  const audit = auditCourse(COURSES[d]);
  const rows = audit.map((g, i) => ({ ...g, fis: fis(d, g, audit[i - 1]) }));
  const f = (v, n = 2) => v === null || v === undefined ? "" : typeof v === "number" ? v.toFixed(n) : String(v);
  const csv = [columns.join(",")];
  for (const g of rows) {
    const tp = g.poles.find(p => p.role === "turning" && p.panel === "inner"), op = g.poles.find(p => p.role === "outside" && p.panel === "inner");
    // Single Pole Slalom gate (ICR 804): no outside pole, no width.
    csv.push([g.n, g.type, g.singlePole ? "oui" : "non", g.combination, g.turn === "left" ? "gauche" : "droite", f(op ? g.width : null),
      f(tp.x), f(tp.z), f(tp.y), f(op?.x), f(op?.z), f(op?.y),
      f(g.turningPoleDistance, 1), f(g.turningPoleDistancePlan, 1), f(g.nearestPoleDistance), f(g.lateralOffset, 1),
      f(g.slopeDeg, 1), f(g.deversDeg, 1), f(g.headingDeg, 1), f(g.fallLineDeg, 1), f(g.orientationDeg, 1), f(g.netClearance, 1),
      f(g.lineRadius, 1), f(g.lineToTurningPole), f(g.speedAt3gKmh, 0), f(g.dyeToTurningPole, 3), g.poleMarks,
      `"${g.fis.rule}"`, g.fis.ok ? "oui" : "non", `"${g.fis.notes.join("; ")}"`].join(","));
  }
  const name = `docs/traces/${d}-${SITE[d]}`;
  writeFileSync(`${name}.csv`, csv.join("\n") + "\n");
  writeFileSync(`${name}.json`, JSON.stringify({ discipline: d, site: SITE[d], course: COURSES[d].name,
    source: "Positions calculées par src/game/course-setter.ts sur le terrain mesuré ; positions réelles des portes 2026 non publiées.",
    gates: rows }, null, 1) + "\n");
  const bad = rows.filter(g => !g.fis.ok);
  summary.push(`${d}: ${rows.length} portes, ${bad.length} écart(s)${bad.length ? " : " + bad.map(g => `#${g.n} ${g.fis.notes.join(", ")}`).join(" | ") : ""}`);
}
await server.close();
console.log(summary.join("\n"));
