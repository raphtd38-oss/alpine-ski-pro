import { describe, it, expect } from "vitest";
import { SlalomRun } from "../src/game/slalom/session";
import { FIXED_DT } from "../src/game/physics";
import { PLANAI_LENGTH, type Point } from "../src/game/slalom/planai";
import { clamp } from "../src/game/types";

/** Test-only driver. Uses ordinary steer/brake inputs, never modifies skier
 * state, gate judgement or gravity. Not imported by the browser runtime. */
function referenceLine(session: SlalomRun, verticalFraction: number, hold: number) {
  const points: Point[] = [{x:0,z:3}];
  for(let i=0;i<session.gates.length;i++){
    const g=session.gates[i];
    const f=g.figure==="vertical"?verticalFraction:.14;
    const x=g.turning.x+(g.outside.x-g.turning.x)*f;
    const z=g.turning.z+(g.outside.z-g.turning.z)*f;
    points.push({x,z});
    if(g.figure==="vertical" && session.gates[i+1]?.figure!=="vertical")
      points.push({x,z:z+hold});
  }
  points.push({x:0,z:PLANAI_LENGTH});points.sort((a,b)=>a.z-b.z);
  return (z:number)=>{
    let i=0;
    while(i+1<points.length-1 && points[i+1].z<z)i++;
    const a=points[i],b=points[i+1],before=points[Math.max(0,i-1)],after=points[Math.min(points.length-1,i+2)];
    const L=Math.max(.2,b.z-a.z),t=clamp((z-a.z)/L,0,1);
    const m0=(b.x-before.x)/Math.max(.5,b.z-before.z)*L;
    const m1=(after.x-a.x)/Math.max(.5,after.z-a.z)*L;
    const u=2*a.x-2*b.x+m0+m1,v=-3*a.x+3*b.x-2*m0-m1;
    return {x:((u*t+v)*t+m0)*t+a.x,slope:((3*u*t+2*v)*t+m0)/L,curvature:(6*u*t+2*v)/(L*L)};
  };
}

describe("Planai clean-run acceptance (unmodified player physics)",()=>{
  const styles=[
    {verticalFraction:.25,hold:1.3},
    {verticalFraction:.25,hold:2.4},
    {verticalFraction:.35,hold:1.3},
    {verticalFraction:.35,hold:2.4},
    {verticalFraction:.45,hold:1.3},
  ];
  for(const run of [1,2] as const)for(const [i,style] of styles.entries()){
    it("validates all 64 gates, run "+run+" line "+(i+1),()=>{
      const session=new SlalomRun(run);
      const sample=referenceLine(session,style.verticalFraction,style.hold);
      session.start();
      for(let tick=0;tick<Math.ceil(185/FIXED_DT)&&session.phase!=="finished";tick++){
        const s=session.state,v=Math.max(2,s.vz),lead=.39;
        const p=sample(s.z+v*lead);
        const acceleration=v*v*p.curvature+4*(p.x-s.x-s.vx*lead)+2.5*(v*p.slope-s.vx);
        const steer=clamp(Math.atan(acceleration*12.5/Math.max(12,v*v))/1.12,-1,1);
        session.tick({steer,tuck:false,brake:v>9,jump:false});
      }
      const misses=session.states.map((status,id)=>status==="passed"?null:id+1).filter(id=>id!==null);
      console.info("SL clean-run report",JSON.stringify({run,style:i+1,result:session.result,misses}));
      expect(session.phase).toBe("finished");
      expect(misses).toEqual([]);
      expect(session.result).toMatchObject({status:"OK",passed:64});
      expect(session.result!.time).toBeGreaterThan(35);
      expect(session.result!.time).toBeLessThan(110);
      expect(session.splits).toHaveLength(4);
      expect(session.splits.every((t,i)=>t>(session.splits[i-1]??0))).toBe(true);
    });
  }
});
