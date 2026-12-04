import {test,expect} from "@playwright/test";

test("mobile-sized start TV retains next skier, staff and responsive lower-third",async({browser})=>{
  test.setTimeout(230000);
  const context=await browser.newContext({
    viewport:{width:390,height:844},deviceScaleFactor:2,
    isMobile:true,hasTouch:true,
  });
  const page=await context.newPage();
  const errors:string[]=[];
  page.on("pageerror",e=>errors.push(e.message));
  await page.goto("/?quality=low&racer=mobile&renderer=webgl2");
  await expect(page.locator("#loading")).toHaveCount(0,{timeout:90000});
  await page.locator("#play").tap();
  const state=await page.evaluate(()=>(window as any).__ski.getState());
  expect(state.athleteVariant).toBe("mobile");
  expect(state.worldCupStart.waitingRacers).toBeGreaterThanOrEqual(1);
  expect(state.worldCupStart.winterOutfits).toBeGreaterThanOrEqual(3);
  expect(state.worldCupStart.staticSkierModels).toBe(0);
  expect(state.worldCupStart.liveClocks).toBe(2);
  await expect(page.locator("#worldcup-tv-start-lowerthird")).toHaveClass(/active/);
  await page.screenshot({path:"test-results/worldcup-start-tv-mobile-390px.png"});
  await page.evaluate(()=>{
    const api=(window as any).__ski;
    api.start();api.freezeSimulation(true);
    api.step(492,{steer:0,tuck:false,brake:false,jump:false});
  });
  await expect(page.locator("#worldcup-tv-start-lowerthird")).toContainText("Dossard 41");
  await expect(page.locator(".timing")).toBeHidden();
  await expect(page.locator(".race-bottom")).toBeHidden();
  const steering = page.getByRole("button", {name: "Tourner à gauche"});
  await expect(steering).toBeVisible();
  await expect(page.locator("[data-touch=tuck]")).toBeVisible();
  const leftBox = (await steering.boundingBox())!;
  const captionBox = (await page.locator("#worldcup-tv-start-lowerthird").boundingBox())!;
  expect(leftBox.y + leftBox.height).toBeLessThan(captionBox.y);
  await expect(page.locator("#pause")).toBeVisible();
  const stage=await page.evaluate(()=>(window as any).__ski.getStartStageDiagnostics());
  for(const person of [stage.nextRacer,stage.physio]){
    const [x,y,depth]=person.actualHeadScreen;
    expect(person.visible).toBe(true);
    expect(depth).toBeGreaterThan(0);
    expect(x).toBeGreaterThan(8);
    expect(x).toBeLessThan(stage.canvas[0]-8);
    expect(y).toBeGreaterThan(12);
    expect(y).toBeLessThan(stage.canvas[1]-12);
  }
  expect(Math.abs(stage.nextRacer.actualHeadScreen[0]-stage.physio.actualHeadScreen[0]))
    .toBeGreaterThan(32);
  expect(stage.waitingSkis).toHaveLength(2);
  for(const ski of stage.waitingSkis)expect(ski.screen[1]).toBeLessThan(stage.canvas[1]-60);
  await page.screenshot({path:"test-results/worldcup-start-tv-mobile-physio.png"});
  await page.evaluate(()=>(window as any).__ski.step(520,
    {steer:0,tuck:false,brake:false,jump:false}));
  await expect(page.locator("#worldcup-tv-start-lowerthird")).toContainText("Au portillon");
  await expect(page.locator("[data-touch=left]")).toBeVisible();
  expect((await page.evaluate(()=>(window as any).__ski.getState()))
    .worldCupStart.animatedRacers).toBeGreaterThanOrEqual(1);
  expect(errors).toEqual([]);
  await context.close();
});
