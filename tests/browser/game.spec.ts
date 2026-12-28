import { test, expect } from "@playwright/test";
test("renders the Super-G, responds to keys, pauses, restarts and changes suit", async ({
  page,
}) => {
  const errors: string[] = [];
  const audioResponses: { url: string; status: number; type: string }[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("response", (response) => {
    if (new URL(response.url()).pathname.includes("/audio/")) {
      audioResponses.push({ url: response.url(), status: response.status(),
        type: response.headers()["content-type"] ?? "" });
    }
  });
  await page.goto("/?quality=low");
  await expect(page.locator("#loading")).toHaveCount(0, { timeout: 45000 });
  const athlete = await page.evaluate(() => (window as any).__ski.getState());
  // Each ski, its heel piece, its brake and its pedal move on their own.
  expect(athlete.athleteBones).toBe(47);
  expect(athlete.athleteVariant).toBe("MHR");
  expect(athlete.athleteHasAttachedSkis).toBe(true);
  const model=await page.evaluate(()=>(window as any).__ski.athleteModelDetails());
  expect(model.equipment).toEqual({skis:2,poles:2,boots:2,bindings:2});
  expect(athlete.flexiblePoleTips).toBe(84);
  expect(athlete.course).toBe("SG");
  await expect(page.locator("#course-name")).toContainText("Cortina");
  await expect(page.locator("#course-length")).toContainText("2105");
  await expect(page.locator("#course-drop")).toContainText("635");
  await expect(page.locator('[data-nav="courses"]')).toHaveCount(0);
  expect(athlete.pressure).toBe(1);
  expect(athlete.skid).toBe(0);
  await expect(page.locator("h1")).toContainText("VOTRE");
  await page.screenshot({ path: "test-results/menu.png" });
  await page.locator("#play").click();
  await expect(page.locator("#hud")).toBeVisible();
  // The dedicated TV scenarios exercise the ten-second countdown. Advance its
  // real fixed steps here so the keyboard test has the same run-up on a software GPU.
  await page.evaluate(() => {
    const game = (window as any).__ski;
    if (game.getState().phase === "countdown") {
      game.step(1200, { steer: 0, tuck: false, brake: false, jump: false });
    }
  });
  // A 200 HTML fallback from Vite must not hide missing production audio.
  await expect.poll(() => audioResponses.length).toBeGreaterThanOrEqual(6);
  await page.waitForFunction(
    () => (window as any).__ski.getState().z > 4,
    {},
    { timeout: 45000 },
  );
  const before = await page.evaluate(() => (window as any).__ski.getState());
  expect(before.z).toBeGreaterThan(3);
  await page.keyboard.down("KeyD");
  await page.waitForFunction(
    () => (window as any).__ski.getState().edge < -0.5,
    {},
    { timeout: 15000 },
  );
  // Read with the key held: once released, the edge is back to flat in 0.3 s,
  // less than a slow machine takes to answer.
  const after = await page.evaluate(() => (window as any).__ski.getState());
  await page.keyboard.up("KeyD");
  expect(after.heading).toBeLessThan(before.heading);
  expect(after.edge).toBeLessThan(0);
  await page.waitForFunction(
    () => (window as any).__ski.getState().z > 8,
    {}, { timeout: 45000 },
  );
  expect((await page.evaluate(() => (window as any).__ski.getState())).startArchVisible)
    .toBe(false);
  await page.screenshot({ path: "test-results/racing.png" });
  await page.keyboard.press("Escape");
  await expect(page.locator("#modal")).toBeVisible();
  const t = await page.evaluate(() => (window as any).__ski.getState().time);
  await page.waitForTimeout(350);
  expect(await page.evaluate(() => (window as any).__ski.getState().time)).toBe(
    t,
  );
  await page.locator("#continue").click();
  await page.keyboard.press("KeyR");
  expect(
    (await page.evaluate(() => (window as any).__ski.getState())).phase,
  ).toBe("countdown");
  await page.keyboard.press("Escape");
  await page.locator("#home").click();
  await page.locator('[data-nav="gear"]').click();
  await page.locator('[data-color="#eb552d"]').click();
  await page.locator("#play").click();
  await page.waitForTimeout(600);
  expect(errors).toEqual([]);
  expect(audioResponses.filter(r => r.status !== 200 || !r.type.startsWith("audio/")))
    .toEqual([]);
});
test("training mode has a guide and regular racing can toggle its dashed trajectory with G", async ({ page }) => {
  await page.goto("/?quality=low");
  await expect(page.locator("#loading")).toHaveCount(0, { timeout: 45000 });
  expect(await page.evaluate(() => (window as any).__ski.getState().guideActive)).toBe(false);
  await page.locator("#train").click();
  expect(await page.evaluate(() => (window as any).__ski.getState().guideActive)).toBe(true);
  await page.keyboard.press("Escape");
  await page.locator("#home").click();
  expect(await page.evaluate(() => (window as any).__ski.getState().guideActive)).toBe(false);
  await page.locator("#play").click();
  // Competitive runs start without a painted advisory line.
  expect(await page.evaluate(() => (window as any).__ski.getState().guideActive)).toBe(false);
  await page.locator("#pause").click();
  await page.getByLabel("Trajectoire pointillée").check();
  await page.locator("#continue").click();
  expect(await page.evaluate(() => (window as any).__ski.getState().guideActive)).toBe(true);
  await page.keyboard.press("r");
  expect(await page.evaluate(() => (window as any).__ski.getState().guideActive)).toBe(true);
  await page.keyboard.press("g");
  expect(await page.evaluate(() => (window as any).__ski.getState().guideActive)).toBe(false);
  await page.keyboard.press("g");
  expect(await page.evaluate(() => (window as any).__ski.getState().guideActive)).toBe(true);
  await page.keyboard.press("g");
  expect(await page.evaluate(() => (window as any).__ski.getState().guideActive)).toBe(false);
});
