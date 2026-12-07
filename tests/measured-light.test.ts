import { describe,expect,it } from "vitest";
import { measuredSun,mountainSunVisibility,terrainLightTint } from "../src/render/measured-light";
describe("measured alpine terrain light",()=>{
  const sun=measuredSun("daylight");
  const contains=(x:number,z:number)=>Math.abs(x)<2000&&Math.abs(z)<2000;
  it("uses a single normalized horizon direction for direct and baked light",()=>{
    expect(Math.hypot(sun.x,sun.z)).toBeCloseTo(1,12);
    expect(sun.rise).toBeGreaterThan(measuredSun("sunset").rise);
  });
  it("casts a mountain shadow behind actual high ground, but not on an open snowfield",()=>{
    expect(mountainSunVisibility({contains,height:()=>0},0,0,0,sun)).toBe(1);
    const height=(x:number,z:number)=>Math.hypot(x-sun.x*90,z-sun.z*90)<35?120:0;
    expect(mountainSunVisibility({contains,height},0,0,0,sun)).toBe(0);
    expect(mountainSunVisibility({contains,height},0,180,0,sun)).toBe(1);
  });
  it("retains cool readable shadows and finite bounded colours",()=>{
    expect(terrainLightTint(1)).toEqual([1,1,1]);
    const dark=terrainLightTint(0);
    expect(dark[2]).toBeGreaterThan(dark[0]);
    for(const t of [-1,0,.4,1,2])expect(terrainLightTint(t).every(v=>v>=.6&&v<=1)).toBe(true);
    expect(mountainSunVisibility({contains:()=>false,height:()=>{throw Error("outside raster")}},0,0,0,sun)).toBe(1);
  });
});