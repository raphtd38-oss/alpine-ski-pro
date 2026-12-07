import {describe,it,expect} from "vitest";
import {raceArmTarget,elbowReachBounds} from "../src/render/race-arm-kinematics";
const base={outward:1 as const,tuck:0,engagement:.8,supportBias:.6,release:0,flight:0,landing:0};
describe("shoulder-relative racing arms",()=>{
 it("mirrors the outside arm without mirroring forward reach",()=>{
  const a=raceArmTarget(base),b=raceArmTarget({...base,outward:-1});
  expect(a.lateral).toBeCloseTo(-b.lateral);
  expect(a.bendX).toBeCloseTo(-b.bendX);
  expect(a.forward).toBeCloseTo(b.forward);
  expect(a.forward).toBeGreaterThan(.30);
 });
 it("narrows the tuck and bends elbows down rather than laterally",()=>{
  const a=raceArmTarget(base),b=raceArmTarget({...base,tuck:1});
  expect(b.lateral).toBeLessThan(a.lateral);
  expect(b.forward).toBeGreaterThan(a.forward);
  expect(Math.abs(b.bendY)).toBeGreaterThan(Math.abs(b.bendX));
 });
 it("independently changes support and opens both arms in flight",()=>{
  const a=raceArmTarget(base),b=raceArmTarget({...base,supportBias:-.6});
  expect(a.forward).toBeGreaterThan(b.forward);
  expect(a.vertical).toBeLessThan(b.vertical);
  expect(raceArmTarget({...base,flight:1}).lateral).toBeGreaterThan(a.lateral);
 });
 it("limits the actual two-bone elbow to 30–135 degrees",()=>{
  const a=.31,b=.27, bounds=elbowReachBounds(a,b);
  const angle=(d:number)=>Math.acos((d*d-a*a-b*b)/(2*a*b))*180/Math.PI;
  expect(angle(bounds.min)).toBeCloseTo(135);
  expect(angle(bounds.max)).toBeCloseTo(30);
  expect(bounds.max).toBeLessThan(a+b);
 });
});
