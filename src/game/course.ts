import type { Course, Discipline, Equipment } from "./types";
import { planaiCenter, planaiHeight } from "./slalom/planai";
import { speedCenter, speedHeight } from "./speed/courses";
import { activeVenetoTerrain, estimatedVenetoGates, loadVenetoTerrain } from "./veneto-terrain";
import {
  CORTINA_2026, SUPER_G_GATE_COUNT, superGRelief, superGCenterX,
  superGGateZ, superGGateCenterX, superGGateWidth, cortinaReferenceElevation,
} from "./superg";

/** Cortina 2026 inspired course; waypoints are a schematic reconstruction,
 * not surveyed GPS. Gate visuals/physics and blue dye stay unchanged. */
export const courseCenterX = (z: number, _course: Course<"SG" | "SL" | "GS" | "DH">): number =>
  _course.id === "SL" ? planaiCenter(z) : _course.id === "GS" || _course.id === "DH" ? speedCenter(_course.id,z) : (activeVenetoTerrain()?.center(z) ?? superGCenterX(z));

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
  const terrain=await loadVenetoTerrain(base);
  const c=COURSES.SG;
  c.length=terrain.finishZ; // projected station, NOT the FIS course length
  c.grade=635/c.length;
  c.width=76;
  c.gates=estimatedVenetoGates(terrain);
  c.subtitle=`V4 · MNT Veneto 5 m préparé · ${c.gates.length} portes adaptées au relief`;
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
