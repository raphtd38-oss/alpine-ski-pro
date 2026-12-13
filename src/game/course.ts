import type { Course, Discipline, Equipment } from "./types";
import { activeVenetoTerrain, loadVenetoTerrain, MEASURED_SITES, type MeasuredSite, type VenetoTerrain } from "./veneto-terrain";
import { CORRIDOR_LIMITS, loadCortinaSurroundings, measuredCorridor } from "./cortina-surroundings";
import { buildGateSet, halfWidthAt } from "./cortina-superg-set";
import { GATE_SETS } from "./measured-gate-sets";
import { registerStartHouse, setStartHeading } from "./start-gate";
import {
  CORTINA_2026, SUPER_G_GATE_COUNT, superGRelief, superGCenterX,
  superGGateZ, superGGateCenterX, superGGateWidth, cortinaReferenceElevation,
} from "./superg";

type AnyCourse = Course<"SG" | "SL" | "GS" | "DH">;
/** Measured site of a course: its own, or Cortina for any Super-G. */
export const courseSite = (c: AnyCourse): MeasuredSite | undefined =>
  c.site ?? (c.id === "SG" ? "cortina" : undefined);
/** The measured terrain this course is drawn and simulated on, if loaded. */
export const measuredTerrain = (c: AnyCourse): VenetoTerrain | undefined => {
  const site = courseSite(c);
  return site ? activeVenetoTerrain(site) : undefined;
};

/** Centre line. Measured courses follow the OSM piste axis; the unmeasured
 * Super-G keeps the schematic Cortina reconstruction (not surveyed GPS);
 * any other unmeasured course is straight. */
export const courseCenterX = (z: number, c: AnyCourse): number =>
  measuredTerrain(c)?.center(z) ?? (c.id === "SG" ? superGCenterX(z) : 0);

/** Distance from the centre line to the safety nets on one side (side < 0:
 * towards -x). Measured courses carry a corridor; others keep width / 2. */
export function courseHalfWidth(z: number, side: number, c: Course<"SG" | "SL" | "GS" | "DH">): number {
  return halfWidthAt(c.corridor, z, side, c.width / 2);
}
/** Lateral (x) offset of a net from the centre at station z. The corridor is
 * measured perpendicular to the piste, so a traverse widens it in x. */
export function courseNetX(z: number, side: number, c: Course<"SG" | "SL" | "GS" | "DH">): number {
  if (!c.corridor) return c.width / 2;
  const m = (courseCenterX(z + 1, c) - courseCenterX(z - 1, c)) / 2;
  return courseHalfWidth(z, side, c) * Math.hypot(1, m);
}
/** Perpendicular distance outside (+) or inside (-) the safety nets. */
export function courseEdgeDistance(x: number, z: number, c: Course<"SG" | "SL" | "GS" | "DH">): number {
  const local = x - courseCenterX(z, c);
  if (!c.corridor) return Math.abs(local) - c.width / 2;
  const m = (courseCenterX(z + 1, c) - courseCenterX(z - 1, c)) / 2;
  return Math.abs(local) / Math.hypot(1, m) - courseHalfWidth(z, local, c);
}

/** Race skis. FIS minimum radii (Alpine equipment rules, men): SL 1.65 m
 * (no radius rule), GS 30 m, SG 45 m, DH 50 m. */
export const EQUIPMENT: Record<Discipline, Equipment> = {
  SG: {
    id: "SG", name: "Super-G 212", length: 2.12, radius: 46,
    stiffness: 0.92, grip: 1.07, response: 3.8, stability: 0.94,
  },
  SL: {
    id: "SL", name: "Precision 165", length: 1.65, radius: 12.5,
    stiffness: .78, grip: 1.08, response: 6.8, stability: .78,
  },
  GS: {
    id: "GS", name: "Giant 193", length: 1.93, radius: 30,
    stiffness: .88, grip: 1.09, response: 5.5, stability: .90,
  },
  DH: {
    id: "DH", name: "Downhill 218", length: 2.18, radius: 50,
    stiffness: .96, grip: 1.05, response: 3.3, stability: .96,
  },
};

/** Placeholder until configureMeasuredCourse has loaded the site: a straight
 * course of the documented length and drop, with no gates. */
const unmeasured = (id: "SL" | "GS" | "DH", site: MeasuredSite, name: string, subtitle: string, length: number): Course => ({
  id, site, name, subtitle, length,
  grade: (MEASURED_SITES[site].startElevation - MEASURED_SITES[site].finishElevation) / length,
  width: 2 * CORRIDOR_LIMITS.max, gates: [],
});

export const COURSES: Record<Discipline, Course> = {
  SG: {
    id: "SG",
    name: "Cortina d'Ampezzo — Olympia delle Tofane",
    subtitle: "Super-G olympique 2026 · Schuss · Duca d'Aosta · Delta · Scarpadon · Rumerlo",
    length: CORTINA_2026.officialCourseLengthM,
    grade: CORTINA_2026.verticalDropM / CORTINA_2026.officialCourseLengthM,
    width: 62,
    // 42 authored playable groups; exact reference gate coordinates unavailable.
    // Official 43 gate coordinates are not surveyed here.
    gates: Array.from({ length: SUPER_G_GATE_COUNT }, (_, i) => {
      const z = superGGateZ(i);
      return {
        id: i,
        x: superGGateCenterX(z),
        z,
        width: superGGateWidth(z),
      };
    }),
  },
  SL: unmeasured("SL", "planai", "Schladming — Planai",
    "Slalom · WM-Herrenstrecke · Nightrace", 466),
  GS: unmeasured("GS", "adelboden", "Adelboden — Chuenisbärgli",
    "Slalom géant · Weltcup-Piste", 1225),
  DH: unmeasured("DH", "wengen", "Wengen — Lauberhorn",
    "Descente · départ réduit au Hundschopf (2026)", 2080),
};

/** Site of each discipline's course. */
export const DISCIPLINE_SITE: Readonly<Record<Discipline, MeasuredSite>> = Object.freeze({
  SG: "cortina", SL: "planai", GS: "adelboden", DH: "wengen",
});
/** Disciplines whose terrain is always the measured site (no analytic course). */
export const measuredOnly = (d: Discipline) => d !== "SG";

/** Cortina Super-G on the Veneto 5 m terrain. */
export async function configureVenetoCourse(base: URL) {
  return configureMeasuredCourse(base, "SG");
}

const SOURCE: Readonly<Record<MeasuredSite, string>> = Object.freeze({
  cortina: "MNT Veneto 5 m", planai: "DGM Österreich 10 m → 5 m",
  adelboden: "swissALTI3D 2 m → 5 m", wengen: "swissALTI3D 2 m → 5 m",
});

/** Loads a discipline's measured site and sets its course on it: centre
 * line, nets on the measured forest edges and rock walls, FIS gate set and
 * start house facing the piste. Only one site is loaded at a time. */
export async function configureMeasuredCourse(base: URL, discipline: Discipline) {
  const site = DISCIPLINE_SITE[discipline];
  const [terrain,surroundings]=await Promise.all([loadVenetoTerrain(base,site),loadCortinaSurroundings(base,site)]);
  const c=COURSES[discipline];
  c.site=site;
  c.length=terrain.finishZ; // projected station, NOT the FIS course length
  c.grade=(terrain.meta.startElevation-terrain.meta.finishElevation)/c.length;
  // Nets follow the measured forest edges (ESA WorldCover); width is the maximum.
  c.width=2*CORRIDOR_LIMITS.max;
  c.corridor=measuredCorridor(terrain,surroundings);
  c.gates=buildGateSet(terrain,c.corridor,GATE_SETS[discipline]);
  // The start house faces the measured piste, not the start-finish chord.
  registerStartHouse(c.id);
  setStartHeading(c.id,terrain.startHeading);
  const turns=c.gates.filter(g=>g.turning!==false).length;
  c.subtitle=`${SOURCE[site]} · ${c.gates.length} portes FIS · ${turns} changements de direction`;
  return c;
}

/** Same height field for visible snow, slope normals, physics, jumps and snow dye.
 * z denotes nominal course station, not surveyed 3D arc length. */
export function terrainHeight(x: number, z: number, c: Course<"SG" | "SL" | "GS" | "DH">): number {
  const measured=measuredTerrain(c);
  if(measured) return measured.height(x,z);
  if(c.id!=="SG") return -c.grade*z;
  const localX = x - courseCenterX(z, c);
  const shoulder = c.width / 2;
  const outside = Math.max(0, Math.abs(localX) - shoulder);
  // Keep the racing corridor clear, build a high Dolomite shoulder outside it.
  const bank = Math.pow(outside, 1.22) * (
    z < 450 ? 0.35 : z < 1200 ? 0.22 : 0.115
  );
  const direction = Math.sin(z * 0.006 + 0.3);
  const crossfall = Math.max(-1, Math.min(1, localX / 37)) *
    (0.66 * direction + 0.31 * Math.sin(z * 0.017 + 1.1));
  const taper = Math.max(0, Math.min(1, z / 35, (c.length - z) / 35));
  const waves = taper * (
    0.32 * Math.sin(z * 0.029 + 0.1) +
    0.12 * Math.sin(z * 0.064 + 0.3)
  );
  return cortinaReferenceElevation(z) - CORTINA_2026.startElevationM +
    superGRelief(z) + bank + taper * crossfall + waves +
    taper * 0.075 * Math.sin(localX * 0.1);
}

export function gradient(x: number, z: number, c: Course<"SG" | "SL" | "GS" | "DH">): [number, number] {
  const measured = measuredTerrain(c);
  if (measured) return measured.slope(x, z);
  const d = 0.15;
  return [
    (terrainHeight(x + d, z, c) - terrainHeight(x - d, z, c)) / (2 * d),
    (terrainHeight(x, z + d, c) - terrainHeight(x, z - d, c)) / (2 * d),
  ];
}
