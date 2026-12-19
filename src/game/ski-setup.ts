// Ski workshop: the four settings a racer's service technician changes, each
// mapped onto a parameter the athlete physics really uses
// (src/game/athlete/dynamics.ts):
// - length (m)       -> Equipment.length: contact points along the ski;
//                       a longer ski also steadies the bank (Equipment.stability);
// - sidecut radius   -> Equipment.radius: carved arc R_sidecut·cos(edge);
// - flex (%)         -> Equipment.stiffness: bending stiffness of the ski;
// - side edge angle  -> Equipment.grip: a more acute edge (86°) bites harder
//                       on ice than a 88° edge.
// Limits follow the FIS Specifications for Competition Equipment (men):
// minimum lengths SL 165 cm, GS 193 cm, SG 210 cm, DH 218 cm; minimum radii
// GS 30 m, SG 45 m, DH 50 m (no radius rule in slalom).
import type { Discipline, Equipment } from "./types";

/** Stock ski length (m) and radius (m): the values of EQUIPMENT in course.ts,
 * repeated here so the lobby does not load the terrain modules
 * (tests/ski-setup.test.ts checks they match). */
export const STOCK_SKI: Record<Discipline, { length: number; radius: number }> = {
  SL: { length: 1.65, radius: 12.5 }, GS: { length: 1.93, radius: 30 }, SG: { length: 2.12, radius: 46 }, DH: { length: 2.18, radius: 50 },
};

export interface SkiSetup {
  /** Ski length (m). */
  length: number;
  /** Sidecut radius (m). */
  radius: number;
  /** Bending stiffness relative to the stock ski (%). */
  flex: number;
  /** Side edge angle (degrees; 87° is a 3° side bevel). */
  edgeAngle: number;
}
type Range = readonly [min: number, max: number, step: number];
export interface SetupRanges { length: Range; radius: Range; flex: Range; edgeAngle: Range }

export const SETUP_RANGES: Record<Discipline, SetupRanges> = {
  SL: { length: [1.65, 1.71, .01], radius: [12, 14, .1], flex: [85, 115, 1], edgeAngle: [86, 88, .5] },
  GS: { length: [1.93, 2.00, .01], radius: [30, 35, .5], flex: [85, 115, 1], edgeAngle: [86, 88, .5] },
  SG: { length: [2.10, 2.18, .01], radius: [45, 50, .5], flex: [85, 115, 1], edgeAngle: [86, 88, .5] },
  DH: { length: [2.18, 2.25, .01], radius: [50, 55, .5], flex: [85, 115, 1], edgeAngle: [86, 88, .5] },
};
/** FIS minimum length (m) and radius (m) of each discipline, as shown to the player. */
export const FIS_MINIMUM: Record<Discipline, { length: number; radius?: number }> = {
  SL: { length: 1.65 }, GS: { length: 1.93, radius: 30 }, SG: { length: 2.10, radius: 45 }, DH: { length: 2.18, radius: 50 },
};
/** Grip change per degree of side edge angle below 87° (share). */
const GRIP_PER_DEGREE = .025;
/** Bank steadiness gained per metre of extra length. */
const STABILITY_PER_METRE = .6;

export function defaultSetup(d: Discipline): SkiSetup {
  const e = STOCK_SKI[d];
  return { length: e.length, radius: e.radius, flex: 100, edgeAngle: 87 };
}

const snap = (v: number, [min, max, step]: Range) =>
  +Math.min(max, Math.max(min, Math.round((v - min) / step) * step + min)).toFixed(3);

/** A stored setup made valid: missing or malformed values take the stock
 * value, the rest are clamped to the discipline's range and step. */
export function normalizeSetup(d: Discipline, raw: unknown): SkiSetup {
  const base = defaultSetup(d), r = SETUP_RANGES[d], v = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const pick = (k: keyof SkiSetup) => typeof v[k] === "number" && Number.isFinite(v[k]) ? snap(v[k] as number, r[k]) : base[k];
  return { length: pick("length"), radius: pick("radius"), flex: pick("flex"), edgeAngle: pick("edgeAngle") };
}

export function isStockSetup(d: Discipline, s: SkiSetup) {
  const b = defaultSetup(d);
  return (Object.keys(b) as (keyof SkiSetup)[]).every(k => Math.abs(b[k] - s[k]) < 1e-9);
}

/** The stock race equipment with this setup applied (unchanged when none). */
export function equipmentWithSetup(e: Equipment, setup?: SkiSetup | null): Equipment {
  if (!setup) return e;
  const s = normalizeSetup(e.id, setup);
  return {
    ...e,
    name: `${e.name.replace(/\s\d+$/, "")} ${Math.round(s.length * 100)}`,
    length: s.length,
    radius: s.radius,
    stiffness: e.stiffness * s.flex / 100,
    grip: e.grip * (1 + GRIP_PER_DEGREE * (87 - s.edgeAngle)),
    stability: Math.min(1, Math.max(.6, e.stability + STABILITY_PER_METRE * (s.length - e.length))),
  };
}
