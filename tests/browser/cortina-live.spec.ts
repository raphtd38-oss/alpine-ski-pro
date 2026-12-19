import { test, expect } from "@playwright/test";

test.use({ viewport: { width: 1160, height: 640 } });
test("Cortina starts in the gate axis and hands straight over to the chase camera", async ({ page }, info) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/?discipline=SG&terrain=veneto&quality=low&renderer=webgl2&physics=off");
  await expect(page.locator("#loading")).toHaveCount(0, { timeout: 75000 });
  const data = await page.evaluate(() => {
    const api = (window as any).__ski;
    api.start(false, true);
    api.freezeSimulation(true);
    const s = api.getState();
    return [s.heading, s.skiYawLeft, s.skiYawRight, s.startGateOpened, api.getCourse().gates.length];
  });
  expect(data[0]).toBeLessThan(-0.6);
  expect(data.slice(1)).toEqual([data[0], data[0], false, 43]);
  let prev = 0;
  for (const [seconds, name] of [
    [0.25, "ready"],
    [2.8, "set"],
    [3.18, "thrust"],
    [3.58, "wand"],
    [4.9, "ramp"],
    [6.6, "course"],
  ] as const) {
    const tick = Math.round(seconds * 120);
    const s = await page.evaluate((n) => {
      const api = (window as any).__ski;
      api.step(n, { steer: 0, tuck: false, jump: false, brake: false });
      const s = api.getState();
      return { time: s.time, open: s.startGateOpened, v: Math.hypot(s.vx, s.vz) * 3.6 };
    }, tick - prev);
    prev = tick;
    await page.evaluate(
      () => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))),
    );
    await page.screenshot({ path: info.outputPath(name + ".jpg"), quality: 90 });
    const view = await page.evaluate(() => (window as any).__ski.getStartStageDiagnostics());
    if (seconds < 3.2) {
      const badge = await page.locator("#countdown").boundingBox();
      expect(badge).toBeTruthy();
      expect(view.helmet[1]).toBeGreaterThan(badge!.y + badge!.height + 20);
      expect(Math.max(...view.poleTipGaps.map(Math.abs))).toBeLessThan(0.05);
      expect(s.time).toBe(0);
      expect(s.open).toBe(false);
    }
    if (name === "course") expect(s.v).toBeGreaterThan(20);
    if (seconds > 3.5) {
      expect(s.open).toBe(true);
      expect(s.time).toBeGreaterThan(0);
    }
  }
  await page.keyboard.press("r");
  const next = await page.evaluate(() => (window as any).__ski.getState());
  expect(next.skipStartFilm).toBe(true);
  expect(next.countdown).toBeGreaterThan(0);
  expect(next.countdown).toBeLessThanOrEqual(3);
  expect(next.time).toBe(0);
  expect(errors).toEqual([]);
});
