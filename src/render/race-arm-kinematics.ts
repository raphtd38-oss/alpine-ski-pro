/** Competition arm targets in a heading-aligned frame (+Z downhill).
 * Targets are shoulder-relative, not hip-relative. IK retains measured bone
 * lengths. Tuning is procedural, not measured athlete motion capture. */
export interface RaceArmInput {
  outward: -1 | 1;
  tuck: number;
  engagement: number;
  supportBias: number;
  release: number;
  flight: number;
  landing: number;
}
const sat=(x:number)=>Math.max(0,Math.min(1,Number.isFinite(x)?x:0));
const signed=(x:number)=>Math.max(-1,Math.min(1,Number.isFinite(x)?x:0));
export function raceArmTarget(input: RaceArmInput) {
  const t=sat(input.tuck), e=sat(input.engagement), f=sat(input.flight);
  const a=signed(input.supportBias)*e*(1-f);
  const release=sat(input.release), landing=sat(input.landing);
  // Hands in front of shoulders, close together in speed tuck; independent
  // loaded outside arm reaches forward/down, inside hand remains protective.
  return {
    lateral:input.outward*(.065+.085*e-.085*t+.035*a+.075*f+.025*landing),
    vertical:-.255+.07*t-.045*a+.09*f+.045*landing,
    forward:.31+.10*t+.045*a+.025*release+.04*f,
    // Bend elbows mostly downward and rearward, not horizontally out.
    bendX:input.outward*(.26+.14*e-.16*t+.12*f),
    bendY:-.85+.10*f,
    bendZ:-.38+.08*release,
  };
}
/** Elbow flexion = angle between shoulder->elbow and elbow->wrist.
 * Limit reach before solving two-bone IK; avoids near-straight lockout
 * and collapsing wrist onto shoulder. */
export function elbowReachBounds(upper:number,lower:number,minFlexDeg=30,maxFlexDeg=135) {
  const reach=(deg:number)=>Math.sqrt(Math.max(0,upper*upper+lower*lower+2*upper*lower*Math.cos(deg*Math.PI/180)));
  return {min:reach(maxFlexDeg),max:reach(minFlexDeg)};
}

/** Intersect the elbow-reach shell with a pelvis-relative wrist-height band.
 * The desired forward/lateral direction is preserved while radial reach is
 * adjusted. For extreme incompatible geometry, arm reach has priority.
 * All arguments are metres, with Y relative to the shoulder. */
export function constrainRaceWrist(
  x:number,y:number,z:number, minReach:number,maxReach:number,
  minY:number,maxY:number,
) {
  const clamp=(n:number,a:number,b:number)=>Math.max(a,Math.min(b,n));
  const low=Math.max(-maxReach,minY), high=Math.min(maxReach,maxY);
  const height=low<=high ? clamp(y,low,high) : clamp(y,-maxReach,maxReach);
  const planar=Math.hypot(x,z);
  const minPlanar=Math.sqrt(Math.max(0,minReach*minReach-height*height));
  const maxPlanar=Math.sqrt(Math.max(0,maxReach*maxReach-height*height));
  const radius=clamp(planar,minPlanar,maxPlanar);
  return {x:planar>1e-8?x*radius/planar:0,y:height,z:planar>1e-8?z*radius/planar:radius};
}

/** Phase-dependent flexion floor. A speed tuck requires folded arms, while
 * flight retains more extension for balance. Values are tuning targets. */
export function raceElbowMinimum(tuck:number,flight:number,landing:number) {
  return 48 + 22*sat(tuck)*(1-sat(flight)) - 10*sat(flight) + 7*sat(landing);
}
