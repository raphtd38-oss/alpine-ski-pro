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
  const samples=[{z:first,s:0}];
  for(let z=first;z<last;){
    const previous=z;z=Math.min(last,z+2);
    samples.push({z,s:samples.at(-1)!.s+Math.hypot(z-previous,terrain.center(z)-terrain.center(previous))});
  }
  const total=samples.at(-1)!.s;
  const at=(s:number)=>{
    let a=0,b=samples.length-1;
    while(b-a>1){const m=(a+b)>>1;if(samples[m].s<=s)a=m;else b=m;}
    const p=samples[a],q=samples[b];return p.z+(q.z-p.z)*(s-p.s)/(q.s-p.s);
  };
  const flow=new Set([0,13,28,42]);
  // Explicit course-setter rhythm: straighter start and finish, wider arcs
  // in the open middle, tighter but not slalom-like traverses.
  const offsets=[0,-3,5,-6,7,-6,5,-7,8,-7,6,-5,4,0,-6,7,-9,8,-7,9,-8,7,-6,7,-8,6,-5,4,0,-6,7,-6,8,-7,6,-5,6,-7,6,-5,4,-3,0];
  // A local average filters sharp OSM polyline kinks, not the physical terrain.
  const axis=(z:number)=>{
    let sum=0,weight=0;
    for(let d=-24;d<=24;d+=4){
      const w=25-Math.abs(d);
      sum+=terrain.center(clamp(z+d,0,end))*w;weight+=w;
    }
    return clamp(sum/weight,terrain.center(z)-12,terrain.center(z)+12);
  };
  const gates:Gate[]=[];
  for(let id=0;id<43;id++){
    const nominal=at(total*id/42);
    const lower=id?gates[id-1].z+33:first;
    const upper=last-(42-id)*33;
    const center=clamp(nominal,lower,upper);
    let z=center,best=Infinity;
    const width=7+0.5*Math.sin(id*.83);
    for(let delta=-8;delta<=8;delta+=2){
      const zz=clamp(center+delta,lower,upper);
      if(id===0||id===42){z=id===0?first:last;break;}
      const x=axis(zz)+offsets[id]*.65;
      const h=terrain.height(x,zz);
      const curvature=(terrain.height(x,zz-8)-2*h+terrain.height(x,zz+8))/64;
      const cross=Math.abs(terrain.height(x-3,zz)-terrain.height(x+3,zz))/6;
      const cost=Math.abs(curvature)*180+cross*1.5+Math.abs(delta)*.035;
      if(cost<best){best=cost;z=zz;}
    }
    const x=axis(z)+offsets[id]*.65;
    gates.push({id,x,z,width,turning:!flow.has(id),estimated:true});
  }
  // Relax alternating centre placements where a macro bend already provides
  // a directional change. Preserve explicit turns on straight stretches.
  const original=gates.map(g=>g.x);
  for(let pass=0;pass<12;pass++){
    for(let n=1;n<gates.length-1;n++){
      const i=pass%2?n:gates.length-1-n;
      const a=gates[i-1],g=gates[i],b=gates[i+1];
      const line=a.x+(b.x-a.x)*(g.z-a.z)/(b.z-a.z);
      const change=clamp((line-g.x)*.20,-2,2);
      const allowed=flow.has(i)?6:4.5;
      g.x=clamp(g.x+change,original[i]-allowed,original[i]+allowed);
    }
  }
  const oriented=gates.map(g=>({...g,heading:Math.atan(raceSpline(gates,end,g.z).slope)}));
  // A 33m station gap minus the two maximum half-openings is >25m
  // even when the gate planes rotate; check the actual pole positions too.
  if(gateSpacing(oriented).some(g=>g.turningPoleDistanceM!==null&&g.turningPoleDistanceM<25))
    throw new Error("V4 gate spacing violates the 25m turning-pole limit");
  return oriented;
}
