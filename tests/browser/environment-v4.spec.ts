import { test, expect } from "@playwright/test";
import { writeFileSync } from "node:fs";
import { waitForGameFrame } from "./render-frame";

test.skip(process.env.VENETO_LIDAR !== "1", "Requires native Veneto terrain");
for (const quality of ["low","medium","high","ultra"] as const) {
  test("V4 actual engine evidence — "+quality, async ({page},info)=>{
    test.setTimeout(quality==="medium"?480000:240000);
    const errors:string[]=[];
    page.on("pageerror",error=>errors.push(error.message));
    await page.goto("/?terrain=veneto&quality="+quality+"&renderer=webgl2&racer=mobile&lighting=daylight");
    await expect(page.locator("#loading")).toHaveCount(0,{timeout:120000});
    const course=await page.evaluate(()=>(window as any).__ski.getCourse());
    // The independently validated V4 layout has 32 gates, not the V3's 43.
    expect(course.gates).toHaveLength(32);
    await page.evaluate(()=>(window as any).__ski.start());
    // Retain ten evenly distributed medium-quality captures, including the
    // first and final gates, plus one mid-course capture on every other LOD.
    const last=course.gates.length-1;
    const indices=quality==="medium"
      ?Array.from({length:10},(_,i)=>Math.round(i*last/9))
      :[Math.floor(last/2)];
    expect(new Set(indices).size).toBe(quality==="medium"?10:1);
    const report=[];
    for(const i of indices){
      await page.evaluate((i)=>{
        const api=(window as any).__ski,g=api.getCourse().gates[i];
        api.inspectScenery({...api.getState(),x:g.x,z:g.z,t:0,heading:g.heading,edge:0,height:0,tuck:0,fallen:0});
      },i);
      await waitForGameFrame(page);
      await page.screenshot({path:info.outputPath("sector-"+String(i).padStart(2,"0")+".png")});
      // Capture all sectors first; don't spend 20 slow software-rendered frames per shot.
      const snapshot=await page.evaluate(()=>{
        const api=(window as any).__ski;
        return {stats:api.getRenderMetrics(),browser:navigator.userAgent,
          viewport:[innerWidth,innerHeight],devicePixelRatio};
      });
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
