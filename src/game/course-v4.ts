import type { Gate } from "./types";
import type { VenetoTerrain } from "./veneto-terrain";
import { turningPole } from "./gate-geometry";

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
/** Longest stretch (m) of the fall line that the snow over an underpass spans,
 * and its greatest depth (m). */
const COVER_SPAN=35, COVER_DEPTH=2.5;
/** Lay the winter snow over the paths that cross under the piste in a tunnel
 * (`stations`, m down the course). The summer survey shows their cutting, a
 * bank and a flat bench; the race goes over it on one even slope. Snow is
 * only added, up to the straight line between the edges of the cutting. */
export function coverUnderpasses(terrain:VenetoTerrain, original:Float32Array, stations:readonly number[]):Float32Array {
  const {columns,rows,east,north}=terrain.meta;
  const output=original.slice();
  for(let j=0;j<rows;j++) for(let i=0;i<columns;i++){
    const [x,z]=terrain.project(east+i*5,north-j*5);
    const near=Math.min(...stations.map(s=>Math.abs(z-s)));
    if(near>=30)continue;
    const lateral=Math.abs(x-terrain.center(z));
    if(lateral>=39)continue;
    const weight=smooth((39-lateral)/13)*smooth((30-near)/10), h=terrain.height(x,z);
    let fill=0;
    for(let a=2.5;a<COVER_SPAN;a+=2.5) for(let b=2.5;a+b<=COVER_SPAN;b+=2.5){
      const up=terrain.height(x,z-a),down=terrain.height(x,z+b);
      fill=Math.max(fill,up+(down-up)*a/(a+b)-h);
    }
    output[j*columns+i]=original[j*columns+i]+weight*Math.min(fill,COVER_DEPTH);
  }
  return output;
}
export { turningPole } from "./gate-geometry";
export function gateSpacing(gates:readonly Gate[]) {
  return gates.map((g,i)=>{
    const p=turningPole(g),previous=i?turningPole(gates[i-1]):null;
    const distance=previous?Math.hypot(p.x-previous.x,p.z-previous.z):null;
    return {gate:i+1,x:g.x,z:g.z,width:g.width,heading:g.heading,turning:g.turning,turningPoleDistanceM:distance};
  });
}
