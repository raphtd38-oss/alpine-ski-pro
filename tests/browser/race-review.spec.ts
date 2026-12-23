import { test, expect } from "@playwright/test";

test("reviewing sectors and the saved record never submits the race twice", async ({page}) => {
  test.setTimeout(300_000);
  const errors: string[] = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.setViewportSize({width: 1024, height: 720});
  const saveKey = "alpine-ski-pro:gs-measured:v2:finish-v4";
  await page.goto("/?discipline=GS&quality=low&renderer=webgl2");
  await expect(page.locator("#loading")).toHaveCount(0, {timeout: 120_000});

  // Keep the real fixed-step race and DOM. Rendering every frame of a 3D
  // finish celebration while testing the controls overwhelms software WebGL.
  const result = await page.evaluate(() => {
    const api = (window as any).__ski;
    api.getApp().autoRender = false;
    api.start(false, true);
    return api.auditDescent(120).result;
  });
  expect(result.valid).toBe(true);
  await expect(page.locator("#again")).toBeFocused({timeout: 60_000});
  const getSave = () => page.evaluate(key => localStorage.getItem(key), saveKey);
  const save = await getSave();
  expect(JSON.parse(save!)).toMatchObject({
    completed: 1, xp: 150,
    records: { GS: [{ time: result.time, configuration: {
      setup: { length: 1.93, radius: 30, flex: 100, edgeAngle: 87 },
      weather: "clear", pace: "calm",
    } }] },
  });

  await page.locator(".result-sectors summary").click();
  await expect(page.locator("[data-sector]")).toHaveCount(result.splits.length + 1);
  await page.locator('[data-sector="1"]').click();
  await expect(page.locator("#replay-source")).toContainText("VOTRE MANCHE");
  const position = () => page.evaluate(() => (window as any).__ski.getState().replayTime);
  expect(await position()).toBeGreaterThanOrEqual(result.splits[0]);
  await page.locator("#replay-sector").selectOption({index: 4});
  expect(await position()).toBeGreaterThanOrEqual(result.splits[2]);
  await page.locator("#replay-exit").click();
  await expect(page.locator("#again")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.locator("#menu")).toBeVisible();
  expect(await getSave()).toBe(save);

  await page.reload();
  await expect(page.locator("#loading")).toHaveCount(0, {timeout:120_000});
  await page.evaluate(() => { (window as any).__ski.getApp().autoRender = false; });
  await page.locator('[data-nav="leaderboard"]').click();
  await page.locator("#watch-best").click();
  await expect(page.locator("#replay-source")).toContainText("RECORD PERSONNEL");
  await page.locator("#replay-sector").selectOption({index: 3});
  expect(await position()).toBeGreaterThanOrEqual(result.splits[1]);
  await page.keyboard.press("Escape");
  await expect(page.locator("#continue")).toBeFocused();
  const stopped = await position();
  await page.keyboard.press("Tab");
  expect(await position()).toBe(stopped);
  await page.keyboard.press("Escape");
  await page.locator("#replay-seek").evaluate((el: HTMLInputElement) => {
    el.value = "1000";
    el.dispatchEvent(new Event("input"));
  });
  await expect(page.getByRole("dialog", {name: "Vos records"})).toBeVisible();
  expect(await getSave()).toBe(save);
  expect(errors).toEqual([]);
});
