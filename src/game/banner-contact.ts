import { gateLocal, gateWorld } from "./gate-frame";
import { PANEL_POLE_SPACING_M } from "./gate-geometry";
import type { Gate, SkierState } from "./types";
import { clamp } from "./types";
import { BANNER_CRITICAL_DEPTH, contactLevel, type ContactLevel, type ContactBody } from "./crash";

/**
 * Legal Super-G passage is through the clear corridor between inner poles.
 * The two speed gate banners are cloth OUTSIDE that corridor, not ghost meshes.
 * A shallow strike folds the banner down. Once more than 30% of the cloth width
 * is penetrated by the skier centre, the racer loses balance and crashes: the
 * panel comes off its poles and he goes on through it (poles.ts).
 *
 * The contact is resolved in the fixed 120 Hz simulation, NEVER from rendered
 * mesh polygons (render FPS and animation LOD must not affect race outcomes).
 */
/** Same panel as the renderer: see gate-geometry.ts. */
export const BANNER_PANEL_WIDTH_M = PANEL_POLE_SPACING_M;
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

  // Clip the swept segment to the contact slab, height and lateral envelope.
  // Sampling only the plane midpoint misses motion parallel to the banner.
  const clip = (lo:number, hi:number, origin:number, delta:number, min:number, max:number): [number,number] | null => {
    if (Math.abs(delta)<1e-9) return origin>=min && origin<=max ? [lo,hi] : null;
    const t0=(min-origin)/delta, t1=(max-origin)/delta;
    const start=Math.max(lo,Math.min(t0,t1)), end=Math.min(hi,Math.max(t0,t1));
    return start<=end ? [start,end] : null;
  };
  const slab=clip(0,1,a.z,b.z-a.z,planeZ-BANNER_CONTACT_HALF_DEPTH_M,planeZ+BANNER_CONTACT_HALF_DEPTH_M);
  if(!slab) return null;
  const vertical=clip(slab[0],slab[1],before.height,after.height-before.height,-Infinity,BANNER_MAX_SKIER_HEIGHT_M);
  if(!vertical) return null;
  let best: BannerContact | null = null;
  for (const side of [-1, 1] as const) {
    const start=side*a.x-gate.width/2, delta=side*(b.x-a.x);
    const overlap=clip(vertical[0],vertical[1],start,delta,-BANNER_GRAZE_REACH_M,BANNER_PANEL_WIDTH_M+BANNER_GRAZE_REACH_M);
    if(!overlap) continue;
    const centre=clip(overlap[0],overlap[1],start,delta,0,BANNER_PANEL_WIDTH_M);
    // Outer-edge brushes are arm contact, not a fictional 100% traversal.
    // If the centre sweeps through the fabric, use its deepest valid point.
    const t=centre ? (delta>=0?centre[1]:centre[0]) : (overlap[0]+overlap[1])*.5;
    const fabricDepth=start+delta*t;
    const penetration=centre ? clamp(fabricDepth/BANNER_PANEL_WIDTH_M,0,1):0;
    const x=a.x+(b.x-a.x)*t;
    const world=gateWorld(gate,x,planeZ);
    const body: ContactBody = penetration > .12 ? "torso" : "arm";
    const heading = gate.heading ?? 0;
    const vx = after.vx ?? 0, vz = after.vz ?? 0;
    const normalSpeed = Math.abs(Math.sin(heading)*vx + Math.cos(heading)*vz);
    const level = contactLevel(normalSpeed, penetration, body);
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
