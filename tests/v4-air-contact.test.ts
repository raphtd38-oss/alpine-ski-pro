import {describe,it,expect} from "vitest";
import {initialState,stepPhysics,FIXED_DT} from "../src/game/physics";
import {COURSES,EQUIPMENT} from "../src/game/course";
describe("V4 snow/air contact separation",()=>{
 it("preserves airborne heading and balance while snow slip decays, even with opposite steering",()=>{
  const a={...initialState(),z:100,vz:25,vx:4,height:3,heading:1.4,skid:.7,slip:4,balance:.5};
  const b={...a};
  for(let i=0;i<30;i++){
   stepPhysics(a,{steer:1,tuck:true,brake:false,jump:false},EQUIPMENT.SG,COURSES.SG,FIXED_DT);
   stepPhysics(b,{steer:-1,tuck:true,brake:false,jump:false},EQUIPMENT.SG,COURSES.SG,FIXED_DT);
   for(const s of [a,b]){
    expect(s.height).toBeGreaterThan(0);
    expect(s.normalForceLeft+s.normalForceRight).toBe(0);
    expect(s.lateralAcceleration).toBe(0);
    expect(s.heading).toBeCloseTo(1.4,8);
    expect(s.yawRate).toBeCloseTo(0,8);
    expect(s.balance).toBeCloseTo(.5,8);
   }
  }
  expect(a.skid).toBeLessThan(.2);expect(a.slip).toBeLessThan(.6);
  expect(a.skid).toBeCloseTo(b.skid,8);expect(a.slip).toBeCloseTo(b.slip,8);
  expect(a.vx).toBeCloseTo(b.vx,8);expect(a.vz).toBeCloseTo(b.vz,8);
 });
});
