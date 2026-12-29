import { test, expect } from "@playwright/test";
import { waitForGameFrame } from "./render-frame";

test.use({ viewport: { width: 1280, height: 720 } });

test("keyboard handover and training ski loads on real contact, flight and restart", async ({ page }, info) => {
  test.setTimeout(240000); // Allow software WebGL to draw the measured frames.
  const errors: string[] = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.addInitScript(() => localStorage.setItem("alpine-ski-pro:settings:v1",
    JSON.stringify({ edges: true, assist: "simulation", edge: "player", weather: "clear" })));
  await page.goto("/?renderer=webgl2&terrain=veneto&quality=low");
  await page.waitForFunction(() => (window as any).__ski, null, { timeout: 90000 });

  const steer = () => page.evaluate(() => (window as any).__ski.getControls().steer);
  await page.keyboard.down("ArrowLeft");
  expect(await steer()).toBe(1);
  await page.keyboard.down("ArrowRight");
  await page.keyboard.down("ArrowLeft"); // OS repeat must not steal control.
  expect(await steer()).toBe(-1);
  await page.keyboard.up("ArrowRight");
  expect(await steer()).toBe(1);
  await page.keyboard.up("ArrowLeft");
  expect(await steer()).toBe(0);

  const expected = await page.evaluate(() => {
    const api = (window as any).__ski;
    api.start(true, true);
    api.prepareAthleteTrial(176, 21);
    let left = 0, right = 0;
    for (let i = 0; i < 47; i++) {
      api.step(1, { steer: .79, tuck: false, brake: false, jump: false });
      if (i < 39) continue;
      const s = api.getState();
      left += s.normalForceRight;
      right += s.normalForceLeft;
    }
    return { left: Math.round(100 * left / (left + right)), newtons: Math.round((left + right) / 8) };
  });
  const panel = page.locator("#ski-loads");
  await expect(panel).toBeVisible({ timeout: 30000 });
  expect(expected.left).toBeLessThan(45);
  await expect(panel.locator("#load-left")).toHaveText(expected.left + " %");
  await expect(panel.locator("#load-right")).toHaveText((100 - expected.left) + " %");
  await expect(panel.locator("#load-total")).toHaveText(expected.newtons + " N");
  await expect(panel).toHaveAttribute("data-dominant", "right");
  await waitForGameFrame(page);
  const pose = await page.evaluate(() => (window as any).__ski.getAthletePose());
  console.log("Appuis", expected, "Écarts des chevilles en m", pose.leftAnkleTargetErrorM, pose.rightAnkleTargetErrorM);
  expect(Math.max(pose.leftAnkleTargetErrorM, pose.rightAnkleTargetErrorM)).toBeLessThan(.004);
  await page.screenshot({ path: info.outputPath("appuis.png") });

  await page.evaluate(() => {
    const api = (window as any).__ski;
    api.prepareAthleteTrial(540, 16, .7);
    api.step(8, { steer: 0, tuck: false, jump: false, brake: false });
  });
  await expect(panel.locator("#load-total")).toHaveText("EN VOL", { timeout: 30000 });
  await expect(panel.locator("#load-left")).toHaveText("—");
  await expect(panel.locator("#load-right")).toHaveText("—");
  await page.evaluate(() => {
    const api = (window as any).__ski;
    api.start(false, true);
    api.prepareAthleteTrial(176, 21);
    api.step(12, { steer: 1, tuck: false, jump: false, brake: false });
  });
  await waitForGameFrame(page);
  await expect(panel).toBeHidden();
  expect(errors).toEqual([]);
});
