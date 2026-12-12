import { describe,it,expect } from "vitest";
import { SpeedRun,saveSpeedRecord } from "../src/game/speed/session";
import { makeSpeedCourse,speedHeight,speedCenter,SPEED_EQUIPMENT,SPEED_PROFILES,type SpeedMode,type Heat } from "../src/game/speed/courses";
import { FIXED_DT } from "../src/game/physics";
import { clamp } from "../src/game/types";
import { gateWorld } from "../src/game/gate-frame";

describe("V6 course and equipment separation",()=>{
 for(const mode of ["GS","DH"] as const){
  it(mode+" uses its own terrain and race equipment",()=>{
   const p=SPEED_PROFILES[mode],c=makeSpeedCourse(mode);
   expect(speedHeight(mode,0,0)-speedHeight(mode,0,c.length)).toBeCloseTo(p.drop,8);
   expect(c.gates).toHaveLength(p.count);
   expect(SPEED_EQUIPMENT[mode].length).toBe(mode==="GS"?1.93:2.18);
   for(let i=0;i<c.gates.length;i++){
    const g=c.gates[i];if(i>0)expect(g.z).toBeGreaterThan(c.gates[i-1].z);
    for(const side of [-1,1]){
     const pt=gateWorld(g,side*(g.width/2+1.03),0);
     expect(Math.abs(pt.x-speedCenter(mode,pt.z))).toBeLessThan(c.width/2);
    }
    if(mode==="DH")expect([530,1040,1580,3260].every(z=>g.z<z-24||g.z>z+85)).toBe(true);
   }
  });
 }
 it("GS heats differ; DH rejects a second heat",()=>{
  expect(makeSpeedCourse("GS",1).gates).not.toEqual(makeSpeedCourse("GS",2).gates);
  expect(()=>new SpeedRun("DH",2)).toThrow();
 });
 it("isolates local records and never replaces faster times",()=>{
  const data=new Map<string,string>(),storage={getItem:(k:string)=>data.get(k)??null,setItem:(k:string,v:string)=>{data.set(k,v);}};
  expect(saveSpeedRecord("GS",159.25,storage)).toBe(true);
  expect(saveSpeedRecord("DH",171.41,storage)).toBe(true);
  expect(saveSpeedRecord("GS",180,storage)).toBe(false);
  expect(data.size).toBe(2);
  expect(data.get("alpine-ski-pro:v6:GS:best")).toBe("159.25");
 });
});

/** Test-only steering controller; no import in player runtime. No state
 * correction, gate skipping, altered terrain or automatic player guidance. */
function drive(mode:SpeedMode,heat:Heat,cap:number,lead:number){
 const s=new SpeedRun(mode,heat);s.start();
 const points=[{x:0,z:3},...s.course.gates.map(g=>({x:g.x,z:g.z})),{x:0,z:s.course.length}];
 function sample(z:number){
  let i=0;while(i+1<points.length-1&&points[i+1].z<z)i++;
  const a=points[i],b=points[i+1],before=points[Math.max(0,i-1)],after=points[Math.min(points.length-1,i+2)];
  const L=b.z-a.z,t=clamp((z-a.z)/L,0,1);
  const m0=(b.x-before.x)/Math.max(.5,b.z-before.z)*L,m1=(after.x-a.x)/Math.max(.5,after.z-a.z)*L;
  const u=2*a.x-2*b.x+m0+m1,v=-3*a.x+3*b.x-2*m0-m1;
  return {x:((u*t+v)*t+m0)*t+a.x,slope:((3*u*t+2*v)*t+m0)/L,curv:(6*u*t+2*v)/(L*L)};
 }
 let peak=0,height=0,flight=0;
 for(let i=0;i<37000&&s.phase!=="finished";i++){
  const st=s.state,v=Math.max(2,st.vz),p=sample(st.z+v*lead);
  let steer:number;
  if(mode==="GS"){
   const preview=sample(st.z+v*(lead+.05));
   const target=Math.atan2(v*preview.slope+2*(preview.x-st.x-st.vx*(lead+.05)),v);
   const travel=Math.atan2(st.vx,Math.max(.5,st.vz));
   const rate=v*preview.curv/(1+preview.slope**2)+2.4*(target-.52*st.heading-.48*travel)-.65*st.yawRate;
   steer=clamp(Math.atan(rate*SPEED_EQUIPMENT.GS.radius/Math.max(3,Math.hypot(st.vx,st.vz)))/1.07,-1,1);
  }else{
   const ay=v*v*p.curv+3.5*(p.x-st.x-st.vx*lead)+2*(v*p.slope-st.vx);
   steer=clamp(Math.atan(ay*50/Math.max(30,v*v))/1.02,-.8,.8);
  }
  s.tick({steer,tuck:mode==="DH"&&Math.abs(steer)<.3,brake:v>cap,jump:false});
  peak=Math.max(peak,Math.hypot(st.vx,st.vz));height=Math.max(height,st.height);if(st.height>.01)flight+=FIXED_DT;
 }
 console.info("V6 clean run",JSON.stringify({mode,heat,cap,lead,result:s.result,peakKmh:peak*3.6,height,flight}));
 expect(s.result).toMatchObject({status:"OK",passed:s.gates.length});
 expect(s.splits).toHaveLength(4);
 expect(s.splits.every((t,i)=>t>(s.splits[i-1]??0))).toBe(true);
 if(mode==="DH"){expect(height).toBeGreaterThan(.5);expect(flight).toBeGreaterThan(1);expect(peak*3.6).toBeGreaterThan(95);}
}
describe("V6 clean-run acceptance",()=>{
 for(const heat of [1,2] as const)for(const [cap,lead] of [[13,.4],[17,.4],[21,.4]]){
  it("GS heat "+heat+" at "+cap,()=>drive("GS",heat,cap,lead),20000);
 }
 for(const [cap,lead] of [[28,.7],[33,.4],[33,.7],[38,.7]]){
  it("DH at "+cap+" lead "+lead,()=>drive("DH",1,cap,lead),20000);
 }
});
