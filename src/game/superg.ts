export { startPushAcceleration } from "./start-gate";
/**
 * Olympia delle Tofane, Cortina d'Ampezzo — reference-derived playable rebuild.
 * FIS 12 February 2026 women's Super-G: 2195m -> 1560m, 635m drop, 2105m.
 * IMPORTANT: horizontal waypoints and crests are ORIGINAL SCHEMATIC placements,
 * not surveyed gate coordinates, GNSS or a laser-scanned course.
 */
export const CORTINA_2026 = {
  venue: "Tofane Alpine Skiing Centre",
  run: "Olympia delle Tofane",
  discipline: "SG",
  date: "2026-02-12",
  startElevationM: 2195,
  finishElevationM: 1560,
  verticalDropM: 635,
  officialCourseLengthM: 2105,
  officialGates: 43,
  officialTurningGates: 39,
  accuracy: "schematic visual reconstruction; no surveyed race route or gate coordinates",
} as const;

/** Nominal race stations and transverse displacement in metres. */
export const CORTINA_TURN_WAYPOINTS = [
  { z: 0, x: 0, name: "Départ Super-G — Schuss" },
  { z: 90, x: -4, name: "Approche de la gorge" },
  { z: 195, x: 1, name: "Schuss — couloir rocheux" },
  { z: 295, x: 24, name: "Saut Duca d'Aosta" },
  { z: 375, x: -10, name: "Sortie Duca" },
  { z: 495, x: -48, name: "Traversée haute" },
  { z: 590, x: -72, name: "Entrée du Delta" },
  { z: 685, x: -32, name: "Delta — courbe aveugle" },
  { z: 780, x: 42, name: "Relance vers le Curvone" },
  { z: 875, x: 107, name: "Gran Curvone — ouverture" },
  { z: 970, x: 120, name: "Gran Curvone — grande courbe" },
  { z: 1070, x: 69, name: "Scarpadon — changement de pente" },
  { z: 1180, x: -17, name: "Scarpadon — plongée" },
  { z: 1270, x: -77, name: "Festis" },
  { z: 1380, x: -86, name: "Pale di Rumerlo — entrée" },
  { z: 1470, x: -37, name: "Traversée de Rumerlo" },
  { z: 1580, x: 21, name: "Pale di Rumerlo" },
  { z: 1660, x: 36, name: "Passage de forêt" },
  { z: 1760, x: -14, name: "Diagonale finale — entrée" },
  { z: 1850, x: -79, name: "Diagonale finale" },
  { z: 1935, x: -81, name: "Avant le dentino" },
  { z: 2010, x: -38, name: "Dentino — saut final" },
  { z: 2070, x: -6, name: "Schuss d'arrivée" },
  { z: 2105, x: 0, name: "Arrivée Rumerlo" },
] as const;

/**
 * First reference-profile pass. The event organizer's section chart is for
 * the older 2160 m start; Olympic timing fixes the true endpoints. Stations
 * here are adapted to the game's coordinate system, not a surveyed DEM.
 * Keep the Schuss steep, the Duca bench distinct, the Scarpadon staircase
 * legible, and the final wall separate from the finish outrun.
 */
export const CORTINA_ELEVATION_WAYPOINTS = [
  [0, 2195], [28, 2190], [66, 2176], [102, 2155], [158, 2116],
  [192, 2095], [250, 2085], [315, 2073], [390, 2050], [450, 2046],
  [625, 1981], [707, 1948], [880, 1869], [1030, 1818], [1108, 1783],
  [1322, 1723], [1380, 1720], [1650, 1640], [1850, 1594],
  [1987, 1575], [2037, 1568], [2105, 1560],
] as const;

function interpolateSmooth(points: readonly (readonly [number, number])[], z: number): number {
  const n = points.length;
  if (!Number.isFinite(z)) return points[0][1];
  if (z <= points[0][0]) {
    const [a, b] = points;
    return a[1] + (b[1] - a[1]) * (z - a[0]) / (b[0] - a[0]);
  }
  for (let i = 0; i < n - 1; i++) {
    const a = points[i], b = points[i + 1];
    if (z > b[0]) continue;
    const h = b[0] - a[0];
    const before = points[Math.max(0, i - 1)];
    const after = points[Math.min(n - 1, i + 2)];
    const m0 = (b[1] - before[1]) / (b[0] - before[0]);
    const m1 = (after[1] - a[1]) / (after[0] - a[0]);
    const t = (z - a[0]) / h;
    const t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * a[1] +
      (t3 - 2 * t2 + t) * h * m0 +
      (-2 * t3 + 3 * t2) * b[1] +
      (t3 - t2) * h * m1;
  }
  const a = points[n - 2], b = points[n - 1];
  return b[1] + (z - b[0]) * (b[1] - a[1]) / (b[0] - a[0]);
}
const CENTER_KNOTS: readonly (readonly [number, number])[] =
  CORTINA_TURN_WAYPOINTS.map(p => [p.z, p.x] as const);
export const SUPER_G_CENTRE_KNOTS = CENTER_KNOTS;
export function superGCenterX(z: number): number {
  return interpolateSmooth(CENTER_KNOTS, z);
}
export function cortinaReferenceElevation(z: number): number {
  if (z <= CORTINA_2026.officialCourseLengthM)
    return interpolateSmooth(CORTINA_ELEVATION_WAYPOINTS, z);
  // Blend the line's tangent into a flat, unobstructed braking runout.
  const [a, b] = CORTINA_ELEVATION_WAYPOINTS.slice(-2);
  const initialGrade = (b[1] - a[1]) / (b[0] - a[0]);
  const distance = z - b[0];
  const blendM = 30;
  const finalGrade = -0.024;
  return b[1] + finalGrade * distance +
    (initialGrade - finalGrade) * blendM * (1 - Math.exp(-distance / blendM));
}

export const SUPER_G_ROLLERS = [
  { z: 316, width: 13, height: 4.7, name: "Salto Duca d'Aosta" },
  { z: 675, width: 19, height: 4.6, name: "Delta — cassure" },
  { z: 1085, width: 17, height: 4.9, name: "Scarpadon" },
  { z: 1415, width: 20, height: 4.5, name: "Pale di Rumerlo" },
  { z: 1685, width: 20, height: 4.2, name: "Rumerlo — replat" },
] as const;

export const CORTINA_DENTINO = { z: 1995, width: 8.5, height: 3.2, name: "Dentino" } as const;

const COMPRESSION_ZONES = [
  { z: 245, width: 31, depth: 1.5 },
  { z: 550, width: 41, depth: 2.5 },
  { z: 932, width: 50, depth: 2.7 },
  { z: 1204, width: 42, depth: 2.2 },
  { z: 1530, width: 44, depth: 2.1 },
] as const;
const gaussian = (z: number, c: number, w: number): number => {
  const t = (z - c) / w; return Math.exp(-0.5 * t * t);
};
export function superGRelief(z: number): number {
  let h = 0;
  const taper = Math.max(0, Math.min(1, z / 40, (CORTINA_2026.officialCourseLengthM - z) / 40));
  h += taper * (0.28 * Math.sin(z * 0.019) + 0.18 * Math.sin(z * 0.043 + 0.6));
  for (const r of SUPER_G_ROLLERS) h += r.height * gaussian(z, r.z, r.width);
  for (const c of COMPRESSION_ZONES) h -= c.depth * gaussian(z, c.z, c.width);
  h += CORTINA_DENTINO.height * gaussian(z, CORTINA_DENTINO.z, CORTINA_DENTINO.width);
  return h;
}
export function shouldLaunchAtCrest(
  courseId: string, speed: number, curvature: number,
  grounded: boolean,
): boolean {
  return courseId === "SG" && grounded && speed > 18 &&
    curvature < -0.017 &&
    1 + (speed * speed * curvature) / 9.81 < 0.25;
}
export const SUPER_G_LANDING_CLEARANCE = 80;
export const SUPER_G_TAKEOFF_CLEARANCE = 18;
export const SUPER_G_MIN_GATE_SPACING = 36;
/** 42 authored playable gates requested by the owner. These are NOT the
 * official 43 gates in the 2026 result sheet. Leave all roller landing zones
 * clear and vary spacing within each section; no gate is placed in flight. */
export const SUPER_G_GATE_COUNT = 42;
const GATE_SECTIONS = [
  [55, 296, 7], [397, 656, 8], [756, 1066, 9],
  [1166, 1396, 7], [1496, 1666, 5], [1766, 1968, 5],
] as const;
const turnStations = GATE_SECTIONS.flatMap(([start,end,count]) => {
  const weights = Array.from({length: count - 1}, (_, i) =>
    0.15 + Math.pow(0.5 + 0.5 * Math.sin(start * .01 + i * 1.7), 2));
  const sum = weights.reduce((a,b) => a+b, 0);
  const extra = end - start - (count - 1) * SUPER_G_MIN_GATE_SPACING;
  let z = start;
  return [z, ...weights.map(w => (z += SUPER_G_MIN_GATE_SPACING + extra * w / sum))];
});
// The final pair catches the skier after the Dentino landing and points at
// the timing arch. Previously 137 m of turning piste followed the last flags.
export const SUPER_G_GATE_STATIONS: readonly number[] = [...turnStations, 2078];

/**
 * Horizontal racing line, in metres in the same frame as the terrain. Several
 * flag pairs describe one arc. Entries to crests already point at the landing.
 * The start leads onto a deliberate left-right line, not a straight corridor.
 */
const RACE_LINE: readonly (readonly [number, number])[] = [
  [0, 0], [55, -3.2], [102, -12], [145, -8], [191, 6], [231, 12],
  [256, 8.5], [292, 11.2], [315, 10.3],
  [375, -9], [490, -45], [575, -61], [625, -55], [680, -30],
  [780, 42], [870, 98], [940, 111], [990, 104], [1065, 65],
  [1180, -15], [1270, -65], [1340, -80], [1390, -74], [1470, -38],
  [1575, 15], [1640, 26], [1680, 21], [1750, -12], [1850, -68],
  [1905, -77], [1945, -69], [2010, -38], [2070, -9], [2105, 0],
];

export function superGGateCenterX(z: number): number {
  return interpolateSmooth(RACE_LINE, z);
}

/** Clear opening between the two inner poles, measured across the piste.
 * Give the run-in and both ends of a jump room for a line off centre. */
export function superGGateWidth(z: number): number {
  if (z <= 62) return 22;
  if (z <= 245) return 19.5;
  const nearCrest = SUPER_G_ROLLERS.some(crest =>
    z >= crest.z - 65 && z <= crest.z + SUPER_G_LANDING_CLEARANCE + 50);
  const opening = nearCrest || z >= 1900 ? 22 : 19;
  // Gates are rendered and judged on z planes. On a diagonal traverse the
  // skier sees a narrower gap unless its width is projected onto that plane.
  const slope = (superGGateCenterX(z + 5) - superGGateCenterX(z - 5)) / 10;
  return opening * Math.hypot(1, slope);
}

export function superGGateZ(index: number): number {
  return SUPER_G_GATE_STATIONS[Math.max(0, Math.min(SUPER_G_GATE_COUNT - 1,
    Math.floor(Number.isFinite(index) ? index : 0)))];
}
export type SuperGSector = "spruce" | "glacier" | "canyon" | "finish";
export function superGSector(z: number): SuperGSector {
  if (z < 480) return "glacier";
  if (z < 1100) return "canyon";
  if (z < 1700) return "spruce";
  return "finish";
}
