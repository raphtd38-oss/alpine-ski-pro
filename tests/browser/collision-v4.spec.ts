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
  // The body slides until suit friction and air drag stop it (physical slide,
  // docs/JALON5_COLLISIONS.md), at most 30 s.
  for(let i=0;i<30&&(await read()).phase!=="finished";i++)await step(120);
  await waitForGameFrame(page);
  expect((await read()).phase).toBe("finished");
  expect((await read()).crashCause).toBe("banner");
  expect((await read()).competitionTime).toBeLessThan((await read()).time);
  await page.screenshot({path:info.outputPath("05-retired.png")});
});

// These fixtures seed contact/flight conditions; all motion is the real 120 Hz
// game solver, not inspectScenery() or a fabricated crash frame.
for(const cause of ["pole","edge","landing","boundary"] as const){
  test(`real WebGL ${cause} fall, slide and retirement`,async({page},info)=>{
    // Caught by a net, he may slide on for half a minute of race before he lies
    // still, and the machine that draws it has no graphics card.
    test.setTimeout(300000);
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
    for(let i=0;i<30&&(await read()).phase!=="finished";i++)await step(120);
    await waitForGameFrame(page);
    const final=await read();
    expect(final.phase).toBe("finished");expect(final.crashCause).toBe(cause);
    expect(final.fallen).toBeGreaterThan(0);expect(Math.hypot(final.vx,final.vz)).toBeLessThan(.6);
    expect(final.competitionTime).toBeLessThan(final.time);
    await page.screenshot({path:info.outputPath("05-retired.png")});
    expect(errors).toEqual([]);
  });
}

// Milestone 5 with the milestone 4 criterion: a fallen athlete keeps every
// joint within its anatomical range and no limb goes through the body, the
// skis or the snow, from the impact until the body stops.
test("fallen athlete stays within anatomical ranges and on the snow for every fall cause",async({page})=>{
  test.setTimeout(300000);
  const errors:string[]=[];page.on("pageerror",e=>errors.push(e.message));
  await page.goto("/?quality=low&renderer=webgl2");
  await expect(page.locator("#loading")).toHaveCount(0,{timeout:120000});
  await page.locator("#play").click();
  for(const cause of ["banner","pole","edge","landing","boundary"] as const){
    const audit=await page.evaluate(c=>{const a=(window as any).__ski;a.start();a.freezeSimulation(true);return a.auditCrash(c,120*30,3);},cause);
    expect(audit.cause).toBe(cause);
    expect(audit.phase,`${cause}: the body stops and the race ends`).toBe("finished");
    // One drawing every three ticks for as long as he moves. That was over five
    // seconds after every fall while the nets were walls he slid along; the one
    // on an edge now ends in a net that holds him (docs/FILETS_SOUPLES.md).
    const last=audit.track.at(-1);
    expect(audit.samples,`${cause}: every drawing until the end`).toBe(Math.round(last.t*120/3)+1);
    expect(last.t,`${cause}: a fall worth looking at`).toBeGreaterThan(2);
    expect(last.v,`${cause}: he has stopped`).toBeLessThan(1);
    for(const [measure,[low,high]] of Object.entries(audit.ranges as Record<string,[number,number]>)) {
      expect(audit.min[measure].value,`${cause}: ${measure} at z ${audit.min[measure].z.toFixed(0)} m`).toBeGreaterThanOrEqual(low);
      expect(audit.max[measure].value,`${cause}: ${measure} at z ${audit.max[measure].z.toFixed(0)} m`).toBeLessThanOrEqual(high);
    }
    for(const clearance of ["snowClearance","skiClearance","bodyClearance","poleClearance","poleHeight"])
      expect(audit.min[clearance].value,`${cause}: ${clearance} at z ${audit.min[clearance].z.toFixed(0)} m`).toBeGreaterThanOrEqual(0);
    expect(audit.violations,cause).toEqual([]);
  }
  expect(errors).toEqual([]);
});

// The same in every discipline, 60 drawings per second, whatever ends the run
// there (a slalom has no banners), and after two seconds on the skis ("glide").
// That last fall goes on from the posture drawn before it: seen from the
// pelvis, no joint jumps from one drawing to the next.
for(const discipline of ["SG","SL","GS","DH"] as const)
  test(`fallen athlete stays whole in ${discipline}`,async({page})=>{
    test.setTimeout(300000);
    const errors:string[]=[];page.on("pageerror",e=>errors.push(e.message));
    await page.goto(`/?quality=low&renderer=webgl2&discipline=${discipline}`);
    await expect(page.locator("#loading")).toHaveCount(0,{timeout:120000});
    await page.locator("#play").click();
    for(const fall of ["banner","pole","edge","landing","boundary","glide"] as const){
      const audit=await page.evaluate(c=>{const a=(window as any).__ski;a.start();a.freezeSimulation(true);
        return c==="glide"?a.auditCrash("edge",120*30,2,2):a.auditCrash(c,120*30,2);},fall);
      expect(audit.course).toBe(discipline);
      expect(audit.cause,`${fall}: the athlete falls`).toBeTruthy();
      expect(audit.samples).toBeGreaterThan(150);
      expect(audit.violations,fall).toEqual([]);
      if(fall!=="glide")continue;
      expect(audit.crashAt).toBeGreaterThanOrEqual(2);
      expect(audit.jump.m,`${audit.jump.joint} at ${audit.jump.t.toFixed(2)} s`).toBeLessThan(.15);
    }
    expect(errors).toEqual([]);
  });

// On the steep slalom slope a body can slide for more than 25 s. The player
// does not wait for it: the result opens 4 s after the fall, over the slide.
test("the result opens four seconds after a fall, over the slide",async({page})=>{
  const errors:string[]=[];page.on("pageerror",e=>errors.push(e.message));
  await page.goto("/?quality=low&renderer=webgl2&discipline=SL");
  await expect(page.locator("#loading")).toHaveCount(0,{timeout:120000});
  await page.locator("#play").click();
  await page.evaluate(()=>{const a=(window as any).__ski;a.start();a.freezeSimulation(true);a.prepareCrashScenario("edge");});
  const read=()=>page.evaluate(()=>(window as any).__ski.getState());
  const step=(n:number)=>page.evaluate(n=>(window as any).__ski.step(n,{steer:0,tuck:false,brake:false,jump:false}),n);
  await step(3*120);await waitForGameFrame(page);
  expect((await read()).crashCause).toBe("edge");
  await expect(page.locator("#again")).toHaveCount(0);
  await step(120+12);await waitForGameFrame(page);
  await expect(page.locator("#again")).toBeVisible();
  await expect(page.getByText("ABANDON · CHUTE (DNF)")).toBeVisible();
  const before=await read();
  expect(before.phase).toBe("racing");expect(Math.hypot(before.vx,before.vz)).toBeGreaterThan(.6);
  // In the running game, the body slides on and the pause menu does not cover
  // the result.
  await page.evaluate(()=>(window as any).__ski.freezeSimulation(false));
  await page.keyboard.press("Escape");
  await expect.poll(async()=>(await read()).z).toBeGreaterThan(before.z);
  await expect(page.locator("#again")).toBeVisible();
  await page.locator("#replay").click();
  await expect(page.locator("#replay-controls")).toBeVisible();
  expect(errors).toEqual([]);
});
