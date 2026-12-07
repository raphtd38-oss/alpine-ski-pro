import {describe,it,expect} from "vitest";
import {landingNormalImpact,landingAbsorptionStep,MAX_EXTRA_LANDING_ACCELERATION} from "../src/game/landing-absorption";
import {initialState,stepPhysics,FIXED_DT,SKIER_MASS_KG} from "../src/game/physics";
import {COURSES,EQUIPMENT,gradient} from "../src/game/course";
describe("V4 progressive landing load",()=>{
 it("uses closing surface-normal velocity and ignores separation",()=>{
  expect(landingNormalImpact(-8,-5,0,0)).toBeCloseTo(3);
  expect(landingNormalImpact(-8,-5,0,-.75)).toBeCloseTo(2.4);
  expect(landingNormalImpact(-3,-5,0,0)).toBe(0);
 });
 it("absorbs the finite impact budget without a one-step force spike",()=>{
  for(const dt of [1/60,1/120,1/240]){
   let remaining=7,integral=0;
   for(let i=0;i<Math.round(3/dt);i++){
    const a=landingAbsorptionStep(remaining,dt);
    expect(a.extraAcceleration).toBeGreaterThanOrEqual(0);
    expect(a.extraAcceleration).toBeLessThanOrEqual(MAX_EXTRA_LANDING_ACCELERATION+1e-8);
    expect(a.remaining).toBeLessThanOrEqual(remaining);
    remaining=a.remaining;integral+=a.extraAcceleration*dt;
   }
   expect(integral+remaining).toBeCloseTo(7,8);
   expect(remaining).toBeLessThan(1e-6);
  }
 });
 it("restores normal support on the actual touchdown tick, not a frame later",()=>{
  const c=COURSES.SG,e=EQUIPMENT.SG;
  const s={...initialState(),z:100,vz:25,height:2,verticalSpeed:gradient(0,100,c)[1]*25-1};
  const u={steer:0,tuck:true,brake:false,jump:false};
  for(let i=0;i<600&&s.height>0;i++){
   stepPhysics(s,u,e,c,FIXED_DT);
   if(s.height>0)expect(s.normalForceLeft+s.normalForceRight).toBe(0);
  }
  expect(s.height).toBe(0);
  expect(s.normalForceLeft+s.normalForceRight).toBeGreaterThan(SKIER_MASS_KG*9.81);
  expect(s.normalForceLeft+s.normalForceRight).toBeCloseTo(SKIER_MASS_KG*s.normalAcceleration,7);
  const initial=s.landingImpulseRemaining!;
  expect(initial).toBeGreaterThan(0);
  for(let i=0;i<72;i++)stepPhysics(s,u,e,c,FIXED_DT);
  expect(s.landingImpulseRemaining!).toBeLessThan(initial*.05);
  expect(s.suspension).toBeLessThanOrEqual(.2);
 });
});
