import { describe, expect, it } from "vitest";
import { combinePilotControls, gatePredictionRisk, PilotAssist, type AssistAdvice } from "../src/game/pilot-assist";
import { normalizeAssistLevel } from "../src/game/assist-level";
import { initialState } from "../src/game/physics";
import { COURSES } from "../src/game/course";
import type { Controls, Gate, Course } from "../src/game/types";
const input:Controls={steer:0,tuck:false,brake:false,jump:false};
const advice:AssistAdvice={steer:.8,brake:false,tuck:false,risk:.4,airborne:false,overspeed:false};
describe("Shared-control ski assistance",()=>{
  it("preserves simulation controls by identity and defaults old saves to simulation",()=>{
    expect(normalizeAssistLevel(undefined)).toBe("simulation");
    expect(normalizeAssistLevel("unknown")).toBe("simulation");
    expect(combinePilotControls(input,advice,"simulation")).toBe(input);
    expect(new PilotAssist().apply(input,initialState(),COURSES.SG,0,1/120,"simulation")).toBe(input);
  });
  it("provides progressive guidance when the player releases steering",()=>{
    expect(combinePilotControls(input,advice,"beginner").steer).toBeCloseTo(.72);
    expect(combinePilotControls(input,advice,"intermediate").steer).toBeCloseTo(.48);
    expect(combinePilotControls(input,advice,"expert").steer).toBeCloseTo(.08);
  });
  it("expert leaves the player alone without risk",()=>{
    expect(combinePilotControls(input,{...advice,risk:0},"expert")).toEqual(input);
  });
  it("retains intentional opposite full steering even at maximum assistance",()=>{
    expect(combinePilotControls({...input,steer:-1},advice,"beginner").steer).toBeLessThan(0);
    expect(combinePilotControls({...input,steer:-.2},advice,"beginner").steer).toBeLessThan(0);
  });
  it("never removes manual brake or jump or auto-jumps",()=>{
    const result=combinePilotControls({...input,brake:true,jump:true}, {...advice,tuck:true},"beginner");
    expect(result.brake).toBe(true);expect(result.jump).toBe(true);expect(result.tuck).toBe(false);
    expect(combinePilotControls(input,advice,"beginner").jump).toBe(false);
  });
  it("does not apply steering in flight or during a crash",()=>{
    expect(combinePilotControls(input,{...advice,airborne:true},"beginner")).toBe(input);
    const pilot=new PilotAssist();
    expect(pilot.apply(input,{...initialState(),height:1},COURSES.SG,0,1/120,"beginner")).toBe(input);
    expect(pilot.apply(input,{...initialState(),crashCause:"pole"},COURSES.SG,0,1/120,"beginner")).toBe(input);
  });
  it("anticipates a gate miss but does not penalize the open side of single pole SL",()=>{
    const g:Gate={id:1,x:0,z:10,width:5,heading:0,turnSide:1,singlePole:true};
    const s={x:4,z:0,vx:0,vz:10};
    expect(gatePredictionRisk(g,s)).toBeGreaterThan(.8);
    expect(gatePredictionRisk(g,{...s,x:-4})).toBe(0);
    expect(gatePredictionRisk({...g,singlePole:false},{...s,x:-4})).toBeGreaterThan(.8);
  });
  it("calculates a live steering request without writing to the skier state",()=>{
    const course:Course={...COURSES.SL,site:undefined,length:100,width:50,
      gates:[{id:1,x:5,z:30,width:5},{id:2,x:0,z:60,width:5}]};
    const state={...initialState(),x:-3,z:10,vz:7};
    const original=structuredClone(state);
    const pilot=new PilotAssist();
    let result=input;
    for(let i=0;i<24;i++)result=pilot.apply(input,state,course,0,1/120,"intermediate");
    expect(result.steer).toBeGreaterThan(0);
    expect(result.steer).toBeLessThanOrEqual(1);
    expect(state).toEqual(original);
  });
  it("avoids accidental snowplough from diluted pivot advice",()=>{
    expect(combinePilotControls(input,{...advice,steer:.97,brake:true},"intermediate").brake).toBe(false);
    expect(combinePilotControls(input,{...advice,steer:.97,brake:true},"beginner").brake).toBe(true);
  });
});
