import { clamp, massVelocity, type CrashCause, type SkierState } from "./types";

/** Gameplay tuning, not measured injury thresholds or FIS rules. */
export type ContactLevel = "light" | "medium" | "violent";
export type ContactBody = "arm" | "shin" | "torso";
export const BANNER_CRITICAL_DEPTH = .30;
export const CRASH_SETTLE_SECONDS = 3.15;

/** Normal component at a circular pole envelope. Unlike textile normal,
 * this depends on the approach to the post itself, not the gate orientation. */
export function poleApproachSpeed(vx:number,vz:number,dx:number,dz:number,radius=.26):number {
  const speed=Math.hypot(vx,vz);
  if(speed<1e-6 || radius<=0) return 0;
  const miss=Math.abs(vx*dz-vz*dx)/speed;
  return speed*Math.sqrt(Math.max(0,1-(miss/radius)**2));
}
export function contactLevel(speed: number, normalSpeed: number, penetration: number,
  body: ContactBody, kind: "banner" | "pole", slalom = false): ContactLevel {
  const normal = Math.abs(normalSpeed);
  const p = clamp(penetration, 0, 1);
  if (kind === "banner") {
    if (p > BANNER_CRITICAL_DEPTH + 1e-9 || (body === "torso" && normal > 25 && p > .20)) return "violent";
    return p > .08 || (p > 0 && normal > 12) ? "medium" : "light";
  }
  // Protected arm blocks in SL are routine. Direct high-speed shin hits are not.
  if (body === "shin" && p > .85 && normal > (slalom ? 30 : 23)) return "violent";
  return body === "arm" && slalom ? "light" : p * speed > 8 ? "medium" : "light";
}

/** One-way latch: only an explicit new run resets a major crash. */
export function beginMajorCrash(s: SkierState, cause: CrashCause, side: number, severity: number): void {
  if (s.crashCause) return;
  // What goes on sliding is the whole racer, not his skis under him.
  [s.vx, s.vz] = massVelocity(s); s.overVx = s.overVz = 0;
  s.crashCause = cause;
  s.crashSecondaryImpacts=0; s.crashSecondaryShock=0; s.crashSecondaryCooldown=0;
  s.gateCrashElapsed = .001;
  s.gateCrashSide = side < 0 ? -1 : 1;
  s.gateCrashSeverity = clamp(severity, .5, 1);
  s.crashTravelHeading=Math.hypot(s.vx,s.vz)>.1 ? Math.atan2(s.vx,s.vz) : s.heading;
  s.fallen = CRASH_SETTLE_SECONDS;
  s.balance = 0;
  s.edge = s.edgeLeft = s.edgeRight = 0;
  s.normalForceLeft = s.normalForceRight = 0;
  s.lateralAcceleration = 0;
  s.skid = 1;
  s.yawRate = s.gateCrashSide * (1.2 + 2 * s.gateCrashSeverity);
}
/** The retirement is known this long (s) after a fall, even if the body still
 * slides: on a steep slope it can take more than 25 s to stop. */
export const RETIREMENT_SECONDS = 4;
/** Whether the run of a fallen skier is over for the results. */
export function retirementKnown(s: SkierState): boolean {
  return !!s.crashCause && (s.gateCrashElapsed >= RETIREMENT_SECONDS || crashSettled(s));
}
export function crashSettled(s: SkierState): boolean {
  return !!s.crashCause && s.gateCrashElapsed >= CRASH_SETTLE_SECONDS &&
    s.height <= .001 && Math.hypot(s.vx,s.vz) < .6;
}

/** Secondary impact must never replace the first DNF cause or restart its timer. */
export function secondaryImpact(s:SkierState,side:number,strength:number):boolean {
  if(!s.crashCause || (s.crashSecondaryCooldown??0)>0 || strength<.06)return false;
  const shock=clamp(strength,0,1);
  s.crashSecondaryImpacts=(s.crashSecondaryImpacts??0)+1;
  s.crashSecondaryShock=Math.max(s.crashSecondaryShock??0,shock);
  s.crashSecondaryCooldown=.18;
  s.yawRate=clamp(s.yawRate+(side<0?-1:1)*shock*2.6,-4.5,4.5);
  return true;
}
