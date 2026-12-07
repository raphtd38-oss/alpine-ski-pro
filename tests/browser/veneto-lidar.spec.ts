import { test, expect } from "@playwright/test";

test.skip(process.env.VENETO_LIDAR !== "1", "Requires verified native Veneto asset");
test("measured course: descent, natural flight, landing and timed runout", async ({page})=>{
  const errors:string[]=[];
  page.on("pageerror",e=>errors.push(e.message));
  await page.goto("/?terrain=veneto&quality=low&renderer=webgl2");
  await expect(page.locator("#loading")).toHaveCount(0,{timeout:75000});
  const course=await page.evaluate(()=> (window as any).__ski.getCourse());
  expect(course.gates).toHaveLength(43);
  expect(course.gates.filter((g:any)=>g.turning)).toHaveLength(39);
  await page.screenshot({path:"test-results/veneto-start.png"});
  const result=await page.evaluate(async()=>{
    const api=(window as any).__ski;
    const path="/src/game/race-line-driver.ts";
    const {raceLineControls}=await import(/* @vite-ignore */ path);
    api.start();api.freezeSimulation(true);
    const c=api.getCourse();
    let flight=0,landings=0,maxHeight=0,airborne=false;
    const missedGates:unknown[]=[];
    for(let i=0;i<50000;i++){
      const before=api.getState();
      if(before.phase==="finished") break;
      const controls=raceLineControls(before,c,before.gate);
      api.step(1,{...controls,jump:false});
      const s=api.getState();
      if(s.missed>before.missed){
        const gate=c.gates[before.gate];
        missedGates.push({gate:gate?.id,index:before.gate,gateX:gate?.x,
          gateZ:gate?.z,gateWidth:gate?.width,x:s.x,z:s.z,
          vx:s.vx,vz:s.vz,edge:s.edge,pressure:s.pressure,height:s.height,
          steer:controls.steer,brake:controls.brake,fallen:s.fallen});
      }
      maxHeight=Math.max(maxHeight,s.height);
      if(!airborne&&s.height>.05){airborne=true;flight++;}
      if(airborne&&s.height<=.005){airborne=false;landings++;}
    }
    return {state:api.getState(),flight,landings,maxHeight,missedGates};
  });
  await test.info().attach("descent-diagnostics",{body:JSON.stringify(result,null,2),contentType:"application/json"});
  await page.screenshot({path:"test-results/veneto-finish.png"});
  expect(result.state.phase,JSON.stringify(result)).toBe("finished");
  expect(result.state.gate).toBe(43);
  expect(result.state.missed,JSON.stringify(result.missedGates)).toBe(0);
  expect(result.flight).toBeGreaterThan(0);
  expect(result.landings).toBeGreaterThan(0);
  expect(result.state.finishBeamTime).not.toBeNull();
  await page.evaluate(()=> (window as any).__ski.freezeSimulation(false));
  await page.waitForFunction(()=> (window as any).__ski.getState().celebrationTime>.45,{}, {timeout:15000});
  const runout=await page.evaluate(()=> (window as any).__ski.getState());
  expect(runout.z).toBeGreaterThan(result.state.z+1);
  expect(runout.vz).toBeLessThan(result.state.vz);
  expect(runout.finishBeamTime).toBe(result.state.finishBeamTime);
  expect(errors).toEqual([]);
});

test.describe("Measured mobile controls (Chromium, NOT Safari)",()=>{
  test.use({hasTouch:true,isMobile:true,viewport:{width:390,height:844}});
  test("left and brake remain independently held and release on cancellation",async({page})=>{
    await page.goto("/?terrain=veneto&quality=low&renderer=webgl2");
    await expect(page.locator("#loading")).toHaveCount(0,{timeout:75000});
    await page.locator("#play").tap();
    await page.evaluate(()=> (window as any).__ski.step(1450,{steer:0,tuck:false,brake:false,jump:false}));
    const session=await page.context().newCDPSession(page);
    const controls=()=>page.evaluate(()=> (window as any).__ski.getControls());
    for(const viewport of [{width:390,height:844},{width:844,height:390}]){
      await page.setViewportSize(viewport);
      const points=[];
      for(const [id,action] of [[1,"left"],[2,"brake"]] as const){
        const button=page.locator('[data-touch="'+action+'"]');
        await expect(button).toBeVisible();
        const b=(await button.boundingBox())!;
        points.push({id,x:b.x+b.width/2,y:b.y+b.height/2});
      }
      await session.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[points[0]]});
      await session.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:points});
      expect(await controls()).toMatchObject({steer:1,brake:true});
      await session.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[points[1]]});
      expect(await controls()).toMatchObject({steer:1,brake:false});
      await session.send("Input.dispatchTouchEvent",{type:"touchCancel",touchPoints:[]});
      expect(await controls()).toMatchObject({steer:0,brake:false});
    }
  });
});
