import { test, expect } from "@playwright/test";

// Milestone 7: a whole Super-G, then the racer stopped before the screen. The
// gesture of every result is drawn by the real rig and audited like the
// descent (joint ranges, no limb through the body, the skis or the snow).
test("the racer reacts to the result after the finish, inside anatomical ranges", async ({ page }) => {
  test.setTimeout(300000);
  const errors: string[] = []; page.on("pageerror", e => errors.push(e.message));
  await page.goto("/?quality=low&renderer=webgl2");
  await expect(page.locator("#loading")).toHaveCount(0, { timeout: 120000 });
  await page.evaluate(async () => {
    const api = (window as any).__ski;
    api.start(true, true); api.freezeSimulation(true);
    api.auditDescent(4000);
  });
  await page.waitForFunction(() => (window as any).__ski.getState().finishRank > 0 || (window as any).__ski.getState().finishMood);
  await page.waitForTimeout(400);
  const stopped = await page.evaluate(() => {
    const api = (window as any).__ski, none = { steer: 0, tuck: false, brake: false, jump: false };
    for (let k = 0; k < 1800 && !(api.getState().finishStoppedFor > .7); k++) api.step(1, none);
    return api.getState();
  });
  expect(stopped.phase).toBe("finished");
  expect(stopped.finishStoppedFor).toBeGreaterThan(.7);
  for (const mood of ["leader", "satisfied", "disappointed", "training"]) {
    const audit = await page.evaluate(m => (window as any).__ski.auditFinish(m, 6), mood);
    expect(audit.samples).toBe(60);
    expect(audit.violations, mood).toEqual([]);
  }
  expect(errors).toEqual([]);
});
