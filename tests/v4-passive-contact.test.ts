import {describe,it,expect} from "vitest";
import {passiveSnowReaction,horizontalPathRadius} from "../src/game/carving";
describe("V4 passive horizontal ski reaction",()=>{
 it("removes positive work without increasing reaction magnitude",()=>{
   for(let i=0;i<180;i++){
     const v=i*Math.PI/90,vx=25*Math.sin(v),vz=25*Math.cos(v);
     for(const sign of [-1,1]){
       const ax=sign*9*Math.cos(v+.4),az=sign*9*Math.sin(v+.4);
       const [x,z]=passiveSnowReaction(vx,vz,ax,az);
       expect(x*vx+z*vz).toBeLessThanOrEqual(1e-9);
       expect(Math.hypot(x,z)).toBeLessThanOrEqual(Math.hypot(ax,az)+1e-9);
     }
   }
 });
 it("preserves dissipative and perpendicular forces",()=>{
   expect(passiveSnowReaction(0,20,7,-4)).toEqual([7,-4]);
   expect(passiveSnowReaction(0,20,7,0)).toEqual([7,0]);
   expect(passiveSnowReaction(0,20,7,4)).toEqual([7,0]);
 });
 it("measures radius from actual motion rather than the ski's sidecut",()=>{
   expect(horizontalPathRadius(0,20,10,0)).toBeCloseTo(40);
   expect(horizontalPathRadius(0,20,-10,5)).toBeCloseTo(40);
   expect(horizontalPathRadius(0,20,0,-5)).toBe(1e6);
   expect(horizontalPathRadius(0,0,10,0)).toBe(1e6);
 });
});
