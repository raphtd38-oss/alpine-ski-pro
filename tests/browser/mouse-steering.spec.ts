import { test, expect } from "@playwright/test";

// Setting « Direction : Souris » (docs/DIRECTION_SOURIS.md): the pointer's
// offset from the middle of the screen steers; a key held still wins.
test("steers with the mouse when the setting asks for it, keys still win", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript(() => localStorage.setItem("alpine-ski-pro:settings:v1", JSON.stringify({ steering: "mouse", quality: "low" })));
  await page.goto("/?quality=low");
  await expect(page.locator("#loading")).toHaveCount(0, { timeout: 120000 });
  await expect(page.locator(".race-keys").first()).toContainText("souris");
  const size = page.viewportSize()!;
  const steer = () => page.evaluate(() => (window as any).__ski.getControls().steer as number);
  await page.mouse.move(size.width * .2, size.height / 2);
  expect(await steer()).toBeGreaterThan(.5);
  await page.mouse.move(size.width * .8, size.height / 2);
  expect(await steer()).toBeLessThan(-.5);
  await page.mouse.move(size.width / 2, size.height / 2);
  expect(await steer()).toBe(0);
  await page.mouse.move(size.width * .2, size.height / 2);
  await page.keyboard.down("KeyD");
  expect(await steer()).toBeLessThan(0);
  await page.keyboard.up("KeyD");
  expect(errors).toEqual([]);
});

test("ignores the mouse with the default keyboard setting, until the setting is changed", async ({ page }) => {
  await page.goto("/?quality=low");
  await expect(page.locator("#loading")).toHaveCount(0, { timeout: 120000 });
  const size = page.viewportSize()!;
  const steer = () => page.evaluate(() => (window as any).__ski.getControls().steer as number);
  await page.mouse.move(size.width * .1, size.height / 2);
  expect(await steer()).toBe(0);
  await page.locator('[data-nav="settings"]').click();
  await page.locator("#steering").selectOption("mouse");
  await page.locator("#apply").click();
  await expect(page.locator(".race-keys").first()).toContainText("souris");
  await page.mouse.move(size.width * .1, size.height / 2);
  expect(await steer()).toBeGreaterThan(.5);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("alpine-ski-pro:settings:v1")!).steering)).toBe("mouse");
});
