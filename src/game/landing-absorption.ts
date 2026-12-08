/** Bounded compliant-contact approximation for a point-mass skier.
 * Not a measured human impact or a full rigid-body contact solver.
 * SI units: speed in m/s, acceleration in m/s², time in seconds.
 */
export const LANDING_TIME_CONSTANT_S = .12;
export const MAX_EXTRA_LANDING_ACCELERATION = 2*9.81;

export function landingNormalImpact(verticalSpeed:number,surfaceVy:number,gx:number,gz:number):number {
  return Math.max(0,surfaceVy-verticalSpeed)/Math.hypot(1,gx,gz);
}

/** Distribute a normal impulse-equivalent over time, limiting the load
 * instead of concentrating all of it into one 120 Hz tick. The integral
 * of extra acceleration is the absorbed portion of the bounded budget.
 */
export function landingAbsorptionStep(remaining:number,dt:number) {
  const available=Math.max(0,Number.isFinite(remaining)?remaining:0);
  if(!Number.isFinite(dt)||dt<=0) return {remaining:available,extraAcceleration:0};
  const absorbed=Math.min(available * -Math.expm1(-dt/LANDING_TIME_CONSTANT_S),
    MAX_EXTRA_LANDING_ACCELERATION*dt);
  return {remaining:Math.max(0,available-absorbed),extraAcceleration:absorbed/dt};
}
