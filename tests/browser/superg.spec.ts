import { waitForGameFrame } from "./render-frame";
import { test, expect } from "@playwright/test";

test("World-Cup-style Super-G start house, four-pole flags and terrain crest", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/?quality=low&renderer=webgl2");
  await expect(page.locator("#loading")).toHaveCount(0, { timeout: 45000 });
  // Super-G is the sole selectable discipline and opens by default.
  const setup = await page.evaluate(() => (window as any).__ski.getState());
  expect(setup.course).toBe("SG");
  const cortina = await page.evaluate(() => (window as any).__ski.getCourse());
  expect(cortina.name).toContain("Cortina");
  expect(cortina.length).toBe(2105);
  expect(cortina.gates).toHaveLength(42);
  expect(setup.startHouse).toBe(true);
  expect(setup.blueBorderDye).toBe(true);
  expect(setup.sprayedBlueDye).toBe(true);
  expect(setup.athleteBones).toBe(83);
  expect(setup.athleteVariant).toBe("HM08");
  expect(setup.athleteHasAttachedSkis).toBe(true);
  expect(setup.athleteTexturedSurfaces).toBeGreaterThanOrEqual(2);
  const model=await page.evaluate(()=>(window as any).__ski.athleteModelDetails());
  expect(model.equipment).toEqual({skis:2,poles:2,boots:2,bindings:2});
  expect(setup.timingWands).toBe(1);
  expect(setup.pairedGatePoles).toBe(84);
  expect(setup.gateFlagCount).toBe(84);
  expect(setup.visibleGateCount).toBeGreaterThanOrEqual(4);
  expect(setup.visibleGateCount).toBeLessThan(12);
  await page.screenshot({ path: "test-results/superg-start-house.png" });

  await page.locator("#play").click();
  // Reset and freeze in one page task: rendering delays cannot advance GO
  // before the first pole plant screenshot on slow SwiftShader machines.
  await page.evaluate(() => {
    const api = (window as any).__ski;
    api.start();
    api.freezeSimulation(true);
  });
  await page.screenshot({ path: "test-results/superg-in-start-house.png" });
  const firstPush = await page.evaluate(() => {
    const api = (window as any).__ski;
    const neutral = { steer: 0, tuck: false, brake: false, jump: false };
    // First actual pole stroke occurs just AFTER the 1200-tick, 10s TV prestart.
    api.step(1201, neutral);
    api.step(15, neutral);
    return api.getState();
  });
  expect(firstPush.startLaunchTime).toBeGreaterThan(0);
  expect(firstPush.startLaunchTime).toBeLessThan(0.40);
  await waitForGameFrame(page);
  await page.screenshot({ path: "test-results/superg-FIRST-pole-push.png" });
  const state = await page.evaluate(() => {
    const api = (window as any).__ski;
    const neutral = { steer: 0, tuck: false, brake: false, jump: false };
    api.step(215, neutral);
    return api.getState();
  });
  expect(state.course).toBe("SG");
  expect(state.phase).toBe("racing");
  expect(state.vz).toBeGreaterThan(2);
  expect(state.startGateOpened).toBe(true);
  expect(state.startGateImpulseTime).not.toBeNull();
  expect(state.startGateDegrees).toBeGreaterThanOrEqual(20);
  await waitForGameFrame(page);
  expect((await page.evaluate(() => (window as any).__ski.getState())).timingWandAngle)
    .toBeGreaterThan(10);
  await page.screenshot({ path: "test-results/superg-start-push.png" });
  // The opening gates now require steering. Use the same race-line
  // inputs as the full-course test, not the old no-input Schuss shortcut.
  const crest = await page.evaluate(async () => {
    const api = (window as any).__ski;
    const modulePath = "/src/game/race-line-driver.ts";
    const { raceLineControls } = await import(/* @vite-ignore */ modulePath);
    const course = api.getCourse();
    let maxHeight = 0, takeoffs = 0;
    for (let i = 0; i < 6500; i++) {
      const state = api.getState();
      const control = raceLineControls(state, course, state.gate);
      api.step(1, state.z > 240 && state.z < 355
        ? { ...control, tuck: true, brake: false } : control);
      const next = api.getState();
      maxHeight = Math.max(maxHeight, next.height);
      if (next.lastTakeoffZ > 100) takeoffs++;
      if (next.z > 285 && next.height > 0.055) break;
    }
    return { ...api.getState(), maxHeight, takeoffs };
  });
  expect(crest.z).toBeGreaterThan(285);
  expect(crest.takeoffs, JSON.stringify({z:crest.z,x:crest.x,vz:crest.vz,phase:crest.phase,missed:crest.missed,fallen:crest.fallen})).toBeGreaterThan(0);
  expect(crest.maxHeight).toBeGreaterThan(0.05);
  await page.waitForTimeout(200);
  await page.screenshot({ path: "test-results/superg-airborne.png" });
  const clearance = await page.evaluate(
    () => (window as any).__ski.getState().cameraTerrainClearance,
  );
  expect(clearance).toBeGreaterThan(1.65);

  // Check the last turn and show the blue-dyed sides before the photo-finish.
  const finalApproach = await page.evaluate(async () => {
    const api = (window as any).__ski;
    const modulePath = "/src/game/race-line-driver.ts";
    const { raceLineControls } = await import(/* @vite-ignore */ modulePath);
    for (let i = 0; i < 28000; i++) {
      const st = api.getState(), c = api.getCourse();
      if (st.z > c.length - 14) break;
      api.step(1, raceLineControls(st, c, st.gate));
    }
    return api.getState();
  });
  expect(finalApproach.z, JSON.stringify(finalApproach)).toBeGreaterThan(2000);
  await page.waitForTimeout(60);
  await page.screenshot({ path: "test-results/superg-last-turn.png" });

  // Verify that the entire Super-G reaches the finish photoelectric beam.
  const finish = await page.evaluate(async () => {
    const api = (window as any).__ski;
    const modulePath = "/src/game/race-line-driver.ts";
    const { raceLineControls } = await import(/* @vite-ignore */ modulePath);
    for (let i = 0; i < 28000; i++) {
      const st = api.getState(), c = api.getCourse();
      if (st.phase === "finished") break;
      api.step(1, raceLineControls(st, c, st.gate));
    }
    return api.getState();
  });
  expect(finish.phase).toBe("finished");
  expect(finish.gate).toBe(42);
  expect(finish.missed).toBe(0);
  expect(finish.crashCause, JSON.stringify(finish)).toBeUndefined();
  expect(finish.finishBeamTime).not.toBeNull();
  expect(["hand","body"]).toContain(finish.finishBeamTriggeredBy);
  await page.evaluate(() => (window as any).__ski.freezeSimulation(false));
  await page.waitForFunction(
    () => (window as any).__ski.getState().celebrationTime > 0.45,
    {}, { timeout: 15000 },
  );
  const runout = await page.evaluate(() => (window as any).__ski.getState());
  expect(runout.z).toBeGreaterThan(finish.z + 1);
  expect(runout.finishBeamTime).toBe(finish.finishBeamTime);
  expect(runout.vz).toBeLessThan(finish.vz);
  await page.screenshot({ path: "test-results/superg-finish-reach.png" });
  await page.waitForFunction(() => (window as any).__ski.getState().celebrationTime > 2.5);
  await page.screenshot({ path: "test-results/v4-finish-braking.png" });
  await page.waitForFunction(() => (window as any).__ski.getState().finishStoppedFor > .7,{}, {timeout:14000});
  const stopped=await page.evaluate(() => (window as any).__ski.getState());
  expect(Math.hypot(stopped.vx,stopped.vz)).toBeLessThan(1.2);
  expect(stopped.finishBeamTime).toBe(finish.finishBeamTime);
  expect(stopped.finishRank).toBe(1);
  await page.screenshot({path:"test-results/v4-finish-leader-reaction.png"});
  await expect(page.locator("#modal")).toBeVisible({ timeout: 15000 });
  // Preserve the SG records and replay workflow after removing other courses.
  if (finish.missed === 0) {
    const records = await page.evaluate(() =>
      JSON.parse(localStorage.getItem("alpine-ski-pro:cortina-2026:profil-v1:finish-v4") ?? "null")?.records?.SG ?? []);
    expect(records.length).toBeGreaterThan(0);
  }
  await page.locator("#replay").click();
  await expect(page.locator("#replay-controls")).toBeVisible();
  await page.locator('[data-replay-speed="0.5"]').click();
  expect(await page.evaluate(() => (window as any).__ski.getState().replaySpeed)).toBe(0.5);
  await page.locator("#replay-seek").evaluate((el: HTMLInputElement) => {
    el.value = "300";
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
  expect(await page.evaluate(() => (window as any).__ski.getState().replayTime))
    .toBeGreaterThan(1);
  expect(errors).toEqual([]);
});
