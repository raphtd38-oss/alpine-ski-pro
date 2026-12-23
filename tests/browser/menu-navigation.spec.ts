import { test, expect } from "@playwright/test";

test.describe("touch event menu", () => {
  test.use({ hasTouch: true, viewport: { width: 512, height: 320 } });

  test("both start buttons stay clear of navigation when rotating a phone", async ({ page }) => {
    await page.goto("/?discipline=SG&quality=low&renderer=webgl2");
    await expect(page.locator("#loading")).toHaveCount(0, { timeout: 120_000 });
    await page.evaluate(async () => {
      (window as any).__ski.getApp().autoRender = false;
      await document.fonts.ready;
    });
    for (const [width, height] of [[512, 320], [320, 568], [844, 390], [568, 320]]) {
      await page.setViewportSize({ width, height });
      for (const id of ["#play", "#train"]) {
        const button = page.locator(id);
        await expect(button).toBeInViewport({ ratio: 1 });
        await button.tap({ trial: true, timeout: 5000 });
      }
    }
    await page.locator("#train").tap();
    await expect(page.locator("#split")).toContainText("Entraînement");
  });
});

test("keyboard controls stay in the dialog and return to the event menu", async ({ page }) => {
  await page.setViewportSize({ width: 920, height: 640 });
  await page.addInitScript(() => {
    localStorage.setItem("alpine-ski-pro:settings:v1", JSON.stringify({
      setups: { SG: { length: 2.16, radius: 48.5, flex: 95, edgeAngle: 87 } },
    }));
  });
  await page.goto("/?discipline=SG&quality=low&renderer=webgl2");
  await expect(page.locator("#loading")).toHaveCount(0, { timeout: 120000 });
  // This checks the DOM and real input handlers. Repainting the entire mountain
  // between Tab presses stalls keyboard events on software WebGL.
  await page.evaluate(() => { (window as any).__ski.getApp().autoRender = false; });
  await expect(page.locator("#course-ski")).toHaveText("216 cm");
  await expect(page.locator("#course-radius")).toHaveText("48,5");
  await expect(page.locator("#event-equipment")).toHaveText("Super-G 216");

  const records = page.locator('[data-nav="leaderboard"]');
  await records.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog", { name: "Vos records" })).toBeVisible();
  await expect(page.locator(".close")).toBeFocused();
  for (const key of ["Tab", "Shift+Tab", "Shift+Tab", "Tab"]) {
    await page.keyboard.press(key);
    expect(await page.evaluate(() => !!document.activeElement?.closest("#header,#menu,#hud,#replay-controls"))).toBe(false);
  }
  await page.keyboard.press("Escape");
  await expect(records).toBeFocused();
  await expect(page.locator('[data-nav="play"]')).toHaveClass(/active/);
  const career = page.locator('[data-nav="career"]');
  await career.focus();
  await page.keyboard.press("Space");
  await page.locator("#skier-name").focus();
  await page.keyboard.press("Escape");
  await expect(career).toBeFocused();
  await expect(page.locator("#menu")).toBeVisible();
  await page.locator("#train").focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("#hud")).toBeVisible();
  await expect(page.locator("#split")).toContainText("Entraînement");
  await page.keyboard.press("Escape");
  await expect(page.locator("#continue")).toBeFocused();
  await page.keyboard.press("Space");
  await expect(page.locator("#modal")).toBeHidden();
});
