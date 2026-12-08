import type { Gate } from "./types";
import type { VenetoTerrain } from "./veneto-terrain";
import { gateWorld } from "./gate-frame";
import { raceSpline } from "./race-spline";

const clamp=(x:number,a:number,b:number)=>Math.max(a,Math.min(b,x));
const smooth=(t:number)=>{t=clamp(t,0,1);return t*t*(3-2*t);};

/** Groom only the prepared lane; never alter the surrounding Dolomites.
 * Native 5m mesh and collision still sample exactly the same raster.
 * Lock the timing endpoints and retain broad crests/depressions. */
export function groomV4Raster(terrain:VenetoTerrain, original:Float32Array):Float32Array {
  const {columns,rows,east,north}=terrain.meta;
  const output=original.slice();
  for(let j=2;j<rows-2;j++) for(let i=2;i<columns-2;i++){
    const [x,z]=terrain.project(east+i*5,north-j*5);
    const lateral=Math.abs(x-terrain.center(z));
    if(z<=0||z>=terrain.finishZ||lateral>=39)continue;
    const weight=smooth((39-lateral)/13)*smooth(z/25)*smooth((terrain.finishZ-z)/25);
    if(weight<=0)continue;
    let sum=0,norm=0;
    for(let v=-2;v<=2;v++)for(let u=-2;u<=2;u++){
      const w=(3-Math.abs(u))*(3-Math.abs(v));
      sum+=original[(j+v)*columns+i+u]*w;norm+=w;
    }
    const k=j*columns+i;
    // Limit local modification to 1.5m: not a synthetic flat platform.
    output[k]=original[k]+weight*clamp(sum/norm-original[k],-1.5,1.5);
  }
  return output;
}
/** Game-specific course-setting targets, not a homologated FIS set.
 * Fewer gates than the Olympic 43 allow longer arcs without straightening
 * the race line. Preserve the measured terrain and actual gate openings. */
export const V4_GATE_TARGET = {min:26,max:34,intervalM:64,minStationM:43,minArcM:51} as const;
export function v4TurnOffset(id:number,count:number):number{
  const f=id/(count-1);
  if(id===0||id===count-1)return 0;
  // Open the steep start, increase the traverse in the middle/lower piste,
  // then progressively unwind towards the finish. Alternation is retained.
  const amplitude=f<.18?8:f<.39?10:f<.76?12: f<.9?11:7;
  const variation=[0,1,-1,0,2,-1][id%6];
  if(id===Math.round((count-1)*.34)||id===Math.round((count-1)*.67))
    return (id%2? -1:1)*3;
  return (id%2?-1:1)*(amplitude+variation);
}
/** Course-setting relief for very sharp reversals on a steep face.
 * Shift the apex slightly toward the chord, without changing station or width.
 * Unlike a control/scoring tolerance this changes the real visible gate.
 * Retain its side of the piste and at least 4m of lateral offset. */
export function steepApexRelief(a:Gate,g:Gate,b:Gate,center:number,grade:number):number{
  const incoming=Math.atan2(g.x-a.x,g.z-a.z);
  const outgoing=Math.atan2(b.x-g.x,b.z-g.z);
  const reversal=Math.abs(Math.atan2(Math.sin(incoming-outgoing),Math.cos(incoming-outgoing)));
  if(grade<.25 || reversal<80*Math.PI/180) return g.x;
  const chord=a.x+(b.x-a.x)*(g.z-a.z)/(b.z-a.z);
  const offset=g.x-center;
  if(Math.abs(offset)<=4 || (chord-g.x)*offset>=0) return g.x;
  return g.x+Math.sign(chord-g.x)*Math.min(2,Math.abs(chord-g.x),Math.abs(offset)-4);
}
export function turningPole(g:Gate) {
  return gateWorld(g,(g.id%2===0?1:-1)*g.width/2,0);
}
export function gateSpacing(gates:readonly Gate[]) {
  return gates.map((g,i)=>{
    const p=turningPole(g),previous=i?turningPole(gates[i-1]):null;
    const distance=previous?Math.hypot(p.x-previous.x,p.z-previous.z):null;
    return {gate:i+1,x:g.x,z:g.z,width:g.width,heading:g.heading,turning:g.turning,turningPoleDistanceM:distance};
  });
}

/** Adaptive SG gate count with independent sector offsets and
 * placement penalties for abrupt terrain curvature. No player autopilot. */
export function buildV4Gates(terrain:Pick<VenetoTerrain,"finishZ"|"center"|"height">):Gate[] {
  const end=terrain.finishZ,first=55,last=end-38;
  if(last-first<(V4_GATE_TARGET.min-1)*V4_GATE_TARGET.minStationM)
    throw new Error("Course too short for a safe V4 Super-G set");
  const axis=(z:number)=>{
    let sum=0,weight=0;
    for(let d=-24;d<=24;d+=4){
      const w=25-Math.abs(d);
      sum+=terrain.center(clamp(z+d,0,end))*w;weight+=w;
    }
    return clamp(sum/weight,terrain.center(z)-12,terrain.center(z)+12);
  };
  // FIS 1001.2: course length is a measured distance, not a projected Z.
  // Compute a 3D arc on the prepared piste, without stretching the DEM.
  const steps=Math.ceil((last-first)/2);
  const samples=Array.from({length:steps+1},(_,i)=>{
    const z=first+(last-first)*i/steps,x=axis(z);
    return {z,x,h:terrain.height(x,z),s:0};
  });
  for(let i=1;i<samples.length;i++){
    const a=samples[i-1],b=samples[i];
    b.s=a.s+Math.hypot(b.x-a.x,b.z-a.z,b.h-a.h);
  }
  const total=samples[steps].s;
  const preferred=Math.min(V4_GATE_TARGET.max,
    Math.round(total/V4_GATE_TARGET.intervalM)+1,
    Math.floor((last-first)/V4_GATE_TARGET.minStationM)+1);
  const solve=(count:number):Gate[]|null=>{
  const intervals=count-1,mean=total/intervals;
  const offsets=Array.from({length:count},(_,i)=>v4TurnOffset(i,count));
  const flow=new Set([0,Math.round(intervals*.34),Math.round(intervals*.67),intervals]);
  // Global 3D placement with a spacing target near 64m, NOT a FIS minimum.
  // Never squeeze the gates in just to reach an externally imposed count.
  const weights=Array.from({length:intervals},(_,i)=>1+.08*Math.sin(i*.72)+.06*Math.sin(i*1.63));
  const sum=weights.reduce((a,b)=>a+b,0);
  const target=weights.map(w=>total*w/sum);
  const minArc=Math.max(V4_GATE_TARGET.minArcM,mean*.79);
  const coords=(id:number,j:number)=>{
    const z=samples[j].z,x=clamp(samples[j].x+offsets[id],terrain.center(z)-24,terrain.center(z)+24);
    return {x,z,h:terrain.height(x,z)};
  };
  const costs=Array.from({length:count},()=>new Float64Array(steps+1).fill(Infinity));
  const parents=Array.from({length:count},()=>new Int32Array(steps+1).fill(-1));
  costs[0][0]=0;
  let cumulative=0;
  for(let id=1;id<count;id++){
    cumulative+=target[id-1];
    const current=samples.map((_,j)=>coords(id,j));
    const previous=samples.map((_,j)=>coords(id-1,j));
    for(let j=1;j<=steps;j++){
      if(id===intervals&&j!==steps)continue;
      if(id!==intervals&&Math.abs(samples[j].s-cumulative)>85)continue;
      const p=current[j];
      const curvature=(terrain.height(p.x,p.z-8)-2*p.h+terrain.height(p.x,p.z+8))/64;
      const cross=Math.abs(terrain.height(p.x-3,p.z)-terrain.height(p.x+3,p.z))/6;
      const site=Math.abs(curvature)*180+cross*1.5;
      for(let k=j-1;k>=0;k--){
        const gap=samples[j].s-samples[k].s;
        if(gap>Math.max(100,mean*2.2))break;
        if(gap<minArc||p.z-previous[k].z<V4_GATE_TARGET.minStationM||!Number.isFinite(costs[id-1][k]))continue;
        const q=previous[k],chord=Math.hypot(p.x-q.x,p.z-q.z,p.h-q.h);
        const short=Math.max(0,56-chord);
        const cost=costs[id-1][k]+site+((gap-target[id-1])/7)**2+(short/4)**2;
        if(cost<costs[id][j]){costs[id][j]=cost;parents[id][j]=k;}
      }
    }
  }
  if(!Number.isFinite(costs[intervals][steps]))return null;
  const stations=new Array<number>(count);
  let index=steps;
  for(let id=intervals;id>=0;id--){stations[id]=index;if(id)index=parents[id][index];}
  const gates:Gate[]=stations.map((j,id)=>{
    const p=coords(id,j);
    return {id,x:p.x,z:p.z,width:7+.5*Math.sin(id*.83),turning:!flow.has(id),estimated:true};
  });
  // Keep the intended turn amplitude. Previous unconstrained relaxation
  // flattened entire sectors to the piste axis. Only a small site adjustment
  // is permitted for steep crossfall; no minimizing the zigzag itself.
  for(let i=1;i<gates.length-1;i++){
    const g=gates[i],nominal=g.x;
    let best=nominal,score=Infinity;
    for(const d of [-2,-1,0,1,2]){
      const x=nominal+d,relative=x-axis(g.z);
      if(Math.abs(x-terrain.center(g.z))>25)continue;
      if(Math.abs(offsets[i])>=7&&Math.sign(relative)!==Math.sign(offsets[i]))continue;
      if(Math.abs(offsets[i])>=7&&Math.abs(relative)<Math.abs(offsets[i])-2)continue;
      const cross=Math.abs(terrain.height(x-3,g.z)-terrain.height(x+3,g.z))/6;
      const h=terrain.height(x,g.z);
      const curvature=Math.abs(terrain.height(x,g.z-6)-2*h+terrain.height(x,g.z+6))/36;
      const cost=.25*d*d+cross*2+curvature*80;
      if(cost<score){score=cost;best=x;}
    }
    g.x=best;
  }
  // Evaluate the final course-setting angles, not the test skier's result.
  // Read an unchanged snapshot so adjacent adjustments do not cascade.
  const snapshot=gates.map(g=>({...g}));
  for(let i=1;i<gates.length-1;i++){
    const g=snapshot[i];
    const grade=(terrain.height(g.x,g.z-5)-terrain.height(g.x,g.z+5))/10;
    gates[i].x=steepApexRelief(snapshot[i-1],g,snapshot[i+1],terrain.center(g.z),grade);
  }
  // Reject an adjustment that sacrifices the real 3D gate spacing.
  for(let i=1;i<gates.length;i++){
    const a=gates[i-1],b=gates[i];
    if(Math.hypot(b.x-a.x,b.z-a.z,terrain.height(b.x,b.z)-terrain.height(a.x,a.z))<50){
      gates[i-1].x=snapshot[i-1].x;gates[i].x=snapshot[i].x;
    }
  }
  const oriented=gates.map(g=>({...g,heading:Math.atan(raceSpline(gates,end,g.z).slope)}));
  // The station gap minus the two maximum half-openings exceeds 25m
  // even when the gate planes rotate; check the actual pole positions too.
  if(gateSpacing(oriented).some(g=>g.turningPoleDistanceM!==null&&g.turningPoleDistanceM<25))
    return null;
  return oriented;
  };
  // If a safe set cannot fit the relief, try fewer gates rather than
  // weakening the spacing constraints or removing the turning amplitude.
  for(let count=preferred;count>=V4_GATE_TARGET.min;count--){
    const gates=solve(count);
    if(gates)return gates;
  }
  throw new Error("Course too short or unsuitable for a safe V4 Super-G set");
}
