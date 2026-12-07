import { describe, expect, it } from "vitest";
import type { Course } from "../src/game/types";
import type { VenetoTerrain } from "../src/game/veneto-terrain";
import { buildCortinaTalus, cortinaShoulderTint } from "../src/render/cortina-course-dressing";

describe("Cortina measured-course dressing", () => {
  it("preserves the race-lane snow palette and adds warm scree beyond it", () => {
    expect(cortinaShoulderTint(-1, 2020, .85, .92, .4)).toEqual([1,1,1]);
    const [r,g,b] = cortinaShoulderTint(60, 2020, .85, .92, .4);
    expect(r).toBeGreaterThan(g);
    expect(g).toBeGreaterThan(b);
  });
  it("keeps every low-poly rock off the lane and roots its whole base in sloped ground", () => {
    const center = (z: number) => Math.sin(z * .008) * 28;
    const height = (x: number,z: number) => .41 * x - .24 * z + 2 * Math.cos(x*.3);
    const terrain = {center,height,contains:()=>true} as unknown as VenetoTerrain;
    const course = {length:1740,width:82} as Course;
    const {centers,p,indices} = buildCortinaTalus(course,"low",terrain);
    expect(centers.length).toBeGreaterThan(100);
    expect(centers.length).toBeLessThan(360);
    expect(indices).toHaveLength(centers.length * 63);
    for (let k=0;k<centers.length;k++) {
      const {x,z,extent} = centers[k];
      expect(Math.abs(x - center(z))).toBeGreaterThanOrEqual(41 + extent + 2);
      for (let j=0;j<7;j++) {
        const i = (k*15+j)*3;
        expect(Math.abs(p[i]-center(p[i+2]))).toBeGreaterThan(41);
        expect(p[i+1]).toBeCloseTo(height(p[i],p[i+2])-.28, 8);
      }
    }
  });
});
