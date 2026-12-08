import {describe,it,expect} from "vitest";
import {raceArmTarget,elbowReachBounds,constrainRaceWrist,raceElbowMinimum} from "../src/render/race-arm-kinematics";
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

describe("wrist height / elbow reach intersection",()=>{
 it("lowers a high shoulder and raises a low shoulder without violating reach",()=>{
  for(const [y,low,high] of [[.28,-.34,-.08],[-.25,.04,.30]]){
   const b=elbowReachBounds(.31,.27),p=constrainRaceWrist(.10,y,.40,b.min,b.max,low,high);
   expect(p.y).toBeGreaterThanOrEqual(low);expect(p.y).toBeLessThanOrEqual(high);
   expect(Math.hypot(p.x,p.y,p.z)).toBeGreaterThanOrEqual(b.min-1e-9);
   expect(Math.hypot(p.x,p.y,p.z)).toBeLessThanOrEqual(b.max+1e-9);
   expect(p.z).toBeGreaterThan(0);
  }
 });
 it("prioritises finite anatomical reach when a height band is impossible",()=>{
  const p=constrainRaceWrist(0,2,0,.2,.55,.8,1.1);
  expect(Math.hypot(p.x,p.y,p.z)).toBeCloseTo(.55);
 });
});

it("keeps racing elbows folded while allowing more reach in flight",()=>{
 expect(raceElbowMinimum(0,0,0)).toBe(48);
 expect(raceElbowMinimum(1,0,0)).toBe(70);
 expect(raceElbowMinimum(1,1,0)).toBe(38);
 expect(raceElbowMinimum(0,0,1)).toBe(55);
 for(const t of [0,.5,1]) for(const f of [0,.5,1]){
  const b=elbowReachBounds(.31,.27,raceElbowMinimum(t,f,0));
  const p=constrainRaceWrist(.1,-.3,.5,b.min,b.max,-.4,.15);
  expect(Math.hypot(p.x,p.y,p.z)).toBeLessThanOrEqual(b.max+1e-9);
 }
});
