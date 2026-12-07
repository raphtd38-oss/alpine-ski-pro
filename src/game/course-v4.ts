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
/** Signed curvature of the circle through three plan-view points (1/m). */
export function threePointCurvature(a:{x:number,z:number},b:{x:number,z:number},c:{x:number,z:number}):number{
  const ab=Math.hypot(b.x-a.x,b.z-a.z),bc=Math.hypot(c.x-b.x,c.z-b.z),ac=Math.hypot(c.x-a.x,c.z-a.z);
  const area2=(b.x-a.x)*(c.z-a.z)-(b.z-a.z)*(c.x-a.x);
  return 2*area2/Math.max(1e-9,ab*bc*ac);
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

/** 43 groups, 39 directional, with independent sector offsets and
 * placement penalties for abrupt terrain curvature. No player autopilot. */
export function buildV4Gates(terrain:Pick<VenetoTerrain,"finishZ"|"center"|"height">):Gate[] {
  const end=terrain.finishZ,first=55,last=end-38;
  if(last-first<42*33)throw new Error("Course too short for 43 safe SG gate groups");
  const flow=new Set([0,13,28,42]);
  const offsets=[0,-3,5,-6,7,-6,5,-7,8,-7,6,-5,4,0,-6,7,-9,8,-7,9,-8,7,-6,7,-8,6,-5,4,0,-6,7,-6,8,-7,6,-5,6,-7,6,-5,4,-3,0];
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
  const total=samples[steps].s, mean=total/42;
  // 45–60m is our design target, NOT a FIS minimum.
  // Distribute all 42 intervals globally; independent +/-8m tweaks can
  // create a short interval right next to a long one.
  const weights=Array.from({length:42},(_,i)=>1+.08*Math.sin(i*.72)+.06*Math.sin(i*1.63));
  const sum=weights.reduce((a,b)=>a+b,0);
  const target=weights.map(w=>total*w/sum);
  const minArc=Math.min(42,mean*.86);
  const coords=(id:number,j:number)=>{
    const z=samples[j].z,x=samples[j].x+offsets[id]*.65;
    return {x,z,h:terrain.height(x,z)};
  };
  const costs=Array.from({length:43},()=>new Float64Array(steps+1).fill(Infinity));
  const parents=Array.from({length:43},()=>new Int32Array(steps+1).fill(-1));
  costs[0][0]=0;
  let cumulative=0;
  for(let id=1;id<43;id++){
    cumulative+=target[id-1];
    const current=samples.map((_,j)=>coords(id,j));
    const previous=samples.map((_,j)=>coords(id-1,j));
    for(let j=1;j<=steps;j++){
      if(id===42&&j!==steps)continue;
      if(id!==42&&Math.abs(samples[j].s-cumulative)>85)continue;
      const p=current[j];
      const curvature=(terrain.height(p.x,p.z-8)-2*p.h+terrain.height(p.x,p.z+8))/64;
      const cross=Math.abs(terrain.height(p.x-3,p.z)-terrain.height(p.x+3,p.z))/6;
      const site=Math.abs(curvature)*180+cross*1.5;
      for(let k=j-1;k>=0;k--){
        const gap=samples[j].s-samples[k].s;
        if(gap>Math.max(100,mean*2.2))break;
        if(gap<minArc||p.z-previous[k].z<33||!Number.isFinite(costs[id-1][k]))continue;
        const q=previous[k],chord=Math.hypot(p.x-q.x,p.z-q.z,p.h-q.h);
        const short=Math.max(0,45-chord);
        const cost=costs[id-1][k]+site+((gap-target[id-1])/7)**2+(short/4)**2;
        if(cost<costs[id][j]){costs[id][j]=cost;parents[id][j]=k;}
      }
    }
  }
  if(!Number.isFinite(costs[42][steps]))throw new Error("43 SG gates cannot meet the measured spacing constraints");
  const stations=new Array<number>(43);
  let index=steps;
  for(let id=42;id>=0;id--){stations[id]=index;if(id)index=parents[id][index];}
  const gates:Gate[]=stations.map((j,id)=>{
    const p=coords(id,j);
    return {id,x:p.x,z:p.z,width:7+.5*Math.sin(id*.83),turning:!flow.has(id),estimated:true};
  });
  // Optimize a physical line rather than a sequence of gate-centre zigzags.
  // Reference 25 m/s (~90 km/h), lateral acceleration budget 8 m/s².
  // These are tuning targets, not FIS requirements.
  const nominalX=gates.map(g=>g.x);
  const pts=()=>[{x:0,z:0},...gates,{x:0,z:end}];
  const turnCost=(a:{x:number,z:number},b:{x:number,z:number},c:{x:number,z:number})=>{
    const k=threePointCurvature(a,b,c);
    const demand=25*25*Math.abs(k);
    return 0.08*demand*demand+0.9*Math.max(0,demand-8)**2;
  };
  const localCost=(i:number)=>{
    const p=pts(),j=i+1,g=gates[i];
    let cost=.014*(g.x-nominalX[i])**2;
    for(let k=Math.max(1,j-1);k<=Math.min(p.length-2,j+1);k++)
      cost+=turnCost(p[k-1],p[k],p[k+1]);
    for(const n of [i-1,i+1])if(n>=0&&n<gates.length){
      const q=gates[n];
      const gap=Math.hypot(g.x-q.x,g.z-q.z,terrain.height(g.x,g.z)-terrain.height(q.x,q.z));
      cost+=.09*Math.max(0,45-gap)**2+.015*Math.max(0,gap-65)**2;
    }
    const cross=Math.abs(terrain.height(g.x-3,g.z)-terrain.height(g.x+3,g.z))/6;
    cost+=cross*2;
    return cost;
  };
  // Bounded coordinate descent: cut the tightest corners while staying
  // inside the groomed core (pole extent leaves additional safety margin).
  for(let pass=0;pass<20;pass++){
    for(let n=0;n<gates.length;n++){
      const i=pass%2?n:gates.length-1-n,g=gates[i],old=g.x;
      let best=old,score=localCost(i);
      for(const d of [-4,-2,-1,1,2,4]){
        const x=old+d;
        if(Math.abs(x-terrain.center(g.z))>25||Math.abs(x-nominalX[i])>19)continue;
        g.x=x;const cost=localCost(i);
        if(cost<score-1e-8){score=cost;best=x;}
      }
      g.x=best;
    }
  }
  const oriented=gates.map(g=>({...g,heading:Math.atan(raceSpline(gates,end,g.z).slope)}));
  // A 33m station gap minus the two maximum half-openings is >25m
  // even when the gate planes rotate; check the actual pole positions too.
  if(gateSpacing(oriented).some(g=>g.turningPoleDistanceM!==null&&g.turningPoleDistanceM<25))
    throw new Error("V4 gate spacing violates the 25m turning-pole limit");
  return oriented;
}
