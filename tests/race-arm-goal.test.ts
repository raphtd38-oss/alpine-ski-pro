import {describe,it,expect} from "vitest";
import {raceArmGoal} from "../src/render/race-arm-goal";
const base={outward:1,load:.95,tuck:.2,support:.85,flight:0,landing:0,release:0,finish:0,armLength:.59};
describe("anatomical race arm targets",()=>{
 it("keeps the wrist below and ahead of shoulder and elbow pole downward",()=>{
  for(const tuck of [0,.5,1])for(const load of [0,.5,1])
   for(const support of [.1,.5,.9])for(const flight of [0,1]){
    const p=raceArmGoal({...base,tuck,load,support,flight});
    expect(p.hand[1]).toBeLessThan(-.2);
    expect(p.hand[2]).toBeGreaterThan(.2);
    expect(Math.hypot(...p.hand)).toBeLessThan(base.armLength*.95);
    expect(Math.hypot(...p.hand)).toBeGreaterThan(base.armLength*.70);
    expect(Math.abs(p.elbowPole[0])).toBeLessThan(Math.abs(p.elbowPole[1]));
   }
 });
 it("mirrors either arm and opens the loaded arm",()=>{
  const a=raceArmGoal(base),b=raceArmGoal({...base,outward:-1});
  expect(a.hand[0]).toBeCloseTo(-b.hand[0],10);
  expect(a.hand[1]).toBeCloseTo(b.hand[1],10);
  expect(a.hand[2]).toBeCloseTo(b.hand[2],10);
  const light=raceArmGoal({...base,support:.15});
  expect(a.hand[0]).toBeGreaterThan(light.hand[0]);
 });
 it("narrows the arms in tuck and opens them for flight",()=>{
  const normal=raceArmGoal({...base,tuck:0});
  const tuck=raceArmGoal({...base,tuck:1});
  const air=raceArmGoal({...base,tuck:0,flight:1});
  expect(tuck.hand[0]).toBeLessThan(normal.hand[0]);
  expect(air.hand[0]).toBeGreaterThan(normal.hand[0]);
 });
});
