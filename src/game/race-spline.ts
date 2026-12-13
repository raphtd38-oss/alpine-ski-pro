import type { Gate } from "./types";
type Point={x:number;z:number};
const racingTargets=new WeakMap<readonly Gate[], {end:number;points:Point[]}>();
/**
 * A racer is not required to cross the centre of every 18–20 m opening.
 * Find a smoother sequence of crossing points INSIDE the actual oriented
 * planes. Preserve a generous pole margin; the gate geometry, collision
 * and scoring remain completely independent of this visual/driving line.
 * The initial gate-heading construction (unoriented gates) is unchanged.
 */
/** Distance kept between a slalom racer's line and the turning pole. */
export const SLALOM_POLE_CLEARANCE_M = .9;
export function measuredRacingTargets(gates:readonly Gate[],end:number):Point[] {
  const cached=racingTargets.get(gates);
  if(cached?.end===end)return cached.points;
  const points:Point[]=[{x:0,z:0},...gates.map(g=>({x:g.x,z:g.z})),{x:0,z:end}];
  if(!gates.length||!gates.every(g=>g.estimated&&Number.isFinite(g.heading)))return points;
  const offsets=gates.map(()=>0);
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
      // In an unusually sharp narrow reversal, retain more tolerance for
      // the finite edge transition and lateral tracking error at the apex.
      // Other gates keep the proven racing-line optimization.
      const prev=gates[k-1],next=gates[k+1];
      const reversal=prev&&next?Math.abs(Math.atan2(g.x-prev.x,g.z-prev.z)-Math.atan2(next.x-g.x,next.z-g.z)):0;
      // Slalom gates have no panel: the racer passes just inside the
      // turning pole, keeping SLALOM_POLE_CLEARANCE_M for the body.
      const slalom=g.gateKind==="slalom";
      const maxOffset=slalom?Math.max(0,g.width/2-SLALOM_POLE_CLEARANCE_M):g.width*(g.width<=8&&reversal>1.35?.13:.34);
      // Narrow open gates: keep at least 0.38 w (2.5-3 m) from the turning
      // pole (local +x for even ids, see turningPole), so the line never
      // grazes the panel; the full margin stays available on the open side.
      const inward=slalom?maxOffset:g.width<=8&&g.turning!==false?Math.min(maxOffset,g.width*.12):maxOffset;
      const towardPole=g.id%2===0?1:-1;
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
  racingTargets.set(gates,{end,points});
  return points;
}
/** A single C1 racing line used by gates, dye and test skier. */
export function raceSpline(gates:readonly Gate[],end:number,z:number) {
  const points=measuredRacingTargets(gates,end);
  let i=1;
  while(i<points.length-1&&points[i].z<z)i++;
  const a=points[i-1],b=points[i],p=points[Math.max(0,i-2)],q=points[Math.min(points.length-1,i+1)];
  const h=Math.max(.001,b.z-a.z),t=Math.max(0,Math.min(1,(z-a.z)/h));
  const slope=(a:Point,b:Point)=> (b.x-a.x)/Math.max(.001,b.z-a.z);
  const m0=(i===1?slope(a,b):.35*slope(p,a)+.65*slope(a,b))*h;
  const m1=(i===points.length-1?slope(a,b):.35*slope(a,b)+.65*slope(b,q))*h;
  const u=2*a.x-2*b.x+m0+m1,v=-3*a.x+3*b.x-2*m0-m1;
  return {x:((u*t+v)*t+m0)*t+a.x,slope:((3*u*t+2*v)*t+m0)/h,curvature:(6*u*t+2*v)/(h*h)};
}
