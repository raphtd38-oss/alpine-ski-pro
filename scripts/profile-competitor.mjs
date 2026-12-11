import { chromium } from "@playwright/test";
import { writeFileSync } from "node:fs";

// Same measured track, camera, textures, viewport and software renderer on both revisions.
const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH || "/usr/bin/chromium",
  args:["--no-sandbox","--enable-unsafe-swiftshader","--disable-dev-shm-usage"]});
try {
  const page = await browser.newPage({viewport:{width:960,height:720}});
  const errors = [];
  page.on("pageerror", e=>errors.push(e.message));
  const start = Date.now();
  await page.goto(process.argv[2] + "/?quality=low&renderer=webgl2&terrain=veneto");
  await page.waitForFunction(()=>window.__ski, { }, {timeout:120000});
  const loadMs = Date.now()-start;
  await page.evaluate(()=>{
    const api=window.__ski;
    api.start(true,true);
    api.freezeSimulation(true);
    api.inspectAthleteModel({x:0,z:100,height:0,heading:0,edge:0,t:0,fallen:0,tuck:0},
      {yaw:23,distance:3.8,lift:.24,target:"body"});
  });
  await page.waitForFunction(()=>window.__ski.athleteModelDetails().inspectionSteps>=2);
  const metrics = await page.evaluate(async()=>{
    const samples=[];
    let prev=performance.now();
    for(let i=0;i<38;i++) {
      await new Promise(requestAnimationFrame);
      const now=performance.now();
      if(i>=6) samples.push(now-prev);
      prev=now;
    }
    const sorted=samples.slice().sort((a,b)=>a-b);
    const gl=document.querySelector("canvas").getContext("webgl2");
    const ext=gl.getExtension("WEBGL_debug_renderer_info");
    const m=window.__ski.getRenderMetrics();
    return {frames:samples.length, medianMs:sorted[16],p95Ms:sorted[30],
      averageMs:samples.reduce((a,b)=>a+b)/samples.length,drawCalls:m.drawCalls,
      primitives:m.primitives,allocatedBytes:m.gpuAllocatedBytes,scale:m.renderScale,
      device:ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):"unavailable"};
  });
  writeFileSync(process.argv[3],JSON.stringify({loadMs,viewport:[960,720],quality:"low",terrain:"Veneto",...metrics,errors},null,2)+"\n");
} finally { await browser.close(); }
