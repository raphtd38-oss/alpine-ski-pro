import {test,expect} from "@playwright/test";

test("real World Cup start paddock stages television cameras, people and live timer",async({page})=>{
  test.setTimeout(230000);
  const errors:string[]=[];
  page.on("pageerror",e=>errors.push(e.message));
  await page.goto("/?quality=low&racer=mobile&renderer=webgl2");
  await expect(page.locator("#loading")).toHaveCount(0,{timeout:90000});
  await page.locator("#play").click();
  await page.evaluate(()=>{
    const api=(window as any).__ski;
    api.start();api.freezeSimulation(true);
    api.step(10,{steer:0,tuck:false,brake:false,jump:false});
  });
  await page.waitForTimeout(350);
  const state=await page.evaluate(()=>(window as any).__ski.getState());
  const compound=state.worldCupStart;
  expect(compound).toBeTruthy();
  expect(compound.widthM).toBeGreaterThan(7);
  expect(compound.widthM).toBeLessThan(9);
  expect(compound.depthM).toBeGreaterThan(4);
  expect(compound.depthM).toBeLessThan(5);
  expect(compound.waitingRacers).toBeGreaterThanOrEqual(1);
  expect(compound.coaches).toBeGreaterThanOrEqual(1);
  expect(compound.officials).toBeGreaterThanOrEqual(1);
  expect(compound.liveClocks).toBe(2);
  expect(compound.animatedRacers).toBeGreaterThanOrEqual(1);
  expect(compound.animatedCoaches).toBeGreaterThanOrEqual(1);
  // This is the REAL GLB, not the former capsule-based mannequins.
  expect(compound.realCoaches).toBeGreaterThanOrEqual(2);
  expect(compound.realOfficials).toBeGreaterThanOrEqual(1);
  expect(compound.staffMocapClips).toBeGreaterThanOrEqual(13);
  // Static unrigged AssetSmith statue must not appear in live ski scene.
  expect(compound.staticSkierModels).toBe(0);
  // The real humans must wear joint-following ski kit, not a tinted suit.
  expect(compound.winterOutfits).toBeGreaterThanOrEqual(3);
  expect(state.timingWands).toBe(1);
  expect(state.startGateOpened).toBe(false);
  const tv=page.locator("#worldcup-tv-start-lowerthird");
  await expect(tv).toHaveClass(/active/);
  await expect(tv).toContainText("Cabine de départ");
  await page.screenshot({path:"test-results/worldcup-start-tv-establishing.png"});
  const opening=await page.evaluate(()=>(window as any).__ski.getStartStageDiagnostics());
  console.info("[TV_STAGE_QA:establishing]",JSON.stringify(opening));
  await page.evaluate(()=>(window as any).__ski.step(300,
    {steer:0,tuck:false,brake:false,jump:false}));
  await page.waitForTimeout(400);
  await expect(tv).toContainText("Dossard 41 · Échauffement");
  await page.screenshot({path:"test-results/worldcup-start-tv-athletes-queue.png"});
  const queue=await page.evaluate(()=>(window as any).__ski.getStartStageDiagnostics());
  expect(queue.physio.visible).toBe(true);
  expect(queue.physio.actualHead[2]).toBeLessThan(queue.nextRacer.actualHead[2]-.65);
  // Cross a loop boundary of the actual walk clip. The head and feet must
  // advance along the rear aisle instead of jumping back to the first step.
  await page.evaluate(()=>(window as any).__ski.step(120,
    {steer:0,tuck:false,brake:false,jump:false}));
  await page.waitForFunction(x=>(window as any).__ski.getStartStageDiagnostics()
    .physio.actualHead[0]>x+.5,queue.physio.actualHead[0]);
  const passage=await page.evaluate(()=>(window as any).__ski.getStartStageDiagnostics());
  console.info("[TV_STAGE_QA:athletes-queue]",JSON.stringify(passage));
  expect(opening.waitingPelvisY-passage.waitingPelvisY).toBeGreaterThan(.05);
  expect(opening.waitingSkis).toHaveLength(2);
  for(const [index,ski] of opening.waitingSkis.entries()){
    for(const frame of [queue,passage]){
      const observed=frame.waitingSkis[index];
      expect(Math.abs(observed.clearance)).toBeLessThan(.012);
      for(const axis of [0,1,2])
        expect(Math.abs(observed.position[axis]-ski.position[axis])).toBeLessThan(.001);
      expect(observed.screen[1]).toBeLessThan(frame.canvas[1]-38);
    }
  }
  expect(passage.physio.actualHead[0]-queue.physio.actualHead[0]).toBeLessThan(1.25);
  const [px,py,depth]=passage.physio.actualHeadScreen;
  expect(depth).toBeGreaterThan(0);
  expect(px).toBeGreaterThan(10);
  expect(px).toBeLessThan(passage.canvas[0]-10);
  expect(py).toBeGreaterThan(10);
  expect(py).toBeLessThan(passage.canvas[1]-10);
  await page.screenshot({path:"test-results/worldcup-start-tv-physio.png"});
  await page.evaluate(()=>(window as any).__ski.step(280,
    {steer:0,tuck:false,brake:false,jump:false}));
  await page.waitForTimeout(400);
  await expect(tv).toContainText("Les entraîneurs");
  await page.screenshot({path:"test-results/worldcup-start-tv-coach-encouragement.png"});
  const cast=await page.evaluate(
    ()=>(window as any).__ski.getStartStageDiagnostics());
  console.info("[TV_STAGE_QA:coach-encouragement]",JSON.stringify(cast));
  // Was the most important broken case: every coach rig animated at world
  // (0,0,0) despite having distinct parent positions. Assert REAL bones.
  const leader=cast.leadCoach.actualHead as number[];
  const colleague=cast.secondCoach.actualHead as number[];
  const onScreen=cast.leadCoach.actualHeadScreen as number[];
  expect(Math.abs(leader[0]+2.22)).toBeLessThan(.20);
  expect(Math.abs(colleague[0]+2.82)).toBeLessThan(.20);
  expect(Math.abs(leader[0]-colleague[0])).toBeGreaterThan(.4);
  expect(onScreen[2]).toBeGreaterThan(0);
  expect(onScreen[0]).toBeGreaterThan(40);
  expect(onScreen[0]).toBeLessThan(cast.canvas[0]-40);
  expect(onScreen[1]).toBeGreaterThan(30);
  expect(onScreen[1]).toBeLessThan(cast.canvas[1]-30);
  const cheer=await page.evaluate(()=>(window as any).__ski.getState().worldCupStart);
  expect(cheer.coachCue).toBe("encourage");
  expect(cheer.coachClip).toBe("Cheer");
  await page.evaluate(()=>(window as any).__ski.step(190,
    {steer:0,tuck:false,brake:false,jump:false}));
  await page.waitForTimeout(400);
  await expect(tv).toContainText("Chronométrage");
  await page.screenshot({path:"test-results/worldcup-start-tv-technical-timing.png"});
  console.info("[TV_STAGE_QA:technical-timing]",JSON.stringify(
    await page.evaluate(()=>(window as any).__ski.getStartStageDiagnostics())));
  await page.evaluate(()=>(window as any).__ski.step(120,
    {steer:0,tuck:false,brake:false,jump:false}));
  await page.waitForTimeout(400);
  await expect(tv).toContainText("Dossard 27 · Au portillon");
  await page.screenshot({path:"test-results/worldcup-start-tv-starter-closeup.png"});
  console.info("[TV_STAGE_QA:starter-closeup]",JSON.stringify(
    await page.evaluate(()=>(window as any).__ski.getStartStageDiagnostics())));
  // Inspect the actual 20-degree crossing during the launch shot (2.1 s after GO).
  const crossing = await page.evaluate(() => {
    const api = (window as any).__ski;
    const neutral = {steer:0,tuck:false,brake:false,jump:false};
    let before = api.getState();
    const ticks = Math.ceil((before.countdown + 2.1) * 120);
    for (let i=0; i<ticks; i++) {
      api.step(1, neutral);
      const after = api.getState();
      if (after.startGateOpened) {
        return {from:before.startGateDegrees, to:after.startGateDegrees,
          begin:before.startLaunchTime, end:after.startLaunchTime, impulse:after.startGateImpulseTime};
      }
      before = after;
    }
    throw new Error("The skier did not trigger the start wand during the launch shot");
  });
  expect(crossing.from).toBeLessThan(20);
  expect(crossing.to).toBeGreaterThanOrEqual(20);
  expect(crossing.impulse).toBeGreaterThanOrEqual(crossing.begin);
  expect(crossing.impulse).toBeLessThanOrEqual(crossing.end);
  await page.waitForTimeout(400);
  await expect(tv).toContainText("Dossard 27 · En piste");
  await page.screenshot({path:"test-results/worldcup-start-tv-launch.png"});
  const launched=await page.evaluate(()=>(window as any).__ski.getState());
  await expect(page.locator(".race-bottom")).toBeVisible();
  expect(launched.phase).toBe("racing");
  expect(launched.startGateOpened).toBe(true); // actual 20° wand triggered by this point
  expect(launched.startGateImpulseTime).not.toBeNull();
  expect((await page.evaluate(()=>(window as any).__ski.getStartStageDiagnostics())).physio.visible)
    .toBe(false);
  await page.evaluate(()=>(window as any).__ski.step(500,
    {steer:0,tuck:true,brake:false,jump:false}));
  await page.waitForTimeout(300);
  await expect(tv).not.toHaveClass(/active/);
  await expect(page.locator(".timing")).toBeVisible();
  const after=await page.evaluate(()=>(window as any).__ski.getState());
  expect(after.z).toBeGreaterThan(14);
  expect(errors).toEqual([]);
});
