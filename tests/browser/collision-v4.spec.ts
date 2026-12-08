import { test,expect } from "@playwright/test";
import { waitForGameFrame } from "./render-frame";
test.use({video:"on"});
test("real WebGL banner impact, fall and persistent retirement",async({page},info)=>{
  await page.goto("/?quality=low&renderer=webgl2");
  await expect(page.locator("#loading")).toHaveCount(0,{timeout:60000});
  await page.locator("#play").click();
  await page.evaluate(()=>{const a=(window as any).__ski;a.start();a.freezeSimulation(true);a.prepareCollisionScenario(.60);});
  const read=()=>page.evaluate(()=>(window as any).__ski.getState());
  const step=(n:number)=>page.evaluate(n=>(window as any).__ski.step(n,{steer:0,tuck:false,brake:false,jump:false}),n);
  await waitForGameFrame(page);await page.screenshot({path:info.outputPath("01-approach.png")});
  for(let i=0;i<60;i++){await step(1);if((await read()).crashCause)break;}
  expect((await read()).crashCause).toBe("banner");
  await waitForGameFrame(page);
  await expect(page.locator("#countdown")).not.toHaveText("GO");
  for(const [name,n] of [["02-impact",12],["03-fall",60],["04-slide",100]] as const){
    // Each batch renders actual intermediate physics frames for the recorded video.
    for(let i=0;i<n;i+=4){await step(Math.min(4,n-i));await waitForGameFrame(page);}
    await waitForGameFrame(page);await page.screenshot({path:info.outputPath(name+".png")});
    expect((await read()).fallen).toBeGreaterThan(0);
  }
  await step(120*8);await waitForGameFrame(page);
  expect((await read()).phase).toBe("finished");
  expect((await read()).crashCause).toBe("banner");
  expect((await read()).competitionTime).toBeLessThan((await read()).time);
  await page.screenshot({path:info.outputPath("05-retired.png")});
});

// These fixtures seed contact/flight conditions; all motion is the real 120 Hz
// game solver, not inspectScenery() or a fabricated crash frame.
for(const cause of ["pole","edge","landing","boundary"] as const){
  test(`real WebGL ${cause} fall, slide and retirement`,async({page},info)=>{
    const errors:string[]=[];page.on("pageerror",e=>errors.push(e.message));
    await page.goto("/?quality=low&renderer=webgl2");
    await expect(page.locator("#loading")).toHaveCount(0,{timeout:60000});
    await page.locator("#play").click();
    await page.evaluate(c=>{const a=(window as any).__ski;a.start();a.freezeSimulation(true);a.prepareCrashScenario(c);},cause);
    const read=()=>page.evaluate(()=>(window as any).__ski.getState());
    const step=(n:number)=>page.evaluate(n=>(window as any).__ski.step(n,{steer:0,tuck:false,brake:false,jump:false}),n);
    await waitForGameFrame(page);await page.screenshot({path:info.outputPath("01-setup.png")});
    expect((await read()).crashCause).toBeUndefined();
    for(let i=0;i<80;i++){await step(1);if((await read()).crashCause)break;}
    expect((await read()).crashCause).toBe(cause);
    for(const [name,n] of [["02-impact",12],["03-fall",60],["04-slide",100]] as const){
      for(let i=0;i<n;i+=6){await step(Math.min(6,n-i));await waitForGameFrame(page);}
      await page.screenshot({path:info.outputPath(name+".png")});
    }
    await step(120*8);await waitForGameFrame(page);
    const final=await read();
    expect(final.phase).toBe("finished");expect(final.crashCause).toBe(cause);
    expect(final.fallen).toBeGreaterThan(0);expect(Math.hypot(final.vx,final.vz)).toBeLessThan(.6);
    expect(final.competitionTime).toBeLessThan(final.time);
    await page.screenshot({path:info.outputPath("05-retired.png")});
    expect(errors).toEqual([]);
  });
}
