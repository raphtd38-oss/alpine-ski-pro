import { gateLocal, gateWorld } from "./gate-frame";
import type { Gate, SkierState } from "./types";
import { clamp } from "./types";
import { BANNER_CRITICAL_DEPTH, contactLevel, type ContactLevel, type ContactBody } from "./crash";

/**
 * Legal Super-G passage is through the clear corridor between inner poles.
 * The two speed gate banners are cloth OUTSIDE that corridor, not ghost meshes.
 * A shallow strike folds the banner down. Once more than 30% of the cloth width
 * is penetrated by the skier centre, the racer loses balance and crashes.
 *
 * The contact is resolved in the fixed 120 Hz simulation, NEVER from rendered
 * mesh polygons (render FPS and animation LOD must not affect race outcomes).
 */
export const BANNER_PANEL_WIDTH_M = 1.03;
export const BANNER_GRAZE_REACH_M = 0.43;
/** Gameplay tuning, not a FIS rule. */
export const BANNER_CRASH_THRESHOLD = BANNER_CRITICAL_DEPTH;
export const BANNER_CONTACT_HALF_DEPTH_M = 0.19;
export const BANNER_MAX_SKIER_HEIGHT_M = 2.05;
export const GATE_CRASH_DURATION_S = 3.15;

export interface BannerContact {
  gateId: number;
  side: -1 | 1;
  penetration: number;
  crash: boolean;
  level: ContactLevel;
  body: ContactBody;
  normalSpeed: number;
  x: number;
  z: number;
  /** Hit near the inner edge produces 0, at the far edge produces 1. */
  fabricDepth: number;
}

/**
 * Checks a swept skier path against the plane of the physical fabric.
 * Works with >60km/h gate crossings; a point-only test could tunnel.
 * Does NOT consider the open middle corridor a wall.
 */
export function detectBannerContact(
  before: Pick<SkierState, "x" | "z" | "height">,
  after: Pick<SkierState, "x" | "z" | "height"> & Partial<Pick<SkierState, "vx" | "vz">>,
  gate: Gate,
): BannerContact | null {
  if (gate.gateKind === "slalom") return null;
  if (!Number.isFinite(before.x + before.z + before.height +
    after.x + after.z + after.height + gate.x + gate.z + gate.width)) return null;

  const a=gateLocal(gate,before),b=gateLocal(gate,after);
  const planeZ = -0.04;
  if (Math.max(a.z, b.z) < planeZ - BANNER_CONTACT_HALF_DEPTH_M ||
      Math.min(a.z, b.z) > planeZ + BANNER_CONTACT_HALF_DEPTH_M)
    return null;

  const dz = b.z - a.z;
  let t = 0;
  if (Math.abs(dz) > 1e-8) {
    t = clamp((planeZ - a.z) / dz, 0, 1);
  } else {
    // A skier who moves sideways at the banner plane may also hit the cloth.
    if (Math.abs(b.z - planeZ) > BANNER_CONTACT_HALF_DEPTH_M) return null;
    t = 0.5;
  }
  const x = a.x + (b.x - a.x) * t;
  const world=gateWorld(gate,x,planeZ);
  const height = before.height + (after.height - before.height) * t;
  if (height > BANNER_MAX_SKIER_HEIGHT_M) return null;

  let best: BannerContact | null = null;
  for (const side of [-1, 1] as const) {
    const innerX = side * gate.width / 2;
    const fabricDepth = side * (x - innerX);
    if (fabricDepth < -BANNER_GRAZE_REACH_M ||
        fabricDepth > BANNER_PANEL_WIDTH_M + BANNER_GRAZE_REACH_M) continue;
    const penetration = clamp(fabricDepth / BANNER_PANEL_WIDTH_M, 0, 1);
    const body: ContactBody = penetration > .12 ? "torso" : "arm";
    const heading = gate.heading ?? 0;
    const vx = after.vx ?? 0, vz = after.vz ?? 0;
    const normalSpeed = Math.abs(Math.sin(heading)*vx + Math.cos(heading)*vz);
    const level = contactLevel(Math.hypot(vx,vz), normalSpeed, penetration, body, "banner");
    const hit = {
      gateId: gate.id,
      side,
      penetration,
      crash: level === "violent", level, body, normalSpeed,
      x:world.x,
      z:world.z,
      fabricDepth,
    };
    if (!best || hit.penetration > best.penetration) best = hit;
  }
  return best;
}
