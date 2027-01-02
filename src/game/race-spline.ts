import type { Gate } from "./types";
import { turnSide, turningPole } from "./gate-geometry";
import { biarcLine, carvedLine, cachedLine, indexAtZ, type RacingLine, type TurnShape } from "./racing-line";
type Point={x:number;z:number;heading?:number};
const racingTargets=new WeakMap<readonly Gate[], {end:number;points:Point[]}>();
/** Where the racer of a set of gates waits, and the way he faces: his line
 * starts there. Without one it starts at the origin of the course. */
const racerStarts=new WeakMap<readonly Gate[], Point>();
export function startLine<G extends readonly Gate[]>(gates:G,at:Point|undefined):G {
  if(at)racerStarts.set(gates,{x:at.x,z:at.z,heading:at.heading});
  return gates;
}
/**
 * A racer is not required to cross the centre of every 18–20 m opening.
 * Find a smoother sequence of crossing points INSIDE the actual oriented
 * planes. Preserve a generous pole margin; the gate geometry, collision
 * and scoring remain completely independent of this visual/driving line.
 * The initial gate-heading construction (unoriented gates) is unchanged.
 */
/** Farthest from the middle of a gate that the line passes (share of its width). */
const OFF_CENTRE = .45;
/** Distance (m) between the line of the skis and the turning pole: in slalom the
 * body leans over the pole; at a panel it has to pass outside, in super-G
 * leaning by 50 degrees; in downhill, at 100 km/h and more, a tenth of a second
 * is worth three metres. */
export const SLALOM_POLE_CLEARANCE_M = .5, SPEED_POLE_CLEARANCE_M = .8, SUPERG_POLE_CLEARANCE_M = 1.2, DOWNHILL_POLE_CLEARANCE_M = 1.8;
/** Narrowest opening (m) of a downhill gate (ICR 701.3.3): the widest in super-G. */
const DOWNHILL_OPENING_M = 8;
/** Mean distance (m) from gate to gate that tells a super-G from a giant slalom (set about 26 and 50 m apart). */
const SUPERG_SPACING_M = 36;
const superG = (gates:readonly Gate[]) => gates.length>1 && gates.slice(1).reduce((sum,g,i)=>sum+Math.hypot(g.x-gates[i].x,g.z-gates[i].z),0)/(gates.length-1) > SUPERG_SPACING_M;
const poleClearance = (g:Gate, fast:boolean) => g.room ?? (g.gateKind==="slalom" ? SLALOM_POLE_CLEARANCE_M : g.width>=DOWNHILL_OPENING_M ? DOWNHILL_POLE_CLEARANCE_M : fast ? SUPERG_POLE_CLEARANCE_M : SPEED_POLE_CLEARANCE_M);
export function measuredRacingTargets(gates:readonly Gate[],end:number):Point[] {
  const cached=racingTargets.get(gates);
  if(cached?.end===end)return cached.points;
  const points:Point[]=[racerStarts.get(gates)??{x:0,z:0},...gates.map(g=>({x:g.x,z:g.z})),{x:0,z:end}];
  if(!gates.length||!gates.every(g=>g.estimated&&Number.isFinite(g.heading)))return points;
  const offsets=gates.map(()=>0), fast=superG(gates);
  const localCost=(i:number)=>{
    let cost=0;
    for(let j=Math.max(1,i-1);j<=Math.min(points.length-2,i+1);j++){
      const a=points[j-1],b=points[j],c=points[j+1];
      const dz0=b.z-a.z,dz1=c.z-b.z;
      if(dz0<2||dz1<2)return Infinity;
      const h0=Math.atan2(b.x-a.x,dz0),h1=Math.atan2(c.x-b.x,dz1);
      const length=(Math.hypot(b.x-a.x,dz0)+Math.hypot(c.x-b.x,dz1))/2;
      // Penalise sharp changes of heading per metre, not merely lateral X.
      const turn=h1-h0;
      cost+=turn*turn*40/Math.max(4,length);
      // Avoid trajectories turning nearly across the fall line.
      cost+=.30*(Math.max(0,Math.abs(h0)-1.0)**2+Math.max(0,Math.abs(h1)-1.0)**2);
    }
    return cost;
  };
  for(let pass=0;pass<12;pass++){
    for(let n=0;n<gates.length;n++){
      const k=pass%2===0?n:gates.length-1-n;
      const g=gates[k],i=k+1,heading=g.heading!;
      // A vertical gate is crossed sideways through its centre; its line is
      // built by measuredRacingPath.
      if(g.vertical)continue;
      // Slalom gates have no panel: the racer passes just inside the
      // turning pole. Speed gates keep poleClearance from it and 1 m
      // from the outside pole of the opening.
      const slalom=g.gateKind==="slalom";
      // Towards the outside pole the racer keeps to the middle two thirds of
      // the opening: it never needs the outside pole's margin.
      const maxOffset=Math.max(0,Math.min(g.width/2-(slalom?poleClearance(g,fast):1),OFF_CENTRE*g.width));
      const inward=Math.max(0,g.width/2-poleClearance(g,fast));
      const towardPole=turnSide(g);
      const old=offsets[k];
      let best=old,bestCost=Infinity;
      const set=(offset:number)=>{points[i]={x:g.x+Math.cos(heading)*offset,z:g.z-Math.sin(heading)*offset};};
      for(let j=-8;j<=8;j++){
        const offset=j*maxOffset/8;
        if(offset*towardPole>inward)continue;
        set(offset);
        const cost=localCost(i)+.004*(offset/maxOffset)**2;
        if(cost<bestCost){bestCost=cost;best=offset;}
      }
      set(old);
      if(localCost(i)+.004*(old/maxOffset)**2<=bestCost)best=old;
      set(best);offsets[k]=best;
    }
  }
  // Delayed gates (no direction change, ICR 801.2.3, 1003.1.1): the chord
  // cost above cannot see the turn the racer carries through them, so their
  // target is the point of the opening where the carved line around them is
  // least curved.
  for(const [k,g] of gates.entries()){
    if(g.combination?.kind!=="delay"||g.vertical)continue;
    const i=k+1,slalom=g.gateKind==="slalom";
    const maxOffset=Math.max(0,Math.min(g.width/2-(slalom?poleClearance(g,fast):1),OFF_CENTRE*g.width));
    const inward=Math.max(0,g.width/2-poleClearance(g,fast));
    const window=points.slice(Math.max(0,i-2),Math.min(points.length,i+3));
    const at=i-Math.max(0,i-2);
    let best=offsets[k],bestK=Infinity;
    for(let j=-16;j<=16;j++){
      const offset=j*maxOffset/16;
      if(offset*turnSide(g)>inward)continue;
      window[at]={x:g.x+Math.cos(g.heading!)*offset,z:g.z-Math.sin(g.heading!)*offset};
      const line=biarcLine(window),from=line.knots[Math.max(0,at-1)],to=line.knots[Math.min(window.length-1,at+1)];
      let kmax=0;
      for(let n=from;n<=to;n++)kmax=Math.max(kmax,Math.abs(line.samples[n].curvature));
      if(kmax<bestK-1e-9){bestK=kmax;best=offset;}
    }
    offsets[k]=best;points[i]={x:g.x+Math.cos(g.heading!)*best,z:g.z-Math.sin(g.heading!)*best};
  }
  racingTargets.set(gates,{end,points});
  return points;
}
const racingPaths=new WeakMap<readonly Gate[], {end:number;points:Point[]}>();
/** Lateral swing of the line through a vertical combination (ICR 801.2.3,
 * hairpins and flushes): the racer crosses each pole line sideways, leaving
 * it on the side the next gate is entered from. */
export const VERTICAL_LINE_SWING_M=.5;
/** Apex of the turn out of a combination, below the last lower pole (m). */
const VERTICAL_EXIT_BELOW_M=.45;
/** The racing targets, plus the sideways crossing points of vertical gates.
 * Points are ordered by z, the parameter of the racing line. */
export function measuredRacingPath(gates:readonly Gate[],end:number):Point[] {
  const cached=racingPaths.get(gates);
  if(cached?.end===end)return cached.points;
  const targets=measuredRacingTargets(gates,end);
  if(!gates.some(g=>g.vertical))return targets;
  const out:Point[]=[targets[0]];
  const same=(a:Gate|undefined,b:Gate|undefined)=>!!a?.vertical&&!!b?.vertical&&!!a.combination&&a.combination.index===b.combination?.index&&a.combination.kind===b.combination.kind;
  for(const [k,g] of gates.entries()){
    const t=targets[k+1];
    if(!g.vertical){out.push(t);continue;}
    const h=g.heading!,dir={x:Math.sin(h),z:Math.cos(h)};
    const e=VERTICAL_LINE_SWING_M;
    // The racer crosses each pole line sideways, in the direction it comes
    // from (the setter orients the first gate of a combination that way),
    // then turns around the gate's lower pole: between two gates of the
    // combination the line swings out by VERTICAL_LINE_SWING_M, running down
    // the pole line there. One arc joins a crossing to that apex, so the
    // crossing angle is 2 atan(swing / half the distance between centres).
    const down={x:turnSide(g)*Math.cos(h),z:-turnSide(g)*Math.sin(h)};
    const axis=Math.atan2(down.x,down.z),across=Math.sign(down.x*dir.z-down.z*dir.x)||1;
    const next=gates[k+1],prev=gates[k-1],mate=same(g,next)?next:same(prev,g)?prev:undefined;
    const spacing=mate?Math.hypot(mate.x-g.x,mate.z-g.z):g.width+.9;
    out.push({x:g.x,z:g.z,heading:axis-across*2*Math.atan(e/(spacing/2))});
    if(same(g,next))out.push({x:(g.x+next!.x)/2+dir.x*e,z:(g.z+next!.z)/2+dir.z*e,heading:axis});
    else {
      // Out of the combination: the same apex below the last lower pole,
      // then the turn towards the next gate.
      const tp=turningPole(g),below=VERTICAL_EXIT_BELOW_M;
      out.push({x:tp.x+down.x*below+dir.x*e,z:tp.z+down.z*below+dir.z*e,heading:axis});
    }
  }
  out.push(targets.at(-1)!);
  racingPaths.set(gates,{end,points:out});
  return out;
}
const racingLines=new WeakMap<readonly Gate[], {end:number;line:RacingLine}>();
const TURN_SHAPE:TurnShape={fade:4,grow:8,most:[.12,.34],early:.03};
const SLALOM_SHAPE:TurnShape={...TURN_SHAPE,most:[.34,.44]};
/** The racing line through the racing points, as the racer carves it. */
export function measuredRacingLine(gates:readonly Gate[],end:number):RacingLine {
  return cachedLine(racingLines,gates,end,()=>carvedLine(measuredRacingPath(gates,end),gates[0]?.gateKind==='slalom'?SLALOM_SHAPE:TURN_SHAPE));
}
/** The racing line as x(z), for callers that follow the piste downhill:
 * the first point where the line reaches z, its slope dx/dz and d2x/dz2. */
export function raceSpline(gates:readonly Gate[],end:number,z:number) {
  const line=measuredRacingLine(gates,end),i=indexAtZ(line,z);
  const b=line.samples[i],a=line.samples[Math.max(0,i-1)];
  const t=b.z>a.z?Math.max(0,Math.min(1,(z-a.z)/(b.z-a.z))):1;
  const heading=Math.max(-1.48,Math.min(1.48,a.heading+(b.heading-a.heading)*t));
  const slope=Math.tan(heading),q=1+slope*slope;
  return {x:a.x+(b.x-a.x)*t+(z<a.z?(z-a.z)*slope:0)+(z>b.z?(z-b.z)*slope:0),slope,curvature:b.curvature*q*Math.sqrt(q)};
}
