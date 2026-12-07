import { clamp, type Course, type SkierState } from "./types";
import { terrainHeight, courseCenterX } from "./course";
import { activeVenetoTerrain } from "./veneto-terrain";

/**
 * Alpine speed-race finish reach. Designed for the low photoelectric beam:
 * the forward hand is down near the skier's knees, NOT raised in celebration.
 *
 * This is a stylized original animation/geometry approximation, not an
 * authoritative FIS stopwatch or body-tracking measurement.
 */
export function finishReachAmount(
  courseId: string, z: number, finishZ: number,
  speed: number, fallen = 0,
): number {
  if (courseId !== "SG" || fallen > 0 || speed < 8 ||
    !Number.isFinite(z) || !Number.isFinite(finishZ) ||
    !Number.isFinite(speed)) return 0;
  // Lean begins during the final 14 metres, fully extended at 4 metres.
  const t = clamp((14 - (finishZ - z)) / 10, 0, 1);
  return t * t * (3 - 2 * t);
}

/** Geometric forward clearance from the skier reference point to the hand.
 * The 0.62m offset only applies when the arm extends low enough for the beam.
 * The competitor still has to cross completely for a valid official result.
 */
export function lowHandLead(reach: number): number {
  return 0.62 * clamp(reach, 0, 1);
}

/** Sub-tick interpolation of when the first beam-crossing body part reaches
 * the finish plane. Returns null if there is no crossing this fixed tick.
 */
export function finishBeamFraction(
  previousZ: number, nextZ: number,
  previousLead: number, nextLead: number, finishZ: number,
): number | null {
  const a = previousZ + Math.max(0, previousLead);
  const b = nextZ + Math.max(0, nextLead);
  if (!(a < finishZ && b >= finishZ) || b <= a) return null;
  return clamp((finishZ - a) / (b - a), 0, 1);
}

/** Shared finish geometry. Two straight optical beams in a single plane.
 * Heights are game design values, not surveyed or FIS-certified installations. */
export function finishGeometry(course: Course) {
  const z = course.length;
  const x = courseCenterX(z, course);
  const half = activeVenetoTerrain() ? 14.65 : 8.15;
  return { x, z, half, a: 0.30, b: 0.42 };
}
type Point = { x: number; y: number; z: number };
type Contact = Point & { radius: number; kind: "hand" | "body" };
type PoseState = Pick<SkierState,"x"|"z"|"heading"|"height"|"vx"|"vz"|"fallen"|"edge"|"balance">;
export function finishPoseReach(s: PoseState, c: Course): number {
  const reach = finishReachAmount(c.id,s.z,c.length,Math.hypot(s.vx,s.vz),s.fallen);
  return reach * clamp(1-s.height/.18,0,1) *
    clamp(1-Math.abs(s.edge)*.45,0,1) * clamp(s.balance/.65,0,1);
}
/** Deterministic collision proxy. Not a sampled GLB skeleton: replace these
 * with authoritative joint transforms when the V4 athlete rig is integrated. */
export function finishContacts(s: PoseState,c: Course): Contact[] {
  const reach=finishPoseReach(s,c);
  const ground=terrainHeight(s.x,s.z,c)+s.height;
  const sin=Math.sin(s.heading),cos=Math.cos(s.heading);
  const point=(side:number,forward:number,y:number,radius:number,kind:Contact["kind"]):Contact=>({
    x:s.x+side*cos+forward*sin,z:s.z-side*sin+forward*cos,
    y:ground+y,radius,kind
  });
  const result:Contact[]=[];
  // Boot/shin volumes intersect the low beam even without a reaching hand.
  for(const side of [-.15,.15]) {
    result.push(point(side,.015,.29,.145,"body"));
  }
  if(s.fallen>0) result.push(point(0,.1,.24,.21,"body"));
  result.push(point(.22+reach*.08,.16+.49*reach,.96-.65*reach,.075,"hand"));
  return result;
}
export function beamY(c:Course,x:number,channel:"a"|"b"="a"):number {
  const g=finishGeometry(c);
  const t=clamp((x-g.x+g.half)/(2*g.half),0,1);
  const lo=terrainHeight(g.x-g.half,g.z,c)+g[channel];
  const hi=terrainHeight(g.x+g.half,g.z,c)+g[channel];
  return lo+(hi-lo)*t;
}
/** Swept sphere samples: interpolate forward contact at the line, reject
 * outside corridor and over/under the straight beam. No time bonus. */
export function detectFinishBeam(previous:PoseState,next:PoseState,c:Course,channel:"a"|"b"="a") {
  if(next.z<=previous.z) return null;
  const g=finishGeometry(c), a=finishContacts(previous,c),b=finishContacts(next,c);
  let first:{fraction:number;kind:Contact["kind"]}|null=null;
  for(let i=0;i<Math.min(a.length,b.length);i++){
    const u=a[i],v=b[i];
    if(u.kind!==v.kind) continue;
    const za=u.z+u.radius,zb=v.z+v.radius;
    if(!(za<g.z && zb>=g.z) || zb<=za) continue;
    const f=(g.z-za)/(zb-za),x=u.x+(v.x-u.x)*f,y=u.y+(v.y-u.y)*f;
    if(Math.abs(x-g.x)>g.half || Math.abs(y-beamY(c,x,channel))>u.radius) continue;
    if(!first || f<first.fraction) first={fraction:f,kind:u.kind};
  }
  return first;
}
export function finishPassageValid(previous:PoseState,next:PoseState,c:Course):boolean {
  const g=finishGeometry(c);
  if(next.z<=previous.z) return false;
  const f=clamp((g.z-previous.z)/(next.z-previous.z),0,1);
  return Math.abs(previous.x+(next.x-previous.x)*f-g.x)<=g.half-.16;
}
export function finishRunoutControls(s:PoseState,c:Course,elapsed:number) {
  const target=Math.atan2(finishGeometry(c).x-s.x,Math.max(14,Math.hypot(s.vx,s.vz)*1.5));
  const steer=clamp(Math.atan2(Math.sin(target-s.heading),Math.cos(target-s.heading))*1.6,-.65,.65);
  return {steer,tuck:false,brake:elapsed>=.18,jump:false};
}
