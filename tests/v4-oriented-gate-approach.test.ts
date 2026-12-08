import { describe,it,expect } from "vitest";
import { gateApproachAcceleration } from "../src/game/race-line-driver";
import { gateWorld } from "../src/game/gate-frame";
import type { Gate } from "../src/game/types";
describe("V4 oriented-gate inspector control",()=>{
  const gate:Gate={id:0,x:0,z:100,width:7,heading:.45};
  const state=(x:number,z:number,vx:number,vz:number)=>({
    ...gateWorld(gate,x,z),height:0,
    vx:Math.cos(gate.heading!)*vx+Math.sin(gate.heading!)*vz,
    vz:-Math.sin(gate.heading!)*vx+Math.cos(gate.heading!)*vz
  });
  it("keeps correcting until the current gate has actually crossed",()=>{
    const s=state(4,-.9,0,15);
    expect(gateApproachAcceleration(3,gate,s)).toBeLessThan(0);
    expect(gateApproachAcceleration(-3,gate,state(-4,-.9,0,15))).toBeGreaterThan(0);
  });
  it("anticipates a narrow gate without changing gate width",()=>{
    const s=state(2.6,-21,2.4,15);
    expect(gateApproachAcceleration(1,gate,s)).toBeLessThan(0);
    expect(gate.width).toBe(7);
  });
  it("leaves a centered approach and distant, airborne or passed gates alone",()=>{
    expect(gateApproachAcceleration(0,gate,state(0,-12,0,15))).toBeCloseTo(0);
    expect(gateApproachAcceleration(1,gate,state(7,-50,0,15))).toBe(1);
    expect(gateApproachAcceleration(1,gate,{...state(7,-5,0,15),height:.2})).toBe(1);
    expect(gateApproachAcceleration(1,gate,state(7,1,0,15))).toBe(1);
  });
  it("does not abandon a wide gate simply because the next spline turns",()=>{
    const wide={...gate,width:19.9};
    expect(gateApproachAcceleration(8,wide,state(13,-.7,0,14))).toBeLessThan(0);
  });
});
