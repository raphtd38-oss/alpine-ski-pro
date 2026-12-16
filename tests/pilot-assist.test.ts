import { describe, expect, it } from "vitest";
import { combinePilotControls, gatePredictionRisk, overspeedRisk, BrakeDuty, PilotAssist, type AssistAdvice } from "../src/game/pilot-assist";
import { normalizeAssistLevel, assistStrength, assistLabel } from "../src/game/assist-level";
import { raceLineControls } from "../src/game/race-line-driver";
import { initialState } from "../src/game/physics";
import { COURSES } from "../src/game/course";
import type { Controls, Gate, Course } from "../src/game/types";
const input:Controls={steer:0,tuck:false,brake:false,jump:false};
const advice:AssistAdvice={steer:.8,brake:false,tuck:false,risk:.4,airborne:false,overspeed:false};
describe("Shared-control ski assistance",()=>{
  it("preserves simulation controls by identity and defaults old saves to simulation",()=>{
    expect(normalizeAssistLevel(undefined)).toBe(0);
    expect(normalizeAssistLevel("unknown")).toBe(0);
    expect(combinePilotControls(input,advice,0)).toBe(input);
    expect(new PilotAssist().apply(input,initialState(),COURSES.SG,0,1/120,0)).toBe(input);
  });
  it("provides progressive guidance when the player releases steering",()=>{
    expect(combinePilotControls(input,advice,90).steer).toBeCloseTo(.72);
    expect(combinePilotControls(input,advice,60).steer).toBeCloseTo(.48);
    expect(combinePilotControls(input,advice,25).steer).toBeCloseTo(.2);
  });
  it("maps every integer percentage to a linear steering authority, with no risk boost",()=>{
    for(let percent=0;percent<=100;percent++){
      expect(assistStrength(percent)).toBeCloseTo(percent/100);
      expect(combinePilotControls(input,{...advice,risk:1},percent).steer).toBeCloseTo(.8*percent/100);
    }
    expect(normalizeAssistLevel("simulation")).toBe(0);
    expect(normalizeAssistLevel("expert")).toBe(25);
    expect(normalizeAssistLevel("intermediate")).toBe(60);
    expect(normalizeAssistLevel("beginner")).toBe(90);
    expect(normalizeAssistLevel("33")).toBe(33);
    expect(normalizeAssistLevel(32)).toBe(32);
    expect(normalizeAssistLevel(-10)).toBe(0);
    expect(normalizeAssistLevel(120)).toBe(100);
    expect(normalizeAssistLevel(NaN)).toBe(0);
    expect(assistLabel(33)).toBe("33 %");
  });
  it("retains intentional opposite full steering even at maximum assistance",()=>{
    expect(combinePilotControls({...input,steer:-1},advice,90).steer).toBeLessThan(0);
    expect(combinePilotControls({...input,steer:-.2},advice,90).steer).toBeLessThan(0);
  });
  it("never removes manual brake or jump or auto-jumps",()=>{
    const result=combinePilotControls({...input,brake:true,jump:true}, {...advice,tuck:true},90);
    expect(result.brake).toBe(true);expect(result.jump).toBe(true);expect(result.tuck).toBe(false);
    expect(combinePilotControls(input,advice,90).jump).toBe(false);
  });
  it("does not apply steering in flight or during a crash",()=>{
    expect(combinePilotControls(input,{...advice,airborne:true},90)).toBe(input);
    const pilot=new PilotAssist();
    expect(pilot.apply(input,{...initialState(),height:1},COURSES.SG,0,1/120,90)).toBe(input);
    expect(pilot.apply(input,{...initialState(),crashCause:"pole"},COURSES.SG,0,1/120,90)).toBe(input);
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
    for(let i=0;i<24;i++)result=pilot.apply(input,state,course,0,1/120,60);
    expect(result.steer).toBeGreaterThan(0);
    expect(result.steer).toBeLessThanOrEqual(1);
    expect(state).toEqual(original);
  });
  it("preserves full and partial intentional steering at every assistance level",()=>{
    for(const level of [1,5,25,32,33,50,60,90,99] as const){
      for(const steer of [-1,-.2,.9,1]){
        const manual={...input,steer};
        expect(combinePilotControls(manual,{...advice,brake:true,risk:1,overspeed:true},level)).toBe(manual);
      }
    }
  });
  it("never changes the player's braking maneuver or activates tuck against it",()=>{
    for(const steer of [-1,-.7,0,.7,1]){
      const manual={...input,steer,brake:true,tuck:true};
      expect(combinePilotControls(manual,{...advice,steer:-.97}, 90)).toEqual({...manual,tuck:false});
    }
  });
  it("treats overspeed as a risk even when the gate is correctly lined up",()=>{
    expect(overspeedRisk(21,20)).toBe(0);
    expect(overspeedRisk(22,20)).toBeGreaterThan(.8);
    expect(overspeedRisk(30,20)).toBe(1);
    expect(overspeedRisk(30,Infinity)).toBe(0);
    const risk=overspeedRisk(23,20);
    expect(combinePilotControls(input,{...advice,risk,brake:true,overspeed:true,steer:.1,pivot:false},25,true).brake).toBe(true);
  });
  it("keeps raw pivot intent during ramp-up, including in overspeed",()=>{
    expect(combinePilotControls(input,{...advice,steer:.5,brake:true,pivot:true,overspeed:true},90,true).brake).toBe(false);
    const result=combinePilotControls(input,{...advice,steer:.95,brake:true,pivot:true,risk:.9},60,true);
    expect(result.steer).toBeCloseTo(.57);
    expect(result.brake).toBe(false);
  });
  it("does not apply the planner on an empty course or invalid physics tick",()=>{
    const pilot=new PilotAssist();
    const state=initialState();
    expect(pilot.apply(input,state,{...COURSES.SG,gates:[]},0,1/120,90)).toBe(input);
    expect(pilot.apply(input,state,COURSES.SG,0,NaN,90)).toBe(input);
    expect(pilot.apply(input,{...state,vx:NaN},COURSES.SG,0,1/120,90)).toBe(input);
  });
  it("avoids accidental snowplough from diluted pivot advice",()=>{
    expect(combinePilotControls(input,{...advice,steer:.97,brake:true},60,true).brake).toBe(false);
    expect(combinePilotControls(input,{...advice,steer:.97,brake:true},90,true).brake).toBe(true);
  });
});

describe("Continuous assistance authority",()=>{
  it("makes automatic brake duty proportional and clears pending credit",()=>{
    for(const level of [0,1,5,32,33,50,99,100]){
      const duty=new BrakeDuty();
      let count=0;
      for(let i=0;i<100;i++)if(duty.step(true,level))count++;
      expect(count).toBe(level);
    }
    const duty=new BrakeDuty();
    expect(duty.step(true,50)).toBe(false);
    expect(duty.step(false,50)).toBe(false);
    expect(duty.step(true,50)).toBe(false);
  });
  it("keeps schuss, jump and push manual below 100%",()=>{
    const desired={...advice,tuck:true,push:true};
    for(const level of [5,33,50,99]){
      expect(combinePilotControls(input,desired,level).tuck).toBe(false);
      expect(combinePilotControls(input,desired,level).push).toBeUndefined();
      expect(combinePilotControls({...input,tuck:true,jump:true},desired,level).jump).toBe(true);
    }
  });
  it("uses the actual automatic race-line driver only at 100%, independent of manual commands",()=>{
    const course:Course={...COURSES.SL,site:undefined,length:100,width:50,
      gates:[{id:1,x:5,z:30,width:5},{id:2,x:0,z:60,width:5}]};
    const state={...initialState(),x:-3,z:10,vz:7};
    const manual={...input,steer:-1,brake:true,jump:true};
    const pilot=new PilotAssist();
    expect(pilot.apply(manual,state,course,0,1/120,100)).toEqual(raceLineControls(state,course,0));
    expect(pilot.apply(manual,state,course,0,1/120,99).steer).toBe(-1);
    expect(pilot.apply(manual,state,course,0,1/120,0)).toBe(manual);
  });
});
