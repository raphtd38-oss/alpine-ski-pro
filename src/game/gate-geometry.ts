import type { Gate } from "./types";
import { gateWorld, type PointXZ } from "./gate-frame";

/** Single source of the pole positions of a gate. The renderer
 * (realistic-gates.ts), the pole and banner collisions (poles.ts,
 * banner-contact.ts), the gate judge (gate-frame.ts: the opening is the
 * segment between the two inner poles), the blue dye (fis-blue-dye.ts) and
 * the course audit all read them from here.
 *
 * Gate frame (gate-frame.ts): local X runs along the line between the two
 * inner poles, local Z is the direction a racer crosses that line.
 * - Open (horizontal) gate: local X across the slope.
 * - Vertical (closed) gate: local X along the fall line; the racer crosses it
 *   sideways (ICR 803.3).
 *
 * Speed gates (GS, SG, DH, ICR 901.2.1, 1001.3.1, 701.3.1) have four poles and
 * two panels: on each side an inner pole on the opening and a second pole
 * one panel width further out. Slalom gates (ICR 801.2.1) have two poles,
 * except in Single Pole Slalom (ICR 804, `Gate.singlePole`): there only the
 * turning pole stands, and the outside pole is kept only at the first and
 * last gates, delay gates and combinations (ICR 804.2). */

/** Distance between the two poles of one speed-gate panel (a 0.75 m panel,
 * ICR 701.3.2, plus its fastenings). Also the banner collision width. */
export const PANEL_POLE_SPACING_M = 1.03;
/** The second pole of a panel stands this much uphill of the opening line,
 * so the cloth does not lie exactly in the judged plane. */
export const PANEL_OUTER_POLE_Z_M = -.08;

/** Local-X side (-1 or +1) of the turning pole. Explicit on gates placed by
 * the course setter; older gate sets alternate by id (even ids on +X). */
export function turnSide(g: Gate): -1 | 1 {
  return g.turnSide ?? (g.id % 2 === 0 ? 1 : -1);
}

export type PoleRole = "turning" | "outside";
export interface GatePole extends PointXZ {
  gate: number;
  /** Local-X side of the pole: -1 or +1. */
  side: -1 | 1;
  role: PoleRole;
  /** "inner": on the opening line; "outer": second pole of a speed panel. */
  panel: "inner" | "outer";
  localX: number;
  localZ: number;
}

/** Every pole of a gate, inner poles first, in increasing local X. */
export function gatePoles(g: Gate): GatePole[] {
  const turning = turnSide(g), poles: GatePole[] = [];
  const add = (side: -1 | 1, panel: "inner" | "outer") => {
    if (g.singlePole && side !== turning) return;
    const localX = side * (g.width / 2 + (panel === "outer" ? PANEL_POLE_SPACING_M : 0));
    const localZ = panel === "outer" ? PANEL_OUTER_POLE_Z_M : 0;
    poles.push({ ...gateWorld(g, localX, localZ), gate: g.id, side, role: side === turning ? "turning" : "outside", panel, localX, localZ });
  };
  add(-1, "inner"); add(1, "inner");
  if (g.gateKind !== "slalom") { add(-1, "outer"); add(1, "outer"); }
  return poles;
}

/** Inner pole the racer turns around (the flex pole of ICR 680.2.1.1). */
export function turningPole(g: Gate): PointXZ {
  return gateWorld(g, turnSide(g) * g.width / 2, 0);
}
/** Inner pole on the other end of the opening. */
export function outsidePole(g: Gate): PointXZ {
  return gateWorld(g, -turnSide(g) * g.width / 2, 0);
}

/** Plan distance between the nearest inner poles of two gates. */
export function nearestPoleDistance(a: Gate, b: Gate): number {
  let best = Infinity;
  for (const p of gatePoles(a)) if (p.panel === "inner")
    for (const q of gatePoles(b)) if (q.panel === "inner")
      best = Math.min(best, Math.hypot(p.x - q.x, p.z - q.z));
  return best;
}
