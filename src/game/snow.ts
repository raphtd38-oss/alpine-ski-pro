import { clamp, type SkierState } from "./types";

/** Pure, render-engine independent helpers for ski grooves and snow spray.
 * The geometry follows each ski's previous and current edge orientation so
 * tracks no longer shear sideways whenever the athlete carves across the slope.
 */
export interface SkiContactPoints { left: { x: number; z: number }; right: { x: number; z: number } }
export type TrackSample = Pick<SkierState, "x" | "z" | "heading"> & { feet?: SkiContactPoints };
export type HeightAt = (x: number, z: number) => number;

export function skiTrackQuad(
  previous: TrackSample,
  current: TrackSample,
  skiOffset: number,
  halfWidth: number,
  heightAt: HeightAt,
): number[] {
  const side = skiOffset < 0 ? "left" : "right";
  const point = (s: TrackSample) => {
    const foot = s.feet?.[side];
    const offset = foot ? skiOffset - (side === "left" ? -.18 : .18) : skiOffset;
    return {x: (foot?.x ?? s.x) + Math.cos(s.heading) * offset,
      z: (foot?.z ?? s.z) - Math.sin(s.heading) * offset};
  };
  const a = point(previous), b = point(current);
  const ax = a.x, az = a.z, bx = b.x, bz = b.z;
  const dx = bx - ax;
  const dz = bz - az;
  const length = Math.hypot(dx, dz);
  // The ribbon's width is perpendicular to the path actually travelled,
  // not to world X. This also works for a near-stationary skier.
  const nx = length > 1e-6 ? dz / length : Math.cos(current.heading);
  const nz = length > 1e-6 ? -dx / length : -Math.sin(current.heading);
  const width = clamp(halfWidth, 0.012, 0.09);
  const corners: [number, number][] = [
    [ax - nx * width, az - nz * width],
    [ax + nx * width, az + nz * width],
    [bx + nx * width, bz + nz * width],
    [bx - nx * width, bz - nz * width],
  ];
  return corners.flatMap(([x, z]) => [x, heightAt(x, z) + 0.021, z]);
}

export function snowSprayVelocity(
  state: Pick<SkierState, "vx" | "vz" | "heading" | "edge" | "slip">,
  variation: number,
) {
  const speed = Math.hypot(state.vx, state.vz);
  const side = state.edge >= 0 ? -1 : 1;
  const sideSpeed = 1.6 + clamp(speed * 0.11, 0, 4.8) + clamp(state.slip * 0.2, 0, 2);
  const behind = 0.85 + speed * 0.055;
  const scale = 0.78 + clamp(variation, 0, 1) * 0.44;
  return {
    x: (side * Math.cos(state.heading) * sideSpeed - Math.sin(state.heading) * behind) * scale,
    y: 0.95 + clamp(speed * 0.035, 0, 1.2) + clamp(variation, 0, 1) * 1.1,
    z: (-side * Math.sin(state.heading) * sideSpeed - Math.cos(state.heading) * behind) * scale,
  };
}

/** Race snow spray energy. A hard Super-G touchdown throws a short fan of
 * crystals even if the skier is temporarily straight / not carving.
 * This is pure/deterministic and does not alter the 120 Hz movement solver.
 */
export function snowPlumeIntensity(
  state: Pick<SkierState, "edge" | "slip" | "landingShock" | "height"> &
    Partial<Pick<SkierState, "pressure" | "skid">>,
  speed: number,
): number {
  if (state.height >= 0.06 || !Number.isFinite(speed) || speed < 4) return 0;
  const carve = Math.max(0, Math.abs(state.edge) - 0.1) * 1.8;
  const skid = Math.max(0, state.slip) * 0.12;
  const impact = Math.max(0, state.landingShock) * 2.4;
  // A strongly loaded carve throws more snow, a clean tuck far less.
  // Keep backwards-compatible inputs for older saved replay fixtures.
  const normal = clamp(state.pressure ?? 1, 0.3, 1.7);
  const adhesion = 1 + clamp(state.skid ?? 0, 0, 1) * 0.27;
  return clamp((carve + skid) * (0.67 + normal * 0.33) *
    adhesion + impact, 0, 4.5);
}

/** Wide displaced-snow trace behind a fallen athlete, following actual travel
 * rather than torso yaw or the skier's two carving edges. */
export function bodySlideQuad(previous:TrackSample,current:TrackSample,halfWidth:number,heightAt:HeightAt):number[]{
  const dx=current.x-previous.x,dz=current.z-previous.z;
  const length=Math.hypot(dx,dz);
  if(length<1e-6)return [];
  const nx=dz/length,nz=-dx/length;
  const w=clamp(halfWidth,.14,.48);
  return [[previous.x-nx*w,previous.z-nz*w],[previous.x+nx*w,previous.z+nz*w],
    [current.x+nx*w,current.z+nz*w],[current.x-nx*w,current.z-nz*w]]
    .flatMap(([x,z])=>[x,heightAt(x,z)+.024,z]);
}
