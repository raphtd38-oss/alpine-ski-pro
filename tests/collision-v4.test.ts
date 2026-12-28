import { describe,it,expect } from "vitest";
import { initialState,stepPhysics,FIXED_DT } from "../src/game/physics";
import { COURSES,EQUIPMENT,courseCenterX } from "../src/game/course";
import { safetyNet } from "../src/game/finish-compound";
import { NET_LANE } from "../src/game/soft-net";
import { PANEL_RELEASE_NS, PoleSimulation } from "../src/game/poles";
import { TOTAL_MASS } from "../src/game/athlete/dynamics";
import { detectBannerContact,BANNER_PANEL_WIDTH_M } from "../src/game/banner-contact";
import { gateWorld } from "../src/game/gate-frame";
import { Race,replayAt } from "../src/game/race";
import { slideVelocity,netVelocity } from "../src/game/crash-slide";
import type { Frame } from "../src/game/types";
import { beginMajorCrash,crashSettled } from "../src/game/crash";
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
    // Boots at 3.55±0.192 m: the inner pole (3.80 m) passes 6 cm outside the
    // right boot. At 3.65 the pole would pass between the boots, which is a
    // straddle (ICR: both feet must cross the gate line) and now a fall.
    const light=cross(3.55);
    sim.update(light.a,light.b,FIXED_DT);
    expect(light.b.crashCause).toBeUndefined();
    const hard=cross(4.19);
    sim.update(hard.a,hard.b,FIXED_DT);
    expect(hard.b.crashCause).toBe("banner");
  });
  it("lets a severe banner impact through the panel, into a dissipative slide on either side",()=>{
    for(const side of [-1,1]) for(const penetration of [.4,.6]){
      const sim=new PoleSimulation(course);
      const {a,b}=cross(side*(gate.width/2+BANNER_PANEL_WIDTH_M*penetration),24);
      sim.update(a,b,FIXED_DT);
      expect(b.crashCause).toBe("banner");
      // The panel is no wall: it comes off, and takes 70 N·s at most.
      const speed=Math.hypot(b.vx,b.vz);
      expect(b.z).toBe(11);
      expect(speed).toBeLessThan(24);
      expect(speed).toBeGreaterThan(24-PANEL_RELEASE_NS/TOTAL_MASS-1e-6);
      let last=speed;
      for(let i=0;i<120;i++){
        const x=b.x,z=b.z;
        stepPhysics(b,controls,EQUIPMENT.SG,course,FIXED_DT);sim.update({...b,x,z},b,FIXED_DT);
        // Nothing carries him: he goes on as fast as he goes.
        expect(Math.hypot(b.x-x,b.z-z)).toBeLessThan(last*FIXED_DT*1.05);
        last=Math.max(Math.hypot(b.vx,b.vz),1);
      }
      expect(b.z).toBeGreaterThan(20);
      expect(last).toBeLessThan(speed);
      expect(b.crashCause).toBe("banner");
      expect(b.normalForceLeft+b.normalForceRight).toBe(0);
      expect(b.athlete!.fallShift).toBeDefined();
    }
  });
  it("normal protected SL contact is light, direct fast shin impact is violent",()=>{
    const sl={...course,gates:[{...gate,gateKind:"slalom" as const}]};
    const s=new PoleSimulation(sl),a=cross(3.45,24);
    s.update(a.a,a.b,FIXED_DT);
    expect(s.lastContactLevel).toBe("light");
    expect(s.lastBannerHit).toBe(false);expect(a.b.crashCause).toBeUndefined();
    const sim=new PoleSimulation(course),b=cross(3.8,30);
    sim.update(b.a,b.b,FIXED_DT);
    expect(b.b.crashCause).toBe("pole");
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
    // His body, 45 cm from its middle to its side, is in the net within two steps.
    for(let i=0;i<3&&!s.crashCause;i++)stepPhysics(s,controls,EQUIPMENT.SG,course,FIXED_DT);
    expect(s.crashCause).toBe("boundary");
  });
  it("slides, ignores controls, cannot finish valid or stand up, records replay",()=>{
    const a={...initialState(),z:20,vz:22,vx:4};
    const s={...a},race=new Race(course,"SG");race.phase="racing";
    beginMajorCrash(s,"banner",1,.8);
    // The body slides until suit friction (μ≈0.38) and air drag stop it:
    // about 16 s on this slope instead of the former 9 s time-based stop.
    for(let i=0;i<120*30&&race.phase==="racing";i++){
      const before={...s};
      stepPhysics(s,{steer:1,tuck:true,brake:false,jump:true},EQUIPMENT.SG,course,FIXED_DT);
      race.update(before,s,FIXED_DT,false);
      expect(s.normalForceLeft+s.normalForceRight).toBe(0);expect(s.balance).toBe(0);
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
  });
});

describe("V4 secondary contacts and body slide",()=>{
  it("dissipates energy on flat snow, slides farther on ice, never reverses due to friction",()=>{
    const run=(ice:number,depth:number)=>{
      let v={vx:8,vz:20},dist=0;
      for(let i=0;i<240;i++){
        const old=Math.hypot(v.vx,v.vz);
        v=slideVelocity(v.vx,v.vz,0,0,ice,depth,i*FIXED_DT,FIXED_DT);
        expect(Math.hypot(v.vx,v.vz)).toBeLessThanOrEqual(old+1e-9);
        expect(v.vx).toBeGreaterThanOrEqual(0);expect(v.vz).toBeGreaterThanOrEqual(0);
        dist+=Math.hypot(v.vx,v.vz)*FIXED_DT;
      }return dist;
    };
    expect(run(1,0)).toBeGreaterThan(run(0,0));
    expect(run(0,.8)).toBeLessThan(run(0,0));
    const rebound=netVelocity(18,9,1,0);
    expect(rebound.vx).toBeCloseTo(-1.8,10);expect(rebound.vz).toBeCloseTo(6.48,10);expect(rebound.normal).toBe(18);
  });
  it("cannot cross the lane behind the curved safety net after an edge fall",()=>{
    const s={...initialState(),z:20,vx:25,vz:15};
    s.x=courseCenterX(s.z,course)+course.width/2-.8;
    beginMajorCrash(s,"edge",1,.8);
    // Physical slide: run until the body stops (bounded at 30 s).
    for(let i=0;i<120*30&&!crashSettled(s);i++){
      stepPhysics(s,controls,EQUIPMENT.SG,course,FIXED_DT,1,.6,0);
      expect(safetyNet(s.x,s.z,course).edge).toBeLessThanOrEqual(NET_LANE+1e-6);
    }
    expect(s.crashSecondaryImpacts).toBeGreaterThan(0);
    expect(s.crashCause).toBe("edge");expect(crashSettled(s)).toBe(true);
  });
  it("a fallen skier slides under a panel and strikes its pole without restarting the DNF",()=>{
    const sim=new PoleSimulation(course);
    const {a,b}=cross(4.4,18);
    beginMajorCrash(a,"edge",1,.8);a.gateCrashElapsed=.7;
    Object.assign(b,a,{z:11});
    sim.update(a,b,FIXED_DT);
    // The cloth begins 1.13 m over the snow; the outer pole is 0.43 m from him.
    expect(sim.lastImpacts).toBe(1);expect(sim.lastBannerCrash).toBe(false);
    expect(b.crashCause).toBe("edge");expect(b.gateCrashElapsed).toBe(.7);
    expect(b.crashSecondaryImpacts).toBe(1);
    expect(b.z).toBe(11);expect(Math.hypot(b.vx,b.vz)).toBeLessThan(18);
  });
  it("does not anticipate the crash animation before the recorded contact",()=>{
    const a:Frame={t:1,x:0,z:1,heading:0,edge:0,height:0,tuck:0,fallen:0,gateCrashElapsed:-1};
    const b:Frame={...a,t:1.04,fallen:3.15,crashCause:"edge",gateCrashElapsed:.001,crashSecondaryImpacts:0};
    const pre=replayAt([a,b],1.02)!;
    expect(pre.crashCause).toBeUndefined();expect(pre.gateCrashElapsed).toBe(-1);expect(pre.fallen).toBe(0);
    const hit=replayAt([a,b],1.04)!;
    expect(hit.crashCause).toBe("edge");expect(hit.fallen).toBe(3.15);
  });
});
