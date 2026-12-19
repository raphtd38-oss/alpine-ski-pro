import { test, expect } from "@playwright/test";

test("manual edge changes on the measured Planai across both directions", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  // A fresh profile defaults to simulation (zero assistance).
  await page.goto("/?discipline=SL&quality=low&renderer=webgl2");
  await expect(page.locator("#loading")).toHaveCount(0, { timeout: 90000 });
  const result = await page.evaluate(() => {
    const api = (window as any).__ski;
    api.start(false, true);
    const trials = [];
    for (const z of [55, 170, 290, 380]) for (const speed of [8, 12.5]) for (const sign of [-1, 1]) {
      // Reset only the initial conditions. Simulate all inputs through the fixed game loop.
      api.prepareAthleteTrial(z, speed);
      const move = (n: number, steer: number) => api.step(n, { steer, tuck: false, brake: false, jump: false });
      move(35, 0);
      move(45, sign);
      const entry = sign * api.getState().edge;
      let ticks = 0;
      while (ticks < 72 && sign * api.getState().edge > 0) {
        move(1, -sign);
        ticks++;
      }
      move(72 - ticks, -sign);
      const end = api.getState();
      trials.push({ z, speed, sign, entry, ticks, exit: sign * end.edge, crash: end.crashCause });
    }
    return { site: api.getCourse().site, trials };
  });
  expect(result.site).toBe("planai");
  await expect(page.locator("#pilot-assist-label")).toHaveText("");
  for (const trial of result.trials) {
    const context = JSON.stringify(trial);
    expect(trial.entry, context).toBeGreaterThan(.1);
    expect(trial.ticks, context).toBeLessThanOrEqual(27); // 225 ms at 120 Hz
    expect(trial.exit, context).toBeLessThan(-.1);
    expect(trial.crash, context).toBeUndefined();
  }
  expect(errors).toEqual([]);
});
