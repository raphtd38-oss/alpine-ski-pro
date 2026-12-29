import { available, retail } from "../edition";
import type { Course, Discipline, Equipment } from "./types";
import { activeVenetoTerrain, loadVenetoTerrain, MEASURED_SITES, type MeasuredSite, type VenetoTerrain } from "./veneto-terrain";
import { CORRIDOR_LIMITS, loadCortinaSurroundings, measuredCorridor } from "./cortina-surroundings";
import { halfWidthAt } from "./setter-line";
import { corridorNetX, netLine, pisteAxis, pisteNet, type PisteAxis } from "./corridor-geometry";
import { raceSet } from "./race-sets";
import { registerStartHouse, setStartHeading, startPose } from "./start-gate";
import { startLine } from "./race-spline";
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
/** The piste axis polyline of a course (cached per centre-line source:
 * the loaded measured terrain, or the discipline's schematic line). */
const axes = new WeakMap<object, Map<number, PisteAxis>>();
const schematicAxisKeys: Record<string, object> = {};
export function courseAxis(c: AnyCourse): PisteAxis {
  const key = measuredTerrain(c) ?? (schematicAxisKeys[c.id] ??= {});
  let byLength = axes.get(key);
  if (!byLength) axes.set(key, byLength = new Map());
  let axis = byLength.get(c.length);
  if (!axis) byLength.set(c.length, axis = pisteAxis(z => courseCenterX(z, c), -200, c.length + 200, 1));
  return axis;
}
/** Metres left to ski on the snow from station z to the finish line, along the
 * piste axis. Station z is a projection on the start-finish line, 10 to 18 %
 * shorter. The schematic Super-G keeps its official length. */
export function remainingOnSnow(z: number, c: AnyCourse): number {
  if (!c.site) return Math.max(0, c.length - z);
  const axis = courseAxis(c), last = Math.ceil(c.length);
  let left = snowLeft.get(axis);
  if (!left) {
    snowLeft.set(axis, left = new Float64Array(last + 1));
    const point = (at: number) => { const x = courseCenterX(at, c); return [x, terrainHeight(x, at, c), at] as const; };
    let b = point(c.length);
    for (let i = last - 1; i >= 0; i--) {
      const a = point(i);
      left[i] = left[i + 1] + Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
      b = a;
    }
  }
  const at = Math.max(0, Math.min(c.length, z)), i = Math.min(last - 1, Math.floor(at));
  const u = (at - i) / (Math.min(c.length, i + 1) - i);
  return left[i] * (1 - u) + left[i + 1] * u;
}
const snowLeft = new WeakMap<PisteAxis, Float64Array>();
/** Lateral (x) offset of a net from the centre at station z: where the row
 * of constant z meets it (see corridor-geometry.ts). */
export function courseNetX(z: number, side: number, c: Course<"SG" | "SL" | "GS" | "DH">): number {
  if (!c.corridor) return c.width / 2;
  return corridorNetX(courseAxis(c), c.corridor, c.width / 2, courseCenterX(z, c), z, side);
}
/** The net on one side of a measured piste, a point every `step` metres. */
export function courseNetLine(c: Course<"SG" | "SL" | "GS" | "DH">, side: number, from: number, to: number, step: number) {
  return netLine(courseAxis(c), c.corridor, c.width / 2, z => courseCenterX(z, c), from, to, side, step);
}
/** Perpendicular distance outside (+) or inside (-) the safety nets: the
 * true distance to the piste axis minus the corridor half-width. */
export function courseEdgeDistance(x: number, z: number, c: Course<"SG" | "SL" | "GS" | "DH">): number {
  return courseNet(x, z, c).edge;
}
/** The nets near (x, z): distance outside (+) or inside (-), the outward
 * unit normal and the side (-1: towards -x). Physics and rendering use it. */
export function courseNet(x: number, z: number, c: Course<"SG" | "SL" | "GS" | "DH">) {
  if (!c.corridor) {
    // Unmeasured courses (schematic Super-G, placeholders) keep their nets
    // at width / 2 across x from the centre line, as before.
    const local = x - courseCenterX(z, c), side = Math.sign(local) || 1;
    const slope = courseCenterX(z + .5, c) - courseCenterX(z - .5, c), scale = 1 / Math.hypot(1, slope);
    return { edge: Math.abs(local) - c.width / 2, side, nx: side * scale, nz: -side * slope * scale };
  }
  return pisteNet(courseAxis(c), c.corridor, c.width / 2, x, z);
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
    subtitle: retail ? "Super-G · Dolomites" : "Super-G olympique 2026 · Schuss · Duca d'Aosta · Delta · Scarpadon · Rumerlo",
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
    "Descente · départ abaissé à 1 814 m", 1777),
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
 * line, nets on the measured forest edges and rock walls, FIS gates and
 * start house facing the piste. Only one site is loaded at a time. */
export async function configureMeasuredCourse(base: URL, discipline: Discipline) {
  if (!available(discipline)) throw Error("Unavailable course");
  const site = DISCIPLINE_SITE[discipline];
  const [terrain,surroundings]=await Promise.all([loadVenetoTerrain(base,site),loadCortinaSurroundings(base,site)]);
  const c=COURSES[discipline];
  c.site=site;
  c.length=terrain.finishZ; // projected station, NOT the FIS course length
  c.grade=(terrain.meta.startElevation-terrain.meta.finishElevation)/c.length;
  // Nets follow the measured forest edges (ESA WorldCover); width is the maximum.
  c.width=2*CORRIDOR_LIMITS.max;
  c.corridor=measuredCorridor(terrain,surroundings);
  c.gates=raceSet(discipline);
  // The start house faces the measured piste, not the start-finish chord.
  registerStartHouse(c.id);
  setStartHeading(c.id,terrain.startHeading);
  startLine(c.gates,startPose(c.id));
  const turns=c.gates.filter(g=>g.turning!==false).length;
  c.subtitle=`${SOURCE[site]} · ${c.gates.length} portes${retail ? "" : " FIS"} · ${turns} changements de direction`;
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
