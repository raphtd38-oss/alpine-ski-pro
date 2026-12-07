import { describe, expect, it } from "vitest";
import { ENVIRONMENT_PROFILES, winterSurface, forestEcology, limestoneTint, rockExposure, forestBatchDistance, forestHighDetail } from "../src/render/environment-profile";
describe("V4 environment-only profiles",()=>{
  it("differentiates all four budgets monotonically",()=>{
    const p=Object.values(ENVIRONMENT_PROFILES);
    for(const key of ["skyWidth","shadowDistance","treeDetail","forestReach","anisotropy"] as const)
      expect(p.map(v=>v[key])).toEqual([...new Set(p.map(v=>v[key]))].sort((a,b)=>a-b));
  });
  it("never exposes cliff faces in the race corridor",()=>{
    expect(winterSurface(-10,.2,3)).toBe("groomed");
    expect(winterSurface(-10,.9,3)).toBe("ice");
    expect(winterSurface(8,.9,0)).toBe("powder");
    expect(winterSurface(25,.9,2)).toBe("rock");
  });
  it("thins forest near treeline and changes species",()=>{
    expect(forestEcology(2400,.2,.6).density).toBe(0);
    expect(forestEcology(1600,.2,.6).density).toBeGreaterThan(forestEcology(2200,.2,.6).density);
    expect(forestEcology(2200,.2,.6).larch).toBeGreaterThan(forestEcology(1600,.2,.6).larch);
  });
  it("has deterministic bounded limestone colors",()=>{
    const v=limestoneTint(20,100,300,.5,.5);
    expect(v).toEqual(limestoneTint(20,100,300,.5,.5));
    expect(v.every(c=>c>=0&&c<=1)).toBe(true);
    expect(v).not.toEqual(limestoneTint(20,120,300,.5,.5));
  });
});

it("keeps a soft rock transition entirely outside the piste",()=>{
  expect(rockExposure(-10,1.8,0,.4)).toBe(0);
  expect(rockExposure(80,.1,0,.4)).toBe(0);
  expect(rockExposure(80,1.8,0,.4)).toBe(1);
  expect(rockExposure(80,.58,0,.4)).toBeGreaterThan(0);
  expect(rockExposure(80,.58,0,.4)).toBeLessThan(1);
});

it("keeps forest LOD stable around range boundaries",()=>{
 expect(forestBatchDistance(5,5,[0,0,10,10])).toBe(0);
 expect(forestBatchDistance(13,14,[0,0,10,10])).toBe(5);
 expect(forestHighDetail(false,0,"low")).toBe(false);
 expect(forestHighDetail(false,140,"high")).toBe(true);
 expect(forestHighDetail(true,160,"high")).toBe(true);
 expect(forestHighDetail(false,160,"high")).toBe(false);
 expect(forestHighDetail(true,190,"high")).toBe(false);
});
