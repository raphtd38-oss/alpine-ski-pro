import { test, expect } from "@playwright/test";

test.skip(process.env.VENETO_LIDAR !== "1", "Requires verified native Veneto asset");
test("measured course: descent, natural flight, landing and timed runout", async ({page})=>{
  const errors:string[]=[];
  page.on("pageerror",e=>errors.push(e.message));
  await page.goto("/?terrain=veneto&quality=low&renderer=webgl2");
  await expect(page.locator("#loading")).toHaveCount(0,{timeout:75000});
  const course=await page.evaluate(()=> (window as any).__ski.getCourse());
  expect(course.gates).toHaveLength(43);
  expect(course.width).toBe(82);
  expect(course.gates.every((g:any)=>g.width>=18&&Number.isFinite(g.heading))).toBe(true);
  expect(new Set(course.gates.map((g:any)=>Math.round(g.heading*100))).size).toBeGreaterThan(10);
  const visual=await page.evaluate(()=> (window as any).__ski.getSceneryMaterials());
  expect(visual).toMatchObject({venetoSnow:true,venetoDistant:true,venetoRock:true,forest:true,sunset:true});
  expect(visual.snow.diffuse).toBeTruthy();
  expect(visual.snow.normal).toBeTruthy();
  expect(visual.rock.some((m:any)=>m.diffuse&&m.normal)).toBe(true);
  const state=await page.evaluate(()=> (window as any).__ski.getState());
  expect(state.blueBorderDye).toBe(true);
  expect(state.sprayedBlueDye).toBe(true);
  expect(course.gates.filter((g:any)=>g.turning)).toHaveLength(39);
  await page.screenshot({path:"test-results/veneto-start.png"});
  // Remove the menu before capturing actual race scenery (then restart for the full descent).
  await page.evaluate(()=> (window as any).__ski.start());
  // Render real course views, not just menu/UI or an isolated terrain mesh.
  for(const [name,index] of [["schuss",4],["middle",21],["rumerlo",40]] as const) {
    await page.evaluate((i)=>{
      const api=(window as any).__ski,c=api.getCourse(),g=c.gates[i];
      api.inspectScenery({...api.getState(),x:g.x,z:g.z,t:0,heading:0,edge:0,height:0,tuck:0,fallen:0});
    },index);
    await page.waitForTimeout(350);
    await page.screenshot({path:"test-results/veneto-"+name+".png"});
  }
  await page.evaluate(()=> (window as any).__ski.inspectScenery(null));
  const result=await page.evaluate(async()=>{
    const api=(window as any).__ski;
    const path="/src/game/race-line-driver.ts";
    const {raceLineControls}=await import(/* @vite-ignore */ path);
    api.start();api.freezeSimulation(true);
    const c=api.getCourse();
    let flight=0,landings=0,maxHeight=0,airborne=false;
    const gateDiagnostics:any[]=[];
    for(let i=0;i<50000;i++){
      const before=api.getState();
      if(before.phase==="finished") break;
      const controls=raceLineControls(before,c,before.gate);
      api.step(1,{...controls,jump:false});
      const s=api.getState();
      if(s.gate>before.gate) {
        const g=c.gates[before.gate];
        gateDiagnostics.push({id:g?.id,missed:s.missed>before.missed,gateCenter:[g?.x,g?.z],heading:g?.heading,width:g?.width,
          before:{x:before.x,z:before.z,vx:before.vx,vz:before.vz,height:before.height,edge:before.edge},
          after:{x:s.x,z:s.z,vx:s.vx,vz:s.vz,height:s.height},controls});
      }
      maxHeight=Math.max(maxHeight,s.height);
      if(!airborne&&s.height>.05){airborne=true;flight++;}
      if(airborne&&s.height<=.005){airborne=false;landings++;}
    }
    const final=api.getState();
    const timingPath="/src/game/finish-timing.ts";
    const timing=await import(/* @vite-ignore */ timingPath);
    const coursePath="/src/game/course.ts";
    const terrain=await import(/* @vite-ignore */ coursePath);
    const geometry=timing.finishGeometry(c);
    const finishDiagnostic={geometry,x:final.x,z:final.z,heading:final.heading,height:final.height,
      snow:terrain.terrainHeight(final.x,geometry.z,c),beamA:timing.beamY(c,final.x,"a"),
      beamB:timing.beamY(c,final.x,"b"),crossSection:Array.from({length:11},(_,i)=>{
        const x=geometry.x-geometry.half+i*geometry.half/5;
        return {x,snow:terrain.terrainHeight(x,geometry.z,c),beamA:timing.beamY(c,x,"a")};
      })};
    console.info("[FINISH_V4_MEASURED]",JSON.stringify(finishDiagnostic));
    return {state:final,flight,landings,maxHeight,gateDiagnostics,finishDiagnostic};
  });
  await test.info().attach("descent-diagnostics",{body:JSON.stringify(result,null,2),contentType:"application/json"});
  await page.screenshot({path:"test-results/veneto-finish.png"});
  expect(result.state.phase,JSON.stringify(result)).toBe("finished");
  expect(result.state.gate).toBe(43);
  expect(result.state.missed,JSON.stringify(result.gateDiagnostics.filter(g=>g.missed))).toBe(0);
  expect(result.flight).toBeGreaterThan(0);
  expect(result.landings).toBeGreaterThan(0);
  expect(result.state.finishBeamTime,JSON.stringify(result.finishDiagnostic)).not.toBeNull();
  await page.evaluate(()=> (window as any).__ski.freezeSimulation(false));
  await page.waitForFunction(()=> (window as any).__ski.getState().celebrationTime>.45,{}, {timeout:15000});
  const runout=await page.evaluate(()=> (window as any).__ski.getState());
  expect(runout.z).toBeGreaterThan(result.state.z+1);
  expect(runout.vz).toBeLessThan(result.state.vz);
  expect(runout.finishBeamTime).toBe(result.state.finishBeamTime);
  // Do not mistake a reduction in speed for a complete stop on native terrain.
  await page.screenshot({path:"test-results/veneto-finish-braking.png"});
  await page.waitForFunction(()=> {
    const s=(window as any).__ski.getState();
    return s.finishStoppedFor>.7 || s.celebrationTime>=12;
  },{}, {timeout:30000});
  const stopped=await page.evaluate(()=> (window as any).__ski.getState());
  await test.info().attach("native-runout-stop",{body:JSON.stringify({initial:result.state,braking:runout,stopped},null,2),contentType:"application/json"});
  await page.screenshot({path:"test-results/veneto-finish-reaction.png"});
  expect(stopped.finishBeamTime).toBe(result.state.finishBeamTime);
  expect(stopped.finishStoppedFor,JSON.stringify(stopped)).toBeGreaterThan(.7);
  expect(Math.hypot(stopped.vx,stopped.vz)).toBeLessThan(1.2);
  expect(stopped.z-result.state.z).toBeLessThan(118);
  expect(Math.abs(stopped.x-result.finishDiagnostic.geometry.x)).toBeLessThan(result.finishDiagnostic.geometry.half);
  // Evidence from actual completed race telemetry, not invented artwork.
  const shots=await page.evaluate(()=>{
    const api=(window as any).__ski,frames=api.getRaceFrames(),end=api.getCourse().length;
    const sections=[["upper-carve",.08,.32],["forest-carve",.38,.68],["lower-carve",.70,.96]] as const;
    const out:{name:string;frame:any}[]=sections.flatMap(([name,a,b])=>{
      const f=frames.filter((f:any)=>f.z>=end*a&&f.z<=end*b&&f.height<=.005&&!f.fallen)
        .sort((a:any,b:any)=>Math.abs(b.edge)-Math.abs(a.edge))[0];
      return f?[{name,frame:f}]:[];
    });
    const jump=frames.filter((f:any)=>f.height>.05).sort((a:any,b:any)=>b.height-a.height)[0];
    if(jump)out.push({name:"natural-jump",frame:jump});
    return out;
  });
  expect(shots).toHaveLength(4);
  for(const shot of shots){
    await page.evaluate((frame)=> (window as any).__ski.inspectScenery(frame),shot.frame);
    await page.waitForTimeout(450);
    await page.screenshot({path:"test-results/cortina-race-"+shot.name+".png"});
  }
  await page.evaluate(()=> (window as any).__ski.inspectScenery(null));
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
