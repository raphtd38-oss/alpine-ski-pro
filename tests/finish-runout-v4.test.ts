import { describe,it,expect } from "vitest";
import { COURSES,EQUIPMENT } from "../src/game/course";
import { initialState,FIXED_DT } from "../src/game/physics";
import { stepFinishRunout,finishStanding,finishReactionAmount,canHoldFinishSlope,finishLowSpeedBrake } from "../src/game/finish-runout";
import type { Result } from "../src/game/types";
describe("V4 finish runout",()=>{
  for(const speed of [12,24,36,45]) it("stops through physics from "+speed+" m/s",()=>{
    const c=COURSES.SG,s={...initialState(),z:c.length+.5,vz:speed};
    let stopped=false,elapsed=0;
    while(elapsed<12&&!stopped){
      elapsed+=FIXED_DT;
      stopped=stepFinishRunout(s,c,EQUIPMENT.SG,FIXED_DT,elapsed);
    }
    expect(stopped,JSON.stringify({speed,elapsed,x:s.x,z:s.z,vx:s.vx,vz:s.vz,fallen:s.fallen,height:s.height})).toBe(true);
    expect(s.z-c.length).toBeGreaterThan(5);
    expect(s.z-c.length).toBeLessThan(118);
    expect(Math.hypot(s.vx,s.vz)).toBe(0);
    expect(Math.abs(s.x)).toBeLessThan(12);
  });
  it("removes the downhill terminal crawl without reversing or snapping race-speed momentum",()=>{
    let v={vx:.35,vz:2.35};
    for(let i=0;i<240;i++){
      // Representative mild downhill gravity that defeats viscous drag alone.
      v=finishLowSpeedBrake(v.vx,v.vz+.95*FIXED_DT,0,-.10,FIXED_DT,1,0);
    }
    expect(Math.hypot(v.vx,v.vz)).toBeLessThan(.05);
    expect(v.vz).toBeGreaterThanOrEqual(0);
    expect(finishLowSpeedBrake(0,20,0,-.1,FIXED_DT,1,0)).toEqual({vx:0,vz:20});
    const dry=finishLowSpeedBrake(0,3,0,-.1,FIXED_DT,1,0);
    const ice=finishLowSpeedBrake(0,3,0,-.1,FIXED_DT,.65,1);
    expect(dry.vz).toBeLessThan(ice.vz);
  });
  it("holds moderate crossfall with engaged edges but not steep icy slopes",()=>{
    expect(canHoldFinishSlope(.28,.08,1,0)).toBe(true);
    expect(canHoldFinishSlope(.55,.1,1,0)).toBe(false);
    expect(canHoldFinishSlope(.28,.08,.65,1)).toBe(false);
  });
  const result=(time:number,valid=true):Result=>({time,valid,missed:0,splits:[],course:"SG",equipment:"SG",date:"2026-12-07"});
  it("uses only genuine local ranked times and distinguishes DSQ and training",()=>{
    const rows=[result(100),result(104),result(110),result(80,false)];
    expect(finishStanding(result(99),rows,false)).toEqual({rank:1,mood:"leader"});
    expect(finishStanding(result(106),rows,false)).toEqual({rank:3,mood:"satisfied"});
    expect(finishStanding(result(111),rows,false)).toEqual({rank:4,mood:"disappointed"});
    expect(finishStanding(result(90,false),rows,false)).toEqual({rank:0,mood:"disappointed"});
    expect(finishStanding(result(90),rows,true)).toEqual({rank:0,mood:"training"});
    expect(finishReactionAmount(0)).toBe(0);
    expect(finishReactionAmount(1)).toBe(1);
  });
});
