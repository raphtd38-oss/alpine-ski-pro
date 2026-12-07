import { describe,it,expect } from "vitest";
import { initialState,stepPhysics,FIXED_DT } from "../src/game/physics";
import { COURSES,EQUIPMENT,courseCenterX } from "../src/game/course";
import { PoleSimulation } from "../src/game/poles";
import { detectBannerContact,BANNER_PANEL_WIDTH_M } from "../src/game/banner-contact";
import { gateWorld } from "../src/game/gate-frame";
import { Race,replayAt } from "../src/game/race";
import { gateCrashPose } from "../src/render/gate-crash-pose";
import { beginMajorCrash,contactLevel,crashSettled,poleApproachSpeed } from "../src/game/crash";
const controls={steer:0,tuck:false,brake:false,jump:false};
const gate={id:0,x:0,z:10,width:7.6};
const course={...COURSES.SG,gates:[gate],length:100};
const cross=(x:number,vz=26)=>{const a={...initialState(),x,z:9,vz};return {a,b:{...a,z:11}}};
describe("V4 collision integration",()=>{
  it("clean corridor remains open, including all 42 gate centres",()=>{
    const sim=new PoleSimulation(COURSES.SG);
    for(const g of COURSES.SG.gates){
      const h=g.heading??0;
      const a={...initialState(),x:g.x-Math.sin(h),z:g.z-Math.cos(h),vx:26*Math.sin(h),vz:26*Math.cos(h)};
      const b={...a,x:g.x+Math.sin(h),z:g.z+Math.cos(h)};
      sim.update(a,b,FIXED_DT);
      expect(sim.lastBannerHit).toBe(false);expect(b.crashCause).toBeUndefined();
    }
  });
  it("upgrades an earlier light touch to a critical intrusion",()=>{
    const sim=new PoleSimulation(course);
    const light=cross(3.65);
    sim.update(light.a,light.b,FIXED_DT);
    expect(light.b.crashCause).toBeUndefined();
    const hard=cross(4.19);
    sim.update(hard.a,hard.b,FIXED_DT);
    expect(hard.b.crashCause).toBe("banner");
    expect(hard.b.z).toBeLessThan(10);
    for(let i=0;i<120;i++){
      stepPhysics(hard.b,controls,EQUIPMENT.SG,course,FIXED_DT);
      if(hard.b.crashBarrier) expect(hard.b.z).toBeLessThanOrEqual(9.77);
    }
  });
  it("redirects severe banner impacts into a dissipative slide clear of either panel",()=>{
    for(const side of [-1,1]) for(const penetration of [.4,.6]){
      const sim=new PoleSimulation(course);
      const {a,b}=cross(side*(gate.width/2+BANNER_PANEL_WIDTH_M*penetration),24);
      sim.update(a,b,FIXED_DT);
      expect(b.crashCause).toBe("banner");
      const initialX=b.x;
      const speed=Math.hypot(b.vx,b.vz);
      expect(speed).toBeGreaterThan(4);
      expect(speed).toBeLessThan(12);
      for(let i=0;i<120;i++){
        stepPhysics(b,controls,EQUIPMENT.SG,course,FIXED_DT);
        if(b.crashBarrier) expect(b.z).toBeLessThanOrEqual(9.77);
      }
      expect(b.crashBarrier).toBeUndefined();
      expect(Math.abs(b.x-initialX)).toBeGreaterThan(.6);
      expect(b.crashCause).toBe("banner");
      expect(b.edgeLeft).toBe(0);
    }
  });
  it("normal protected SL contact is light, direct fast shin impact is violent",()=>{
    expect(contactLevel(25,25,.6,"arm","pole",true)).toBe("light");
    expect(contactLevel(32,32,1,"shin","pole")).toBe("violent");
    const sl={...course,gates:[{...gate,gateKind:"slalom" as const}]};
    const s=new PoleSimulation(sl),a=cross(3.45,24);
    s.update(a.a,a.b,FIXED_DT);
    expect(s.lastBannerHit).toBe(false);expect(a.b.crashCause).toBeUndefined();
    const sim=new PoleSimulation(course),b=cross(3.8,30);
    sim.update(b.a,b.b,FIXED_DT);
    expect(b.b.crashCause).toBe("pole");
  });
  it("uses the pole approach angle rather than the gate plane normal",()=>{
    expect(poleApproachSpeed(28,0,2,0)).toBeCloseTo(28);
    expect(poleApproachSpeed(28,0,2,.26)).toBeCloseTo(0);
    expect(poleApproachSpeed(0,28,.13,2)).toBeCloseTo(28*Math.sqrt(.75));
  });
  it("detects parallel and rotated swept fabric contacts without penalizing an exterior brush",()=>{
    const g={...gate,heading:.65};
    const a={...initialState(),...gateWorld(g,3.8-.5,-.05),vx:20,vz:3};
    const b={...a,...gateWorld(g,3.8+.65,-.05)};
    expect(detectBannerContact(a,b,g)?.crash).toBe(true);
    const far=cross(3.8+BANNER_PANEL_WIDTH_M+.2);
    expect(detectBannerContact(far.a,far.b,gate)?.crash).toBe(false);
    const high=cross(4.4);high.a.height=high.b.height=3;
    expect(detectBannerContact(high.a,high.b,gate)).toBeNull();
  });
  it("detects a shin strike after the arm-contact latch at 120 Hz",()=>{
    const sim=new PoleSimulation(course);
    let s={...initialState(),x:3.8,z:8.8,vz:32};
    for(let i=0;i<8;i++){
      const a={...s};s.z+=s.vz*FIXED_DT;
      sim.update(a,s,FIXED_DT);
      if(s.crashCause)break;
    }
    expect(s.crashCause).toBe("pole");
    expect(sim.lastContactLevel).toBe("violent");
  });
  it("loss of balance at speed triggers permanent edge loss",()=>{
    const s={...initialState(),z:20,vx:18,vz:24,balance:0,skid:1};
    stepPhysics(s,controls,EQUIPMENT.SG,course,FIXED_DT);
    expect(s.crashCause).toBe("edge");
  });
  it("unbalanced high-energy landing triggers major crash",()=>{
    const s={...initialState(),z:20,vz:25,height:.01,verticalSpeed:-22,balance:.15,skid:.95};
    stepPhysics(s,controls,EQUIPMENT.SG,course,FIXED_DT);
    expect(s.crashCause).toBe("landing");
  });
  it("high outward speed at safety net retires the athlete",()=>{
    const s={...initialState(),z:20,vx:30,vz:25};
    s.x=courseCenterX(s.z,course)+course.width/2-.72;
    stepPhysics(s,controls,EQUIPMENT.SG,course,FIXED_DT);
    expect(s.crashCause).toBe("boundary");
  });
  it("slides, ignores controls, cannot finish valid or stand up, records replay",()=>{
    const a={...initialState(),z:20,vz:22,vx:4};
    const s={...a},race=new Race(course,"SG");race.phase="racing";
    beginMajorCrash(s,"banner",1,.8);
    for(let i=0;i<120*9;i++){
      const before={...s};
      stepPhysics(s,{steer:1,tuck:true,brake:false,jump:true},EQUIPMENT.SG,course,FIXED_DT);
      race.update(before,s,FIXED_DT,false);
      expect(s.edgeLeft).toBe(0);expect(s.balance).toBe(0);
    }
    expect(s.z).toBeGreaterThan(a.z);expect(crashSettled(s)).toBe(true);
    expect(race.phase).toBe("finished");expect(race.result?.valid).toBe(false);
    expect(race.result?.retirement).toBe("banner");
    expect(race.frames.some(f=>f.crashCause==="banner")).toBe(true);
    expect(race.competitionTime).toBe(race.result?.time);
    const last=race.frames.at(-1)!;
    expect(last.t).toBeGreaterThan(race.competitionTime);
    expect(replayAt(race.frames,last.t)?.crashCause).toBe("banner");
    expect(replayAt(race.frames,last.t)?.crashTravelHeading).toBeCloseTo(Math.atan2(a.vx,a.vz));
    expect(Math.hypot(last.vx??0,last.vz??0)).toBeLessThan(.6);
    expect(gateCrashPose(s.gateCrashElapsed,1,.8,"banner").bodyRollDeg).toBeGreaterThan(70);
    expect(gateCrashPose(1,1,.8,"landing").bodyPitchDeg).not.toBe(gateCrashPose(1,1,.8,"edge").bodyPitchDeg);
  });
});
