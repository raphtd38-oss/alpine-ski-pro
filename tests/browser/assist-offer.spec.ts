import { test, expect } from "@playwright/test";

test("a run lost without assistance offers to start again with help", async ({ page }) => {
  test.setTimeout(240000);
  const errors: string[] = []; page.on("pageerror", e => errors.push(e.message));
  await page.goto("/?quality=low&renderer=webgl2");
  await expect(page.locator("#loading")).toHaveCount(0, { timeout: 120000 });
  // Straight down, hands off: the Super-G is lost at the first turns.
  await page.evaluate(() => {
    const api = (window as any).__ski;
    api.start(false, true); api.freezeSimulation(true);
    for (let k = 0; k < 60 * 120 && api.getState().phase !== "finished"; k += 60) api.step(60, { steer: 0, tuck: true, brake: false, jump: false });
  });
  const help = page.locator("#restart-help");
  await expect(help).toBeVisible({ timeout: 60000 });
  await expect(page.locator(".result-help")).toContainText("Intermédiaire");
  // Enter after a fall starts another run; it never switches the help on.
  await expect(page.locator("#again")).toBeFocused();
  await help.click();
  await expect(page.locator("#pilot-assist-label")).toContainText("Intermédiaire");
  await expect(help).toHaveCount(0);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("alpine-ski-pro:settings:v1")!).assist)).toBe("intermediate");
  expect(errors).toEqual([]);
});
