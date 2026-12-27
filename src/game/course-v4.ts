import type { Gate } from "./types";
import type { SmoothPiste, TerrainPatch, VenetoTerrain } from "./veneto-terrain";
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
/** Steps of the smooth piste in a 5 m cell, and how far it goes behind the
 * start and behind the finish line (m). */
const PISTE_SPLIT=4, BEHIND_START_M=45, RUNOUT_M=125;
/** The arena behind the line is prepared for racers who arrive at 100 km/h: the
 * snowcats fill the foot of a bank and plane its top. Each pass of the blade
 * brings every node this much closer to the mean of its neighbours. As measured,
 * the bank behind the downhill's line starts on a bend of 17 m of radius: racers
 * hit it with fourteen times their weight. */
const ARENA_PASSES=8, ARENA_BLADE=.5;
/** Ground this steep beside the piste is rock (about 50 degrees; the steepest
 * bank inside the nets has 46 to 49). */
const ROCK_SLOPE=1.2;
const AROUND=[[1,0],[0,1],[1,1],[1,-1],[-1,0],[0,-1],[-1,-1],[-1,1]] as const;
/** The raster of the snow alone. Where a rock wall stands beside the piste,
 * the snow in front of it is carried on in a straight line, node by node away
 * from the axis, so that the wall does not lift the snow at its foot. `kept`
 * marks the nodes of the wall, foot included: it stays as it was measured. */
function snowRaster(terrain:VenetoTerrain, raster:Float32Array) {
  const {columns,rows,east,north}=terrain.meta, snow=raster.slice(), kept=new Uint8Array(raster.length);
  const apart=new Float32Array(raster.length).fill(Infinity), nodes:number[]=[];
  for(let j=2;j<rows-2;j++) for(let i=2;i<columns-2;i++) {
    const [x,z]=terrain.project(east+5*i,north-5*j);
    if(z<-BEHIND_START_M-20||z>terrain.finishZ+RUNOUT_M+20) continue;
    const a=Math.abs(x-terrain.center(z));
    if(a<55) { apart[j*columns+i]=a; nodes.push(j*columns+i); }
  }
  for(const k of nodes.sort((a,b)=>apart[a]-apart[b])) {
    let steep=false, sum=0, count=0;
    for(const [di,dj] of AROUND) {
      const step=dj*columns+di, near=k+step, next=near+step;
      if(!(apart[near]<apart[k])) continue;
      steep||=Math.abs(raster[k]-snow[near])>ROCK_SLOPE*5*Math.hypot(di,dj);
      if(apart[next]<apart[near]) { sum+=2*snow[near]-snow[next]; count++; }
    }
    if(!steep||!count) continue;
    snow[k]=sum/count; kept[k]=1;
    for(const [di,dj] of AROUND) kept[k+dj*columns+di]=1;
  }
  const arena=nodes.flatMap(k=>{
    const z=terrain.project(east+5*(k%columns),north-5*Math.floor(k/columns))[1]-terrain.finishZ;
    const w=ARENA_BLADE*smooth(z/20)*smooth((RUNOUT_M-10-z)/20)*smooth((52-apart[k])/13);
    return w>0&&!kept[k] ? [[k,w] as const] : [];
  });
  for(let pass=0;pass<ARENA_PASSES;pass++) {
    const was=snow.slice();
    for(const [k,w] of arena) snow[k]+=w*((was[k-1]+was[k+1]+was[k-columns]+was[k+columns])/4-was[k]);
  }
  return {snow,kept};
}
/** Groomed snow has no creases. On the 5 m raster, two flat triangles a cell,
 * a racer who crossed the piste at 80 km/h was shaken by up to 3.6 g where the
 * ground is even: his skis left the snow and a held key got no answer. The
 * piste is cut into 1.25 m cells on a cubic B-spline through the raster, whose
 * slope turns evenly, and joins the raster at the edges, behind the start, at
 * the rock and at the end of the run-out (docs/VITESSE_REELLE.md). The start
 * deck is dug into it: when it joined the raster in front of the deck, racers
 * left the start over a crease of up to 7 degrees. */
export function smoothPiste(terrain:VenetoTerrain, raster:Float32Array):SmoothPiste {
  const {columns,rows,east,north}=terrain.meta, n=PISTE_SPLIT, end=terrain.finishZ+RUNOUT_M;
  const {snow,kept}=snowRaster(terrain,raster);
  const share=(u:number,v:number)=>{
    const [x,z]=terrain.project(east+5*u,north-5*v);
    return smooth((39-Math.abs(x-terrain.center(z)))/13)*smooth((z+BEHIND_START_M)/20)*smooth((end-z)/25);
  };
  const spline=(t:number)=>[(1-t)**3/6,(3*t**3-6*t*t+4)/6,(-3*t**3+3*t*t+3*t+1)/6,t**3/6];
  const weights=Array.from({length:n+1},(_,k)=>spline(k/n));
  const cell=new Int32Array(columns*rows).fill(-1), seen=new Set<number>(), blocks:number[][]=[];
  // Wider and longer than the piste itself: cells further out, where the axis
  // bends above all, still hold a corner of it.
  for(let z=-BEHIND_START_M-10;z<=end+10;z+=2.5) for(let a=-50;a<=50;a+=2.5) {
    const [e,g]=terrain.unproject(terrain.center(z)+a,z), i=Math.floor((e-east)/5), j=Math.floor((north-g)/5), k=j*columns+i;
    if(seen.has(k)||i<1||j<1||i>columns-3||j>rows-3) continue;
    seen.add(k);
    const block:number[]=[]; let any=false;
    for(let q=0;q<=n;q++) for(let p=0;p<=n;p++) {
      const fu=p/n, fv=q/n, wall=(1-fu)*((1-fv)*kept[k]+fv*kept[k+columns])+fu*((1-fv)*kept[k+1]+fv*kept[k+columns+1]);
      const w=(1-wall)*share(i+fu,j+fv);
      const A=raster[k],B=raster[k+1],C=raster[k+columns],D=raster[k+columns+1];
      const flat=fu+fv<=1 ? A+fu*(B-A)+fv*(C-A) : D+(1-fu)*(C-D)+(1-fv)*(B-D);
      let round=0;
      if(w>0) { any=true; for(let r=0;r<4;r++) for(let s=0;s<4;s++) round+=weights[q][r]*weights[p][s]*snow[k+(r-1)*columns+s-1]; }
      block.push(flat+w*(round-flat));
    }
    if(any) { cell[k]=blocks.length; blocks.push(block); }
  }
  const data=new Float64Array(blocks.length*(n+1)**2);
  blocks.forEach((b,i)=>data.set(b,i*(n+1)**2));
  return {split:n,cell,data};
}
export { turningPole } from "./gate-geometry";
export function gateSpacing(gates:readonly Gate[]) {
  return gates.map((g,i)=>{
    const p=turningPole(g),previous=i?turningPole(gates[i-1]):null;
    const distance=previous?Math.hypot(p.x-previous.x,p.z-previous.z):null;
    return {gate:i+1,x:g.x,z:g.z,width:g.width,heading:g.heading,turning:g.turning,turningPoleDistanceM:distance};
  });
}
