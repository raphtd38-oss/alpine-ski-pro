import { describe,it,expect } from "vitest";
import { COURSES,EQUIPMENT } from "../src/game/course";
import { initialState,FIXED_DT,stepPhysics } from "../src/game/physics";
import { PoleSimulation } from "../src/game/poles";
import { Race } from "../src/game/race";
import { raceLineControls } from "../src/game/race-line-driver";
import { sampleSnowSurface } from "../src/game/surface";
import { startGateImpulseFraction,startPushAcceleration } from "../src/game/start-gate";
import type { Controls } from "../src/game/types";

describe("collision false-positive regression — full schematic Cortina course",()=>{
  it("completes every gate with the real physics, poles, start wand and timing",()=>{
    const c=COURSES.SG,s=initialState(),poles=new PoleSimulation(c),race=new Race(c,"SG");
    const neutral:Controls={steer:0,tuck:false,brake:false,jump:false};
    race.start();
    let crestFlight=false,maxSpeed=0,maxHeight=0,light=0,medium=0;
    const diagnostics:unknown[]=[];
    for(let i=0;i<50000;i++){
      if(race.phase==="countdown"){race.tickCountdown(FIXED_DT);continue;}
      if(race.phase!=="racing")break;
      const before={...s}, gate=race.nextGate;
      let control=race.launchTime<1.92?neutral:raceLineControls(s,c,gate);
      // Exact same opening/crest protocol as the established browser regression.
      if(!crestFlight&&s.z>240&&s.z<355)control={...control,tuck:true,brake:false};
      const snow=sampleSnowSurface(s.x,s.z,c,"clear");
      stepPhysics(s,control,EQUIPMENT.SG,c,FIXED_DT,snow.grip,snow.ice,snow.depth);
      if(!s.crashCause)s.vz+=startPushAcceleration(c.id,race.launchTime)*FIXED_DT;
      race.launchTime+=FIXED_DT;
      const impulse=startGateImpulseFraction(c.id,before.z,s.z,before.x,s.x);
      if(impulse!==null&&!race.startGateOpened)race.openStartGate(impulse,FIXED_DT);
      poles.update(before,s,FIXED_DT);
      if(poles.lastBannerCrash)race.registerBannerCrash(poles.lastBannerGate);
      if(poles.lastContactLevel==="light")light++;
      if(poles.lastContactLevel==="medium")medium++;
      race.update(before,s,FIXED_DT,control.tuck);
      if(s.z>285&&s.height>.055)crestFlight=true;
      maxSpeed=Math.max(maxSpeed,Math.hypot(s.vx,s.vz));maxHeight=Math.max(maxHeight,s.height);
      if(gate!==race.nextGate||(!before.crashCause&&s.crashCause)){
        diagnostics.push({gate,x:s.x,z:s.z,vx:s.vx,vz:s.vz,missed:race.missed,cause:s.crashCause,contact:poles.lastContactLevel});
      }
    }
    const report={gate:race.nextGate,missed:race.missed,cause:s.crashCause,z:s.z,time:race.time,maxSpeed,maxHeight,light,medium,diagnostics};
    console.log("COLLISION FULL DESCENT",JSON.stringify(report));
    expect(race.phase,JSON.stringify(report)).toBe("finished");
    expect(race.nextGate,JSON.stringify(report)).toBe(c.gates.length);
    expect(race.missed,JSON.stringify(report)).toBe(0);
    expect(s.crashCause,JSON.stringify(report)).toBeUndefined();
    expect(race.result?.valid).toBe(true);
    expect(race.startGateImpulseTime).not.toBeNull();
    expect(race.finishBeamTime).not.toBeNull();
    expect(maxHeight).toBeGreaterThan(.05);
  },30000);
});
