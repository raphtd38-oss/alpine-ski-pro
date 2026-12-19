import { clamp } from "./types";

/** Dynamic field of view and sub-centimetre vibration, independent of physics. */
export function speedFov(baseDeg: number, speed: number, gainDeg = 11, scaleMs = 25): number {
  const v = clamp(Number.isFinite(speed) ? speed : 0, 0, 70);
  return baseDeg + gainDeg * (1 - Math.exp(-v / scaleMs));
}
/** Slalom chase: the lens widens sooner (most of it by 40 km/h) because
 * slalom speeds are low but the gates rush past close to the camera. */
export const SLALOM_FOV = { baseDeg: 50, gainDeg: 13, scaleMs: 14 } as const;

export function cameraShake(
  chatter: number, pressure: number, speed: number, t: number, heave = 0,
): { x: number; y: number; z: number } {
  const c = clamp(Number.isFinite(chatter) ? chatter : 0, 0, 1);
  const p = clamp((Number.isFinite(pressure) ? pressure : 1) - 1, -0.6, 0.8);
  const speedScale = clamp((Number.isFinite(speed) ? speed : 0) / 70, 0, 1);
  const amp = c * (0.003 + 0.009 * speedScale);
  return {
    x: Math.sin(t * 71.3) * amp,
    // Terrain relief: the suspension's vertical velocity (m/s) jolts the
    // chase camera a few millimetres, more at speed.
    y: Math.sin(t * 93.7 + 1.3) * amp - p * 0.014
      - clamp(Number.isFinite(heave) ? heave : 0, -2.5, 2.5) * (0.0015 + 0.004 * speedScale),
    z: 0,
  };
}
