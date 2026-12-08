import {test,expect} from "@playwright/test";
test("A250 mobile actually loads and renders with 225 secondary controls",async({page},info)=>{
 test.setTimeout(150000);
 await page.setViewportSize({width:960,height:720});
 const errors:string[]=[];page.on("pageerror",e=>errors.push(e.message));
 await page.goto("/?quality=low&racer=mobile&renderer=webgl2&model=a250");
 await expect(page.locator("#loading")).toHaveCount(0,{timeout:100000});
 await page.locator("#play").click();
 const data=await page.evaluate(()=>{
  const api=(window as any).__ski;api.start();api.freezeSimulation(true);
  api.inspectAthleteModel({t:15,x:0,z:330,heading:0,edge:.75,height:0,tuck:.7,fallen:0,vz:29,pressure:1,load:.85,startPhase:15},{yaw:25,distance:3.9,lift:.30,target:"body"});
  return api.athleteModelDetails();
 });
 expect(data.anatomicalControls).toBe(225);
 expect(data.lod).toBe("mobile");
 expect(data.v4).toBe(true);
 await page.screenshot({path:info.outputPath("a250-carve.png")});
 expect(errors).toEqual([]);
});

// Matched shots in actual engine, not a skeleton-only test.
for(const lod of ["mobile","full"] as const){
 test("A250 matched glove and carve rendering "+lod,async({page},info)=>{
  test.setTimeout(240000);
  await page.setViewportSize({width:1100,height:800});
  const errors:string[]=[];page.on("pageerror",e=>errors.push(e.message));
  const frame={t:15,x:0,z:330,heading:0,edge:0,height:0,tuck:.2,fallen:0,
    vx:0,vz:3,pressure:1,load:.5,startPhase:15};
  for(const model of ["v4","a250"]){
   await page.goto("/?quality="+(lod==="full"?"medium":"low")+"&racer="+lod+"&renderer=webgl2&model="+model);
   await expect(page.locator("#loading")).toHaveCount(0,{timeout:100000});
   await page.locator("#play").click();
   await page.evaluate(()=>{const api=(window as any).__ski;api.start();api.freezeSimulation(true);});
   await page.addStyleTag({content:".timing,#toast,#athlete-inspection,#touch-controls{visibility:hidden!important}"});
   const shots=[
    ["glove",{}, {yaw:55,distance:.72,lift:.1,target:"glove"}],
    ["carve-left",{edge:-.85,edgeLeft:-.85,edgeRight:-.85,vz:29,load:.12,tuck:.7,lateralAcceleration:-17},{yaw:25,distance:3.7,lift:.3,target:"body"}],
    ["carve-right",{edge:.85,edgeLeft:.85,edgeRight:.85,vz:29,load:.88,tuck:.7,lateralAcceleration:17},{yaw:-25,distance:3.7,lift:.3,target:"body"}]
   ] as const;
   for(const [name,overrides,shot] of shots){
    const data=await page.evaluate(async({frame,shot})=>{
      const url=performance.getEntriesByType("resource").find(r=>r.name.includes("/deps/playcanvas.js"))!.name;
      const pc=await import(/* @vite-ignore */ url) as typeof import("playcanvas");
      const app=pc.Application.getApplication()!,api=(window as any).__ski;
      app.autoRender=false;api.inspectAthleteModel(frame,shot);
      const begin=performance.now();for(let i=0;i<20;i++)app.fire("update",.1);
      const settleMs=performance.now()-begin;
      const start=performance.now();
      await new Promise<void>(resolve=>{app.once("postrender",()=>resolve());app.renderNextFrame=true;});
      return {...api.athleteModelDetails(),settleMs,renderMs:performance.now()-start};
    },{frame:{...frame,...overrides},shot});
    expect(data.anatomicalControls).toBe(model==="a250"?225:0);
    expect(data.lod).toBe(lod);
    expect(data.inspectionSteps).toBe(20);
    expect(data.pose?.leftHandGripErrorM).toBeLessThan(.015);
    expect(data.pose?.rightHandGripErrorM).toBeLessThan(.015);
    expect(data.pose?.segmentErrorM).toBeLessThan(.00025);
    console.log("A250_MATCHED",lod,model,name,JSON.stringify({settleMs:data.settleMs,renderMs:data.renderMs,pose:data.pose}));
    await page.screenshot({path:info.outputPath(model+"-"+name+".png")});
   }
  }
  expect(errors).toEqual([]);
 });
}
