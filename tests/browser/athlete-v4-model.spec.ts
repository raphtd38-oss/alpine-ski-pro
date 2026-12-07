import {test,expect} from "@playwright/test";
import {writeFileSync,mkdirSync} from "node:fs";
test("V4 athlete model: actual engine A/B turntable and race poses",async({page})=>{
  test.setTimeout(300000);
  await page.setViewportSize({width:1280,height:900});
  const dir="test-results/athlete-v4";
  mkdirSync(dir,{recursive:true});
  const errors:string[]=[];page.on("pageerror",e=>errors.push(e.message));
  const results:Record<string,unknown>={};
  const base={t:15,x:0,z:330,heading:0,edge:0,height:0,tuck:0,fallen:0,
    vx:0,vz:3,pressure:1,load:.5,skid:0,flex:0,startPhase:15,
    lateralAcceleration:0,edgeLeft:0,edgeRight:0};
  const whole={distance:3.9,lift:.30,target:"body"};
  const shots=[
    ["front",{}, {...whole,yaw:0}],
    ["back",{}, {...whole,yaw:180}],
    ["profile",{}, {...whole,yaw:90}],
    ["helmet",{}, {yaw:30,distance:.85,lift:.05,target:"head"}],
    ["boots-bindings",{}, {yaw:55,distance:1.75,lift:.48,target:"boots"}],
    ["glove-pole",{}, {yaw:55,distance:.85,lift:.12,target:"glove"}],
    ["tuck",{vz:32,tuck:1},{...whole,yaw:75}],
    ["carve-left",{edge:-.94,edgeLeft:-.94,edgeRight:-.94,vz:29,load:.12,pressure:1.42,lateralAcceleration:-17,flex:.7},{...whole,yaw:20}],
    ["carve-right",{edge:.94,edgeLeft:.94,edgeRight:.94,vz:29,load:.88,pressure:1.42,lateralAcceleration:17,flex:.7},{...whole,yaw:-20}],
    ["jump",{vz:30,height:.55,tuck:.65,pressure:0},{...whole,yaw:65}],
    ["landing",{vz:30,landingShock:.9,pressure:2.1,tuck:.5},{...whole,yaw:65}],
  ] as const;
  for(const model of ["legacy","v4"]){
    await page.goto("/?quality=low&racer=mobile&renderer=webgl2&model="+model);
    await expect(page.locator("#loading")).toHaveCount(0,{timeout:100000});
    await page.locator("#play").click();
    await page.evaluate(()=>{const a=(window as any).__ski;a.start();a.freezeSimulation(true);});
    await page.addStyleTag({content:".timing,#toast,#athlete-inspection,#touch-controls{visibility:hidden!important}"});
    for(const [name,overrides,shot] of shots){
      const data=await page.evaluate(async({frame,shot})=>{
        const url=performance.getEntriesByType("resource").find(r=>r.name.includes("/deps/playcanvas.js"))!.name;
        const pc=await import(/* @vite-ignore */ url) as typeof import("playcanvas");
        const api=(window as any).__ski;api.inspectAthleteModel(frame,shot);
        const app=pc.Application.getApplication()!;
        for(let i=0;i<20;i++)app.fire("update",.1);
        await new Promise<void>(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r())));
        return api.athleteModelDetails();
      },{frame:{...base,...overrides},shot});
      await page.screenshot({path:dir+"/"+model+"-"+name+".png"});
      results[model+"-"+name]=data;
      expect.soft(data.v4).toBe(model==="v4");
      expect.soft(data.lod).toBe("mobile");
      expect.soft(data.rig).toContain("Head");
      expect.soft(data.pose?.segmentErrorM).toBeLessThan(.00025);
      expect.soft(data.pose?.leftHandGripErrorM).toBeLessThan(.015);
      expect.soft(data.pose?.rightHandGripErrorM).toBeLessThan(.015);
    }
  }
  writeFileSync(dir+"/diagnostics.json",JSON.stringify(results,null,2));
  expect(errors).toEqual([]);
});

test("V4 full LOD: matched medium-quality close-ups with lighting and shadows",async({page})=>{
  test.setTimeout(240000);
  await page.setViewportSize({width:1280,height:900});
  const dir="test-results/athlete-v4-full";
  mkdirSync(dir,{recursive:true});
  const errors:string[]=[];page.on("pageerror",e=>errors.push(e.message));
  const results:Record<string,unknown>={};
  const frame={t:15,x:0,z:330,heading:0,edge:0,height:0,tuck:0,fallen:0,
    vx:0,vz:3,pressure:1,load:.5,skid:0,flex:0,startPhase:15,
    lateralAcceleration:0,edgeLeft:0,edgeRight:0};
  const shots=[
    ["front",{},{yaw:0,distance:3.6,lift:.30,target:"body"}],
    ["face",{},{yaw:15,distance:.72,lift:.02,target:"head"}],
    ["glove",{},{yaw:55,distance:.7,lift:.10,target:"glove"}],
    ["carve",{edge:.94,edgeLeft:.94,edgeRight:.94,vz:29,load:.88,pressure:1.42,lateralAcceleration:17,flex:.7},
      {yaw:-20,distance:3.6,lift:.30,target:"body"}],
  ] as const;
  for(const model of ["legacy","v4"]){
    await page.goto("/?quality=medium&racer=full&renderer=webgl2&model="+model);
    await expect(page.locator("#loading")).toHaveCount(0,{timeout:100000});
    await page.locator("#play").click();
    await page.evaluate(()=>{const a=(window as any).__ski;a.start();a.freezeSimulation(true);});
    await page.addStyleTag({content:".timing,#toast,#athlete-inspection,#touch-controls{visibility:hidden!important}"});
    for(const [name,overrides,shot] of shots){
      const data=await page.evaluate(async({frame,shot})=>{
        const url=performance.getEntriesByType("resource").find(r=>r.name.includes("/deps/playcanvas.js"))!.name;
        const pc=await import(/* @vite-ignore */ url) as typeof import("playcanvas");
        const api=(window as any).__ski;api.inspectAthleteModel(frame,shot);
        const app=pc.Application.getApplication()!;
        for(let i=0;i<20;i++)app.fire("update",.1);
        await new Promise<void>(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r())));
        return api.athleteModelDetails();
      },{frame:{...frame,...overrides},shot});
      await page.screenshot({path:dir+"/"+model+"-"+name+".png"});
      results[model+"-"+name]=data;
      expect.soft(data.lod).toBe("full");
      expect.soft(data.v4).toBe(model==="v4");
      expect.soft(data.pose?.leftHandGripErrorM).toBeLessThan(.015);
      expect.soft(data.pose?.rightHandGripErrorM).toBeLessThan(.015);
    }
  }
  writeFileSync(dir+"/diagnostics.json",JSON.stringify(results,null,2));
  expect(errors).toEqual([]);
});
