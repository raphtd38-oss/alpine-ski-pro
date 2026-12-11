import { test,expect } from "@playwright/test";
import { waitForGameFrame } from "./render-frame";

test("the equipped athlete keeps bone lengths, grips and boot anchors under asymmetric loading", async({page})=>{
  const errors:string[]=[];page.on("pageerror",e=>errors.push(e.message));
  await page.goto("/?quality=low&renderer=webgl2");
  await expect(page.locator("#loading")).toHaveCount(0,{timeout:90000});
  expect(await page.locator("#athlete-inspection").count()).toBe(0);
  await page.evaluate(()=>{const api=(window as any).__ski;api.start(true,true);api.freezeSimulation(true);});
  for(const [steer,tuck] of [[-.8,false],[0,true],[.8,false]] as const) {
    await page.evaluate(([steer,tuck])=>{
      const api=(window as any).__ski;
      api.prepareAthleteTrial(540,18);api.step(78,{steer,tuck,brake:false,jump:false});
    },[steer,tuck]);
    await waitForGameFrame(page);
    const {d,s,n}=await page.evaluate(()=>{
      const a=(window as any).__ski;
      return {d:a.getAthletePose(),s:a.getState(),n:a.athleteModelDetails().anatomicalControls};
    });
    expect(n).toBe(83);expect(d.segmentErrorM).toBeLessThan(.0005);
    expect(d.femurM).toBeCloseTo(.4473,3);expect(d.tibiaM).toBeCloseTo(.4552,3);
    expect(Math.max(d.leftAnkleTargetErrorM,d.rightAnkleTargetErrorM)).toBeLessThan(.003);
    expect(Math.max(...d.poleGripError)).toBeLessThan(.025);
    for(const angle of [d.leftKneeFlexionDeg,d.rightKneeFlexionDeg]) {
      expect(angle).toBeGreaterThan(3);expect(angle).toBeLessThan(137);
    }
    for(const cuff of d.cuffFlexDeg){expect(cuff).toBeGreaterThanOrEqual(-5);expect(cuff).toBeLessThanOrEqual(12.01);}
    if(steer)expect((s.normalForceLeft-s.normalForceRight)*steer).toBeGreaterThan(0);
    if(tuck)expect(d.tuck).toBeGreaterThan(.5);
  }
  expect(errors).toEqual([]);
});
