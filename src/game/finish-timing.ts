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
const finishGeometryCache=new WeakMap<Course,{terrain:ReturnType<typeof activeVenetoTerrain>;length:number;value:{x:number;z:number;half:number;a:number;b:number;lift:number}}>();
export function finishGeometry(course: Course) {
  const terrain=activeVenetoTerrain();
  const cached=finishGeometryCache.get(course);
  if(cached && cached.terrain===terrain && cached.length===course.length) return cached.value;
  const z = course.length;
  const x = courseCenterX(z, course);
  const half = activeVenetoTerrain() ? 14.65 : 8.15;
  // Native finish crossfall is not guaranteed planar. Keep the optical
  // chord clear of the actual snow between its two posts.
  const height = (lateral: number) => terrainHeight(lateral,z,course);
  const lift = activeVenetoTerrain() ? beamClearanceLift(x,half,height) : 0;
  const value={ x, z, half, a: 0.30+lift, b: 0.42+lift, lift };
  finishGeometryCache.set(course,{terrain,length:course.length,value});
  return value;
}
/** Maximum rise of snow above the post-to-post ground chord. Both emitters
 * are raised by the same amount, preserving a single straight optical ray.
 * Do not substitute a curved height-following beam or an invisible timer. */
export function beamClearanceLift(center:number,half:number,height:(x:number)=>number):number {
  const left=height(center-half), right=height(center+half);
  const count=Math.max(2,Math.ceil(half*2/.25));
  let lift=0;
  for(let i=1;i<count;i++){
    const t=i/count;
    const ground=height(center-half+2*half*t);
    lift=Math.max(lift,ground-(left+(right-left)*t));
  }
  return lift;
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
    // Overlapping shin/knee proxies cover the vertical leg volume, rather
    // than pretending that a racer has a single 29cm-high contact sphere.
    result.push(point(side,.005,.12,.105,"body"));
    result.push(point(side,-.025,.47,.13,"body"));
    result.push(point(side,-.055,.65,.14,"body"));
  }
  const hand=point(.22+reach*.08,.16+.49*reach,.96-.65*reach,.075,"hand");
  // A reaching glove tracks the snow in front of the boots, not the snow
  // under the binding. On the final slope these elevations differ.
  hand.y+=reach*(terrainHeight(hand.x,hand.z,c)-terrainHeight(s.x,s.z,c));
  result.push(hand);
  // Keep the contact indexing stable through a fall transition.
  result.push(point(0,.1,s.fallen>0?.24:1.04,.21,"body"));
  result.push(point(0,-.045,s.fallen>0?.20:.83,.20,"body"));
  return result;
}
export function beamY(c:Course,x:number,channel:"a"|"b"="a"):number {
  const g=finishGeometry(c);
  const t=clamp((x-g.x+g.half)/(2*g.half),0,1);
  const lo=terrainHeight(g.x-g.half,g.z,c)+g[channel];
  const hi=terrainHeight(g.x+g.half,g.z,c)+g[channel];
  return lo+(hi-lo)*t;
}
/** Earliest intersection of a linearly moving sphere with a finite optical
 * segment. Project onto its axis, split at endpoint transitions, then solve
 * the quadratic squared-distance equation within each interval. */
export function sweptBeamSphere(a:Point,b:Point,radius:number,lo:Point,hi:Point):number|null{
  const dot=(u:Point,v:Point)=>u.x*v.x+u.y*v.y+u.z*v.z;
  const sub=(u:Point,v:Point):Point=>({x:u.x-v.x,y:u.y-v.y,z:u.z-v.z});
  const scale=(u:Point,k:number):Point=>({x:u.x*k,y:u.y*k,z:u.z*k});
  const axis=sub(hi,lo), len2=dot(axis,axis);
  if(len2<1e-12||radius<=0) return null;
  const start=sub(a,lo),delta=sub(b,a);
  const p=dot(start,axis)/len2,q=dot(delta,axis)/len2;
  const cuts=[0,1];
  if(Math.abs(q)>1e-12) for(const t of [-p/q,(1-p)/q]) if(t>0&&t<1) cuts.push(t);
  cuts.sort((x,y)=>x-y);
  for(let i=0;i<cuts.length-1;i++){
    const l=cuts[i],h=cuts[i+1],m=p+q*(l+h)/2;
    const d0=sub(start,scale(axis,m<=0?0:m>=1?1:p));
    const dv=sub(delta,scale(axis,m>0&&m<1?q:0));
    const A=dot(dv,dv), B=2*dot(d0,dv), C=dot(d0,d0)-radius*radius;
    const value=(t:number)=>(A*t+B)*t+C;
    if(value(l)<=1e-10) return l;
    if(A<1e-12) continue;
    const disc=B*B-4*A*C;
    if(disc<0) continue;
    const t=(-B-Math.sqrt(disc))/(2*A);
    if(t>=l-1e-9&&t<=h+1e-9) return clamp(t,l,h);
  }
  return null;
}
/** Swept overlap rather than checking just the foremost point of a sphere.
 * A glove can enter the beam after its leading tip has crossed the plane. */
export function detectFinishBeam(previous:PoseState,next:PoseState,c:Course,channel:"a"|"b"="a") {
  if(next.z<=previous.z) return null;
  const g=finishGeometry(c);
  if(previous.z<g.z-3 && next.z<g.z-3 || previous.z>g.z+2) return null;
  const a=finishContacts(previous,c),b=finishContacts(next,c);
  const lo={x:g.x-g.half,y:beamY(c,g.x-g.half,channel),z:g.z};
  const hi={x:g.x+g.half,y:beamY(c,g.x+g.half,channel),z:g.z};
  let first:{fraction:number;kind:Contact["kind"]}|null=null;
  for(let i=0;i<a.length;i++){
    const u=a[i],v=b[i];
    const hit=sweptBeamSphere(u,v,u.radius,lo,hi);
    if(hit!==null && (!first || hit<first.fraction)) first={fraction:hit,kind:u.kind};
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
  const g=finishGeometry(c);
  const speed=Math.hypot(s.vx,s.vz);
  // Anticipate lateral drift during braking rather than steering only
  // toward the current centre. Keep the requested turn inside the arena.
  const projectedX=s.x+s.vx*Math.min(2.2,speed/8);
  const target=Math.atan2(g.x-projectedX,Math.max(7,speed*.85));
  // Preserve the previously validated synthetic profile controller; native
  // crossfall requires stronger anticipation. Both use the same physics.
  const native=Boolean(activeVenetoTerrain());
  let desired=native?target:Math.atan2(g.x-s.x,Math.max(14,speed*1.5));
  // Measured finish: the apron is not levelled (up to 50 % crossfall beside
  // the line). Below walking pace a skier stops with the skis across the
  // fall line, held by the uphill edges, not pointing up the bank toward the
  // centre, where they only creep backwards.
  const measured=activeVenetoTerrain();
  if(measured&&speed<4){
    const [gx,gz]=measured.slope(s.x,s.z), grade=Math.hypot(gx,gz);
    const w=clamp((4-speed)/2,0,1)*clamp((grade-.2)/.15,0,1);
    if(w>0){
      const fall=Math.atan2(-gx,-gz), turn=(a:number)=>Math.atan2(Math.sin(a-s.heading),Math.cos(a-s.heading));
      const across=Math.abs(turn(fall+Math.PI/2))<Math.abs(turn(fall-Math.PI/2))?fall+Math.PI/2:fall-Math.PI/2;
      desired+=w*Math.atan2(Math.sin(across-desired),Math.cos(across-desired));
    }
  }
  const steer=clamp(Math.atan2(Math.sin(desired-s.heading),Math.cos(desired-s.heading))*(native?2.2:1.6),native?-1:-.65,native?1:.65);
  return {steer,tuck:false,brake:elapsed>=.18,jump:false};
}
