import { test,expect } from "@playwright/test";
import { waitForGameFrame } from "./render-frame";

test("real rendered feet follow flight, first contact and compression", async({page},info)=>{
  await page.goto("/?quality=low&renderer=webgl2");
  await expect(page.locator("#loading")).toHaveCount(0,{timeout:90000});
  await page.evaluate(()=>{
    const api=(window as any).__ski;api.start(true,true);api.freezeSimulation(true);
    api.prepareAthleteTrial(540,16,.7);api.step(8,{steer:0,tuck:false,jump:false,brake:false});
  });
  const read=()=>page.evaluate(()=>{const a=(window as any).__ski;return {s:a.getState(),p:a.getAthletePose()};});
  await waitForGameFrame(page);const air=await read();
  expect(air.s.height).toBeGreaterThan(.20);expect(air.s.normalForceLeft+air.s.normalForceRight).toBe(0);
  expect(Math.max(air.p.leftAnkleTargetErrorM,air.p.rightAnkleTargetErrorM)).toBeLessThan(.004);
  await page.screenshot({path:info.outputPath("flight.jpg"),type:"jpeg"});
  await page.evaluate(()=>{
    const a=(window as any).__ski;
    for(let i=0;i<240;i++){a.step(1,{steer:0,tuck:false,jump:false,brake:false});
      const s=a.getState();if(s.normalForceLeft+s.normalForceRight>0)break;}
  });
  await waitForGameFrame(page);const contact=await read();
  expect(contact.s.landingShock).toBeGreaterThan(0);expect(contact.s.height).toBe(0);
  await page.evaluate(()=>(window as any).__ski.step(16,{steer:0,tuck:false,jump:false,brake:false}));
  await waitForGameFrame(page);const compressed=await read();
  expect(compressed.p.segmentErrorM).toBeLessThan(.0005);
  expect(compressed.s.suspension).toBeGreaterThan(air.s.suspension);
  await page.screenshot({path:info.outputPath("compression.jpg"),type:"jpeg"});
});
