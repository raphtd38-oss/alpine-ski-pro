import {describe,it,expect} from "vitest";
import {solveDualSkiContact,type DualSkiInput} from "../src/game/dual-ski-contact";
const base:DualSkiInput={
  speed:28,edgeLeft:.9,edgeRight:.8,leftLoad:.8,normalPressure:1.2,
  stiffness:1,radius:45,flex:.5,gripBudget:14,sideVelocity:0,
  alignmentGain:2.4,grounded:true,
};
describe("independent ski snow forces",()=>{
  it("allocates separate grip and force to the loaded outer ski",()=>{
    const s=solveDualSkiContact(base);
    expect(s.left.limit).toBeCloseTo(11.2);
    expect(s.right.limit).toBeCloseTo(2.8);
    expect(s.left.lateral).toBeGreaterThan(s.right.lateral);
    expect(s.lateral).toBeGreaterThan(0);
    expect(s.lateral).toBeLessThanOrEqual(s.limit);
  });
  it("mirrors opposite turns without introducing a left/right bias",()=>{
    const a=solveDualSkiContact(base);
    const b=solveDualSkiContact({...base,edgeLeft:-base.edgeRight,
      edgeRight:-base.edgeLeft,leftLoad:1-base.leftLoad});
    expect(a.lateral).toBeCloseTo(-b.lateral,10);
    expect(a.left.lateral).toBeCloseTo(-b.right.lateral,10);
  });
  it("uses each actual ski edge rather than a single average",()=>{
    const left=solveDualSkiContact({...base,edgeLeft:.9,edgeRight:0,leftLoad:1});
    const right=solveDualSkiContact({...base,edgeLeft:.9,edgeRight:0,leftLoad:0});
    expect(left.lateral).toBeGreaterThan(0);
    expect(right.lateral).toBe(0);
  });
  it("has no snow force in air and smoothly unloads approaching a crest",()=>{
    const air=solveDualSkiContact({...base,grounded:false,sideVelocity:6});
    const crest=solveDualSkiContact({...base,normalPressure:.1});
    expect(air.lateral).toBe(0);
    expect(air.limit).toBe(0);
    expect(Math.abs(crest.lateral)).toBeLessThan(Math.abs(solveDualSkiContact(base).lateral));
  });
  it("limits lateral forces to each ski's available grip under slip",()=>{
    for(const sideVelocity of [-12,0,12]){
      const s=solveDualSkiContact({...base,sideVelocity});
      expect(Math.abs(s.left.lateral)).toBeLessThanOrEqual(s.left.limit);
      expect(Math.abs(s.right.lateral)).toBeLessThanOrEqual(s.right.limit);
      expect(Math.abs(s.lateral)).toBeLessThanOrEqual(s.limit+1e-10);
    }
  });
});
