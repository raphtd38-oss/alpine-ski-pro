import { describe,it,expect } from "vitest";
import { speedCourseDye,blueDyeAlpha } from "../src/render/fis-blue-dye";
import type { Course } from "../src/game/types";
const course:Course={id:"SG",name:"fixture",subtitle:"",length:400,grade:.3,width:60,
 gates:Array.from({length:7},(_,i)=>({id:i,z:40+i*52,x:0,width:20,heading:0}))};
describe("speed course paint only",()=>{
 it("leaves the central ski line clear and follows two separate longitudinal guides",()=>{
  const strokes=speedCourseDye(course,(_,z)=>-.3*z,()=>0);
  expect(strokes.some(s=>s.kind==="left")).toBe(true);
  expect(strokes.some(s=>s.kind==="right")).toBe(true);
  expect(strokes.some(s=>s.kind==="terrain")).toBe(false);
  for(const s of strokes)for(const p of s.points){
   expect(p.x*(s.kind==="left"?-1:1)).toBeGreaterThan(5);
   expect(p.width).toBeGreaterThan(.1);
   expect(p.width).toBeLessThan(.5);
   expect(p.z).toBeGreaterThanOrEqual(2);
  }
 });
 it("marks real pitch change but does not invent a jump on constant slope",()=>{
  const strokes=speedCourseDye(course,(_,z)=>z<200?-.6*z:-120-.08*(z-200),()=>0);
  const terrain=strokes.filter(s=>s.kind==="terrain");
  expect(terrain.length).toBe(2);
  expect(terrain.every(s=>s.points.some(p=>Math.abs(p.z-200)<20))).toBe(true);
 });
 it("uses a softly feathered pigment mask",()=>{
  expect(blueDyeAlpha(.5,.4,.7)).toBeGreaterThan(blueDyeAlpha(.96,.4,.7));
  expect(blueDyeAlpha(.5,.4,.7)).toBeLessThanOrEqual(1);
 });
 it("is deterministic and never mutates gate data",()=>{
  const before=JSON.stringify(course);
  expect(speedCourseDye(course,()=>0,()=>0)).toEqual(speedCourseDye(course,()=>0,()=>0));
  expect(JSON.stringify(course)).toBe(before);
 });
});
