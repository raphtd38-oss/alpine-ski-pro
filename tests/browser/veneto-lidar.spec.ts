import { test, expect } from "@playwright/test";
import { writeFileSync, mkdirSync } from "node:fs";

test.skip(process.env.VENETO_LIDAR !== "1", "Requires verified native Veneto asset");

/** Loads the game and waits for the DEV API. When boot fails after the
 * loading screen is gone, `__ski` is never defined: report the page's
 * console errors instead of a bare "reading 'getCourse'" TypeError
 * (seen intermittently on CI shard 4, PR 97). */
async function loadGame(page: import("@playwright/test").Page, more = "") {
  const consoleErrors: string[] = [];
  page.on("console", m => { if (m.type() === "error") consoleErrors.push(m.text()); });
  page.on("pageerror", e => consoleErrors.push(e.message));
  await page.goto("/?terrain=veneto&quality=low&renderer=webgl2"+more);
  await expect(page.locator("#loading")).toHaveCount(0,{timeout:75000});
  const ready = await page.waitForFunction(() => !!(window as any).__ski, null, { timeout: 15000 }).then(() => true, () => false);
  expect(ready, "window.__ski missing after boot; console errors: " + (consoleErrors.join(" | ") || "none")).toBe(true);
}

test("measured course: 41-gate FIS Super-G set and independent evidence",async ({page})=>{
  await loadGame(page);
  const data=await page.evaluate(async()=>{
    const api=(window as any).__ski,course=api.getCourse();
    const path="/src/game/course.ts";
    const {terrainHeight,courseCenterX}=await import(/* @vite-ignore */ path);
    const rows=course.gates.map((g:any,i:number)=>{
      const p=course.gates[i-1];
      const pole=(q:any,side:number)=>({x:q.x+side*Math.cos(q.heading)*q.width/2,z:q.z-side*Math.sin(q.heading)*q.width/2});
      const min=p?Math.min(...[-1,1].flatMap(a=>[-1,1].map(b=>{
        const u=pole(p,a),v=pole(g,b);return Math.hypot(u.x-v.x,u.z-v.z);
      }))):null;
      const h=terrainHeight(g.x,g.z,course);
      const centerGap3D=p?Math.hypot(g.x-p.x,g.z-p.z,h-terrainHeight(p.x,p.z,course)):null;
      return {id:i+1,x:g.x,z:g.z,lateralOffset:g.x-courseCenterX(g.z,course),elevation:2195+h,width:g.width,headingDeg:g.heading*180/Math.PI,minPoleGap:min,centerGap3D,turning:g.turning,
        grade:(terrainHeight(g.x,g.z-5,course)-terrainHeight(g.x,g.z+5,course))*10,
        crossfall:(terrainHeight(g.x+3,g.z,course)-terrainHeight(g.x-3,g.z,course))*100/6};
    });
    const samples=Array.from({length:401},(_,i)=>{
      const z=course.length*i/400,x=courseCenterX(z,course);
      return {x,z,h:2195+terrainHeight(x,z,course)};
    });
    return {rows,samples,width:course.width,length:course.length};
  });
  const dir="test-results/cortina-course";mkdirSync(dir,{recursive:true});
  writeFileSync(dir+"/geometry.json",JSON.stringify(data,null,2));
  writeFileSync(dir+"/gates.csv",["id,x_m,z_m,lateral_offset_m,elevation_m,width_m,heading_deg,min_pole_gap_m,center_gap_3d_m,turning,grade_pct,crossfall_pct",...data.rows.map((r:any)=>[r.id,r.x,r.z,r.lateralOffset,r.elevation,r.width,r.headingDeg,r.minPoleGap??"",r.centerGap3D??"",r.turning,r.grade,r.crossfall].join(","))].join("\n"));
  const W=900,H=650;
  const minX=Math.min(...data.samples.map((p:any)=>p.x))-data.width/2-15;
  const maxX=Math.max(...data.samples.map((p:any)=>p.x))+data.width/2+15;
  const scale=Math.min((W-100)/(maxX-minX),(H-100)/data.length);
  const x=(v:number)=>W/2+(v-(minX+maxX)/2)*scale,z=(v:number)=>50+v*scale;
  const path=(side:number)=>data.samples.map((p:any)=>x(p.x+side*data.width/2)+","+z(p.z)).join(" ");
  const svg=(title:string,body:string)=>'<svg xmlns="http://www.w3.org/2000/svg" width="'+W+'" height="'+H+'" viewBox="0 0 '+W+' '+H+'"><rect width="100%" height="100%" fill="#f3f6f9"/><text x="20" y="28" font-size="18" font-family="sans-serif">'+title+'</text>'+body+'</svg>';
  const map=svg("Cortina — plan en projection (axe OSM, filets mesurés)",[-1,1].map(s=>'<polyline points="'+path(s)+'" fill="none" stroke="#2478b9" stroke-width="2"/>').join("")+
    data.rows.map((r:any)=>{const a=r.headingDeg*Math.PI/180,dx=Math.cos(a)*r.width/2,dz=-Math.sin(a)*r.width/2;return '<line x1="'+x(r.x-dx)+'" y1="'+z(r.z-dz)+'" x2="'+x(r.x+dx)+'" y2="'+z(r.z+dz)+'" stroke="'+(r.id%2?"#cb3232":"#1565ba")+'" stroke-width="3"/><text x="'+(x(r.x)+9)+'" y="'+z(r.z)+'" font-size="9">'+r.id+'</text>';}).join(""));
  writeFileSync(dir+"/map.svg",map);
  const px=(v:number)=>60+v/data.length*790,py=(h:number)=>60+(2195-h)/635*520;
  writeFileSync(dir+"/profile.svg",svg("Profil altimétrique Cortina — altitude en mètres / station projetée",Array.from({length:7},(_,i)=>{const h=2195-i*100;return '<line x1="60" x2="850" y1="'+py(h)+'" y2="'+py(h)+'" stroke="#ccd4de"/><text x="8" y="'+(py(h)+4)+'" font-size="12">'+h+'</text>';}).join("")+
    '<polyline points="'+data.samples.map((p:any)=>px(p.z)+","+py(p.h)).join(" ")+'" fill="none" stroke="#196f9f" stroke-width="3"/>'+data.rows.map((r:any)=>'<circle cx="'+px(r.z)+'" cy="'+py(r.elevation)+'" r="2" fill="#c33232"/>').join("")));
  await page.evaluate(()=> (window as any).__ski.start());
  for(const [name,fraction] of [["start",0],["schuss",.10],["delta",.31],["curvone",.45],["scarpadon",.55],["rumerlo",.83],["finish",1]] as const){
    const index=Math.round(fraction*(data.rows.length-1));
    await page.evaluate(i=>{const api=(window as any).__ski,g=api.getCourse().gates[i];api.inspectScenery({...api.getState(),x:g.x,z:g.z,t:0,heading:g.heading,edge:0,height:0,tuck:0,fallen:0});},index);
    await page.waitForTimeout(300);
    await page.screenshot({path:dir+"/"+name+".png"});
  }
  await page.evaluate(()=> (window as any).__ski.inspectScenery(null));
  // Three complete attempts with the same physics and independent speed settings.
  const results=await page.evaluate(async()=>{
    const api=(window as any).__ski,path="/src/game/race-line-driver.ts";
    const {raceLineControls}=await import(/* @vite-ignore */ path);
    const runs=[];
    for(const style of ["reference","cautious","fast"]){
      api.start();api.freezeSimulation(true);const c=api.getCourse(),turns=[];
      for(let i=0;i<50000;i++){
        const s=api.getState();if(s.phase==="finished")break;
        const ctrl=raceLineControls(s,c,s.gate);
        const speed=Math.hypot(s.vx,s.vz);
        if(style==="cautious"&&speed>22){ctrl.tuck=false;ctrl.brake=true;}
        if(style==="fast"&&speed<27&&!ctrl.brake&&Math.abs(ctrl.steer)<.5)ctrl.tuck=true;
        api.step(1,{...ctrl,jump:false});const after=api.getState();
        if(after.gate>s.gate)turns.push({gate:s.gate+1,missed:after.missed>s.missed,speedKmh:speed*3.6,height:s.height,edge:s.edge,x:s.x,z:s.z,fallen:s.fallen});
      }
      runs.push({style,state:api.getState(),turns});api.freezeSimulation(false);
    }
    return runs;
  });
  writeFileSync(dir+"/descents.json",JSON.stringify(results,null,2));
  // One line per style in the job log (CI artifacts are not always
  // reachable): where a gate was missed, and how the run ended.
  for(const r of results as any[]) console.log("SG descent",JSON.stringify({style:r.style,phase:r.state.phase,gate:r.state.gate,missed:r.state.missed,
    time:r.state.time,crash:r.state.crashCause??null,missedGates:r.turns.filter((t:any)=>t.missed).map((t:any)=>({gate:t.gate,kmh:Math.round(t.speedKmh),x:+t.x.toFixed(2),z:+t.z.toFixed(1)}))}));
  await test.info().attach("Cortina descent results",{body:JSON.stringify(results,null,2),contentType:"application/json"});
  // 41 gates and 38 direction changes (src/game/race-sets/sg.json; 43 and 39
  // at the 2026 race); stations in order down the course.
  expect(data.rows.length).toBe(41);
  expect(data.rows.filter((r:any)=>r.turning).length).toBe(38);
  expect(data.rows.slice(1).every((r:any,i:number)=>r.z>data.rows[i].z+8)).toBe(true);
  expect(data.rows.every((r:any)=>r.width>=6&&r.width<=8&&(r.minPoleGap===null||r.minPoleGap>=25))).toBe(true);
  expect(results.every((r:any)=>r.state.phase==="finished"&&r.state.gate===data.rows.length)).toBe(true);
  expect(results.every((r:any)=>r.state.missed===0)).toBe(true);
});

test("measured course: descent on the snow and timed runout", async ({page})=>{
  const errors:string[]=[];
  page.on("pageerror",e=>errors.push(e.message));
  await loadGame(page);
  const course=await page.evaluate(()=> (window as any).__ski.getCourse());
  expect(course.gates.length).toBe(41);
  // Nets measured on the forest edges and rock walls, at most 36 m each side.
  expect(course.width).toBe(72);
  expect(course.gates.every((g:any)=>g.width>=6&&g.width<=8&&Number.isFinite(g.heading))).toBe(true);
  for(let i=1;i<course.gates.length;i++){
    const pole=(g:any)=>({x:g.x+Math.cos(g.heading)*(g.id%2===0?1:-1)*g.width/2,z:g.z-Math.sin(g.heading)*(g.id%2===0?1:-1)*g.width/2});
    const a=pole(course.gates[i-1]),b=pole(course.gates[i]);
    expect(Math.hypot(b.x-a.x,b.z-a.z)).toBeGreaterThanOrEqual(25);
  }
  expect(new Set(course.gates.map((g:any)=>Math.round(g.heading*100))).size).toBeGreaterThan(10);
  const visual=await page.evaluate(()=> (window as any).__ski.getSceneryMaterials());
  expect(visual).toMatchObject({venetoSnow:true,venetoDistant:true,venetoRock:true,forest:true,sunset:true});
  // The toy trees, stones, signs and houses of the imported village stay out.
  const toys=await page.evaluate(()=>(window as any).__ski.getApp().root
    .find((n:{name:string})=>n.name.startsWith("CC0 Alpine detail")).length);
  expect(toys,"toy models in the scenery").toBe(0);
  expect(visual.snow.diffuse).toBeTruthy();
  expect(visual.snow.normal).toBeTruthy();
  expect(visual.rock.some((m:any)=>m.diffuse&&m.normal)).toBe(true);
  // The shader of the walls really reads it (CI: npm run assets:alpine).
  expect(visual.rock.map((m:any)=>m.diffuse)).toContain("Terrain rock (photograph)");
  const state=await page.evaluate(()=> (window as any).__ski.getState());
  expect(state.blueBorderDye).toBe(true);
  expect(state.sprayedBlueDye).toBe(true);
  expect(course.gates.filter((g:any)=>g.turning)).toHaveLength(course.gates.length-3);
  await page.screenshot({path:"test-results/veneto-start.png"});
  // Remove the menu before capturing actual race scenery (then restart for the full descent).
  await page.evaluate(()=> (window as any).__ski.start());
  // Render real course views, not just menu/UI or an isolated terrain mesh.
  for(const [name,fraction] of [["schuss",.10],["middle",.50],["rumerlo",.95]] as const) {
    const index=Math.round(fraction*(course.gates.length-1));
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
    let ticks=0,aloft=0,maxHeight=0;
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
      ticks++;if(s.height>.05)aloft++;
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
    return {state:final,aloft:aloft/ticks,maxHeight,gateDiagnostics,finishDiagnostic};
  });
  await test.info().attach("descent-diagnostics",{body:JSON.stringify(result,null,2),contentType:"application/json"});
  await page.screenshot({path:"test-results/veneto-finish.png"});
  expect(result.state.phase,JSON.stringify(result)).toBe("finished");
  expect(result.state.gate).toBe(course.gates.length);
  expect(result.state.missed,JSON.stringify(result.gateDiagnostics.filter(g=>g.missed))).toBe(0);
  expect(result.state.crashCause,JSON.stringify(result.state)).toBeUndefined();
  // The legs take the rolls of Cortina at 100 km/h: stiff ones left the snow
  // for 6 % of the run (docs/VITESSE_REELLE.md). Wengen has the jump, below.
  expect(result.aloft).toBeLessThan(.02);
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
    return sections.flatMap(([name,a,b])=>{
      const f=frames.filter((f:any)=>f.z>=end*a&&f.z<=end*b&&f.height<=.005&&!f.fallen)
        .sort((a:any,b:any)=>Math.abs(b.edge)-Math.abs(a.edge))[0];
      return f?[{name,frame:f}]:[];
    });
  });
  expect(shots).toHaveLength(3);
  for(const shot of shots){
    await page.evaluate((frame)=> (window as any).__ski.inspectScenery(frame),shot.frame);
    await page.waitForTimeout(450);
    await page.screenshot({path:"test-results/cortina-race-"+shot.name+".png"});
  }
  await page.evaluate(()=> (window as any).__ski.inspectScenery(null));
  expect(errors).toEqual([]);
});

// He takes up the crests of the survey with his legs; the jump key makes him
// spring off them (docs/RECEPTIONS.md).
test("a jump at 140 km/h over a crest of Wengen: flight and landing", async ({page})=>{
  test.setTimeout(240000);
  const errors:string[]=[];
  page.on("pageerror",e=>errors.push(e.message));
  await loadGame(page,"&discipline=DH");
  const jump=await page.evaluate(async()=>{
    const api=(window as any).__ski,path="/src/game/race-line-driver.ts";
    const {raceLineControls}=await import(/* @vite-ignore */ path);
    api.start();api.freezeSimulation(true);
    const c=api.getCourse();
    let aloft=0,top:any=null;
    for(let i=0;i<20000;i++){
      const before=api.getState();
      if(before.phase==="finished"||before.crashCause)return {phase:before.phase,crashCause:before.crashCause};
      api.step(1,{...raceLineControls(before,c,before.gate),jump:before.z>740&&before.z<760});
      const s=api.getState();
      if(s.height>.05){aloft++;if(!top||s.height>top.height)top=s;}
      else if(s.height<=.005){
        // Down again after a flight that counts: a second on his skis more.
        if(aloft/120>.5){
          const down=api.getState();let up=0;
          for(let k=0;k<120;k++){const s=api.getState();api.step(1,{...raceLineControls(s,c,s.gate),jump:false});up=Math.max(up,api.getState().height);}
          const after=api.getState();
          return {flight:aloft/120,top:top.height,from:top.z,speed:Math.hypot(down.vx,down.vz),bounce:up,crashCause:after.crashCause,fallen:after.fallen,height:after.height,missed:after.missed,frame:top};
        }
        aloft=0;top=null;
      }
    }
  });
  await test.info().attach("jump",{body:JSON.stringify(jump,null,2),contentType:"application/json"});
  expect(jump?.flight,JSON.stringify(jump)).toBeGreaterThan(.5);
  // Landed on his legs, on the way, and not thrown up again.
  expect(jump!.crashCause).toBeUndefined();
  expect(jump!.fallen).toBe(0);
  expect(jump!.height).toBeLessThan(.02);
  expect(jump!.bounce).toBeLessThan(.3);
  expect(jump!.missed).toBe(0);
  await page.evaluate(frame=>(window as any).__ski.inspectScenery({...frame,t:0}),jump!.frame);
  await page.waitForTimeout(450);
  await page.screenshot({path:"test-results/wengen-natural-jump.png"});
  expect(errors).toEqual([]);
});

test.describe("Measured mobile controls (Chromium, NOT Safari)",()=>{
  test.use({hasTouch:true,isMobile:true,viewport:{width:390,height:844}});
  test("left and brake remain independently held and release on cancellation",async({page})=>{
    await loadGame(page);
    await page.locator("#play").tap();
    // The race waits while the fingers are placed. In real time, this skier without
    // orders falls at 9 s and the results cover the buttons 4 s later: a slow
    // machine then touched the results panel instead of the controls.
    await page.evaluate(()=>{
      const api=(window as any).__ski;
      api.step(1450,{steer:0,tuck:false,brake:false,jump:false});api.freezeSimulation(true);
    });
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
