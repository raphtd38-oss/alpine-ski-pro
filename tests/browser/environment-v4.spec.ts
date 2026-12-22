import { test, expect } from "@playwright/test";
import { writeFileSync } from "node:fs";
import { waitForGameFrame } from "./render-frame";

test.skip(process.env.VENETO_LIDAR !== "1", "Requires native Veneto terrain");
for (const quality of ["low","medium","high","ultra"] as const) {
  test("V4 actual engine evidence — "+quality, async ({page},info)=>{
    test.setTimeout(quality==="medium"?480000:240000);
    const errors:string[]=[];
    page.on("pageerror",error=>errors.push(error.message));
    // Diagnostic only: in CI the game has booted (#loading removed) without
    // window.__ski a few times. main.ts logs a boot exception with
    // console.error, so the failure message carries it.
    const consoleErrors:string[]=[];
    page.on("console",m=>{ if(m.type()==="error") consoleErrors.push(m.text().slice(0,500)); });
    await page.goto("/?terrain=veneto&quality="+quality+"&renderer=webgl2&racer=mobile&lighting=daylight");
    await expect(page.locator("#loading")).toHaveCount(0,{timeout:120000});
    await page.waitForFunction(()=>!!(window as any).__ski,null,{timeout:15000}).catch(()=>{});
    expect(await page.evaluate(()=>!!(window as any).__ski),
      "window.__ski missing after boot; console errors: "+(consoleErrors.join(" | ")||"none")).toBe(true);
    const course=await page.evaluate(()=>(window as any).__ski.getCourse());
    // Milestone 2 replaced the V4 race line (32 gates) with the 2026 Olympic
    // count on the measured terrain: 43 gates (src/game/cortina-superg-set.ts).
    // Preserve ten evenly spaced visual checks, including first and last.
    expect(course.gates).toHaveLength(43);
    await page.evaluate(()=>(window as any).__ski.start());
    const last=course.gates.length-1;
    const indices=quality==="medium"
      ? Array.from({length:10},(_,i)=>Math.round(i*last/9))
      : [Math.round(last/2)];
    const report=[];
    for(const i of indices){
      await page.evaluate((i)=>{
        const api=(window as any).__ski,g=api.getCourse().gates[i];
        api.inspectScenery({...api.getState(),x:g.x,z:g.z,t:0,heading:g.heading,edge:0,height:0,tuck:0,fallen:0});
      },i);
      await waitForGameFrame(page);
      // Capture all sectors first; don't spend 20 slow software-rendered frames per shot.
      const snapshot=await page.evaluate(()=>{
        const api=(window as any).__ski;
        return {stats:api.getRenderMetrics(),browser:navigator.userAgent,
          viewport:[innerWidth,innerHeight],devicePixelRatio};
      });
      // The scene is frozen, so keep its last drawn frame on screen for the
      // picture: a screenshot of the running loop redraws the same image six or
      // seven times, over half of this test's time in software rendering. The
      // metrics are read first, while the loop still draws.
      await page.evaluate(()=>{ (window as any).__ski.getApp().autoRender=false; });
      await page.screenshot({path:info.outputPath("sector-"+String(i).padStart(2,"0")+".png")});
      await page.evaluate(()=>{ (window as any).__ski.getApp().autoRender=true; });
      report.push({gate:i+1,quality,...snapshot});
      // Persist partial results even if a later sector hits the CI timeout.
      writeFileSync(info.outputPath("sector-metrics.json"),JSON.stringify(report,null,2));
    }
    const result=await page.evaluate(async()=>{
      const api=(window as any).__ski,frames:number[]=[],stats:any[]=[];
      let previous=performance.now();
      for(let j=0;j<8;j++){
        await new Promise<void>(resolve=>requestAnimationFrame(()=>resolve()));
        const now=performance.now();frames.push(now-previous);previous=now;
        stats.push(api.getRenderMetrics());
      }
      const sorted=[...frames].sort((a,b)=>a-b);
      return {meanFps:1000/(frames.reduce((a,b)=>a+b,0)/frames.length),
        maxFrameMs:sorted[sorted.length-1],frameCount:frames.length,stats};
    });
    writeFileSync(info.outputPath("frame-benchmark.json"),JSON.stringify(result,null,2));
    await info.attach("environment-metrics-"+quality,{body:JSON.stringify({report,result},null,2),contentType:"application/json"});
    expect(errors).toEqual([]);
  });
}
