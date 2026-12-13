import type { Course, Discipline, Equipment } from "./types";
import { planaiCenter, planaiHeight } from "./slalom/planai";
import { speedCenter, speedHeight } from "./speed/courses";
import { activeVenetoTerrain, loadVenetoTerrain } from "./veneto-terrain";
import { CORRIDOR_LIMITS, loadCortinaSurroundings, measuredCorridor } from "./cortina-surroundings";
import { buildCortinaSuperG, halfWidthAt } from "./cortina-superg-set";
import { setStartHeading } from "./start-gate";
import {
  CORTINA_2026, SUPER_G_GATE_COUNT, superGRelief, superGCenterX,
  superGGateZ, superGGateCenterX, superGGateWidth, cortinaReferenceElevation,
} from "./superg";

/** Cortina 2026 inspired course; waypoints are a schematic reconstruction,
 * not surveyed GPS. Gate visuals/physics and blue dye stay unchanged. */
export const courseCenterX = (z: number, _course: Course<"SG" | "SL" | "GS" | "DH">): number =>
  _course.id === "SL" ? planaiCenter(z) : _course.id === "GS" || _course.id === "DH" ? speedCenter(_course.id,z) : (activeVenetoTerrain()?.center(z) ?? superGCenterX(z));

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

export const EQUIPMENT: Record<Discipline, Equipment> = {
  SG: {
    id: "SG", name: "Super-G 212", length: 2.12, radius: 46,
    stiffness: 0.92, grip: 1.07, response: 3.8, stability: 0.94,
  },
};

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
};

/** Opt-in experiment only; the production profile remains the default. */
export async function configureVenetoCourse(base: URL) {
  const [terrain,surroundings]=await Promise.all([loadVenetoTerrain(base),loadCortinaSurroundings(base)]);
  const c=COURSES.SG;
  c.length=terrain.finishZ; // projected station, NOT the FIS course length
  c.grade=635/c.length;
  // Nets follow the measured forest edges (ESA WorldCover); width is the maximum.
  c.width=2*CORRIDOR_LIMITS.max;
  c.corridor=measuredCorridor(terrain,surroundings);
  c.gates=buildCortinaSuperG(terrain,c.corridor);
  // The start house faces the measured piste, not the start-finish chord.
  setStartHeading(c.id,terrain.startHeading);
  c.subtitle=`MNT Veneto 5 m · ${c.gates.length} portes FIS · ${c.gates.filter(g=>g.turning!==false).length} changements de direction`;
}

/** Same height field for visible snow, slope normals, physics, jumps and snow dye.
 * z denotes nominal course station, not surveyed 3D arc length. */
export function terrainHeight(x: number, z: number, c: Course<"SG" | "SL" | "GS" | "DH">): number {
  if (c.id === "SL") return planaiHeight(x, z, c.slalomRun ?? 1);
  if(c.id==="GS"||c.id==="DH")return speedHeight(c.id,x,z);
  const measured=activeVenetoTerrain();
  if(measured) return measured.height(x,z);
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
  const measured = c.id === "SG" && activeVenetoTerrain();
  if (measured) return measured.slope(x, z);
  const d = 0.15;
  return [
    (terrainHeight(x + d, z, c) - terrainHeight(x - d, z, c)) / (2 * d),
    (terrainHeight(x, z + d, c) - terrainHeight(x, z - d, c)) / (2 * d),
  ];
}
