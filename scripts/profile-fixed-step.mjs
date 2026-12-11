import {createServer} from "vite";
import {writeFileSync} from "node:fs";
import {resolve} from "node:path";
import {performance} from "node:perf_hooks";

const root=resolve(process.argv[2]||"."),out=process.argv[3];
const vite=await createServer({root,server:{middlewareMode:true,hmr:false},cacheDir:"/tmp/athlete-vite-profile"});
try {
  const {initialState,stepPhysics,FIXED_DT}=await vite.ssrLoadModule("/src/game/physics.ts");
  const {COURSES,EQUIPMENT,courseCenterX}=await vite.ssrLoadModule("/src/game/course.ts");
  const ticks=240,blocks=28,ms=[];
  let crashes=0;
  for(let b=0;b<blocks;b++) {
    const z=100+(b%4)*120,s={...initialState(),x:courseCenterX(z,COURSES.SG),z,vz:21};
    const then=performance.now();
    for(let i=0;i<ticks;i++)stepPhysics(s,{steer:i<110?.73:-.73,tuck:true,brake:false,jump:false},EQUIPMENT.SG,COURSES.SG,FIXED_DT);
    const elapsed=performance.now()-then;
    if(b>=4){ms.push(elapsed/ticks);if(s.crashCause)crashes++;}
  }
  ms.sort((a,b)=>a-b);
  writeFileSync(out,JSON.stringify({engine:process.version,terrain:"Cortina schematic",hz:120,ticksPerBlock:ticks,
    blocks:ms.length,warmup:4,crashedBlocks:crashes,medianMsPerStep:ms[12],p95MsPerStep:ms[22]},null,2)+"\n");
} finally {await vite.close();}
