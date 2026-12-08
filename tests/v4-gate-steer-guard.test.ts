import { describe,it,expect } from "vitest";
import { guardGateSteer } from "../src/game/gate-steer-guard";
import { gateWorld } from "../src/game/gate-frame";
const gate={id:8,x:58.23641620887426,z:464.7839725233574,heading:.27222190260399864,width:7.174645666163367};
const state=(x:number,z:number,vx:number,vz:number,height=0)=>{
  const p=gateWorld(gate,x,z),q=gateWorld(gate,x+vx,z+vz);
  return {...p,vx:q.x-p.x,vz:q.z-p.z,height,heading:gate.heading};
};
describe("inspector gate plane steering guard",()=>{
  it("prevents wrong-way steering when predicted outside the left narrow pole",()=>{
    expect(guardGateSteer(-.97,gate,state(-4,-10,0,15))).toBeGreaterThan(0);
    expect(guardGateSteer(.8,gate,state(-4,-10,0,15))).toBe(.8);
  });
  it("prevents early next-turn steering outside the right wide pole",()=>{
    const wide={...gate,width:19.90};
    expect(guardGateSteer(.97,wide,state(13,-14,-.2,14))).toBeLessThan(0);
  });
  it("preserves centered, distant, crossed, airborne and already corrective commands",()=>{
    expect(guardGateSteer(.8,gate,state(0,-10,0,15))).toBe(.8);
    expect(guardGateSteer(-.8,gate,state(-4,-40,0,15))).toBe(-.8);
    expect(guardGateSteer(-.8,gate,state(-4,1,0,15))).toBe(-.8);
    expect(guardGateSteer(-.8,gate,state(-4,-10,0,15,.2))).toBe(-.8);
  });
});
