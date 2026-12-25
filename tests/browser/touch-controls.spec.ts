import { expect, test, type Page } from "@playwright/test";

test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });

test.beforeEach(async ({ page }) => {
  await page.goto("/?quality=low&renderer=webgl2");
  await expect(page.locator("#loading")).toHaveCount(0, { timeout: 75000 });
  await page.locator("#play").tap();
});

async function touchDriver(page: Page) {
  const session = await page.context().newCDPSession(page);
  type Contact = { id: number; x: number; y: number };
  async function contact(action: string, id: number, offset = 0): Promise<Contact> {
    const button = page.locator(`[data-touch="${action}"]`);
    await expect(button).toBeVisible();
    const box = (await button.boundingBox())!;
    return { id, x: box.x + box.width / 2 + offset, y: box.y + box.height / 2 };
  }
  const touch = (type: "touchStart" | "touchEnd" | "touchCancel", ...touchPoints: Contact[]) =>
    session.send("Input.dispatchTouchEvent", { type, touchPoints });
  return { contact, touch };
}

test("touch steering and braking survive independent releases and rotation", async ({ page }) => {
  await page.evaluate(() => {
    const game = (window as any).__ski;
    // Keep real touch events and layout updates live while holding race position
    // constant. Slow renderers would otherwise coast into a gate and trigger DNF
    // while Playwright measures or rotates the viewport.
    game.freezeSimulation(true);
    game.step(1450, { steer: 0, tuck: false, brake: false, jump: false });
    if (game.getState().phase !== "racing") throw Error("Touch test must start during the race");
  });
  const { contact, touch } = await touchDriver(page);
  const controls = () => page.evaluate(() => (window as any).__ski.getControls());

  for (const viewport of [{ width: 390, height: 844 }, { width: 844, height: 390 }]) {
    await page.setViewportSize(viewport);
    const left = await contact("left", 1), brake = await contact("brake", 2);
    const right = await contact("right", 3), tuck = await contact("tuck", 4);
    expect(right.x).toBeLessThan(viewport.width / 2);
    expect(tuck.x).toBeGreaterThan(viewport.width / 2);
    expect(brake.x).toBeGreaterThan(tuck.x);
    await touch("touchStart", left);
    await touch("touchStart", left, brake);
    expect(await controls()).toMatchObject({ steer: 1, brake: true });
    await touch("touchEnd", brake);
    expect(await controls()).toMatchObject({ steer: 1, brake: false });
    await touch("touchStart", left, brake);
    await touch("touchEnd", left);
    expect(await controls()).toMatchObject({ steer: 0, brake: true });
    await touch("touchEnd");
    expect(await controls()).toMatchObject({ steer: 0, brake: false });
  }

  const right = await contact("right", 3, -8), secondRight = await contact("right", 4, 8);
  const left = await contact("left", 5);
  await touch("touchStart", right, secondRight);
  await touch("touchEnd", right);
  expect(await controls()).toMatchObject({ steer: -1 });
  await touch("touchStart", secondRight, left);
  expect(await controls()).toMatchObject({ steer: 0 });
  await touch("touchEnd", left);
  expect(await controls()).toMatchObject({ steer: -1 });
  await touch("touchCancel");
  expect(await controls()).toMatchObject({ steer: 0, brake: false });
});

test("holding Schuss tucks the racer and matches keyboard speed on the same descent", async ({ page }) => {
  const { contact, touch } = await touchDriver(page);
  const tuck = await contact("tuck", 1), left = await contact("left", 2);
  const reset = async () => {
    const start = await page.evaluate(async () => {
      const game = (window as any).__ski;
      const driverPath = "/src/game/race-line-driver.ts";
      const { raceLineControls } = await import(/* @vite-ignore */ driverPath);
      game.start();
      game.freezeSimulation(true);
      const course = game.getCourse();
      // Put each input method at the same clean, grounded Schuss entry
      // after the opening gates, not 15 seconds into a missed-gate run.
      for (let i = 0; i < 4000; i++) {
        const s = game.getState();
        if (s.z >= 148) break;
        game.step(1, raceLineControls(s, course, s.gate));
      }
      const { z, missed, height } = game.getState();
      return { z, missed, height };
    });
    expect(start.z).toBeGreaterThanOrEqual(148);
    expect(start).toMatchObject({ missed: 0, height: 0 });
  };
  const descend = () => page.evaluate(() => {
    const game = (window as any).__ski;
    // 1.5 s. Crouching costs 1 or 2 cm at first, and the air measured on racers
    // slows them half as much as it did in the game: the tuck is worth 3 cm
    // after .7 s and half a metre after 1.5 s (docs/VITESSE_REELLE.md).
    game.step(180, game.getControls());
    const { vx, vz, z, missed, height } = game.getState();
    return { speedKmh: Math.hypot(vx, vz) * 3.6, distanceZ: z, missed, height };
  });
  const visualTuck = () => page.evaluate(() => (window as any).__ski.getAthletePose().tuck);

  await reset();
  const coasting = await descend();
  await reset();
  await expect(page.locator('[data-touch="tuck"]')).toBeVisible();
  await touch("touchStart", tuck);
  expect(await page.evaluate(() => (window as any).__ski.getControls().tuck)).toBe(true);
  const tucked = await descend();
  // Both runs stay in the race and on the snow: no takeoff, which the game
  // counts from 2 cm of clearance (dynamics.ts, lastTakeoffZ). The measured
  // Cortina roll at z 158-166 (convex, radius about 185 m, 120 km/h along the
  // slope) leaves a passive skier almost unloaded: 11 N on one ski before
  // milestone 3, 6 mm of clearance for 70 ms after it. An exact zero at this
  // tick is not a physical requirement.
  expect(tucked.missed).toBe(0);
  expect(coasting.missed).toBe(0);
  expect(tucked.height).toBeLessThan(0.02);
  expect(coasting.height).toBeLessThan(0.02);
  expect(tucked.speedKmh).toBeGreaterThan(coasting.speedKmh);
  expect(tucked.distanceZ).toBeGreaterThan(coasting.distanceZ);
  await expect.poll(visualTuck, { timeout: 15000 }).toBeGreaterThan(0.80);
  const heldPose = await visualTuck();
  await touch("touchStart", tuck, left);
  expect(await page.evaluate(() => (window as any).__ski.getControls())).toMatchObject({ steer: 1, tuck: true });
  await touch("touchEnd", tuck);
  expect(await page.evaluate(() => (window as any).__ski.getControls())).toMatchObject({ steer: 1, tuck: false });
  await touch("touchEnd");
  // Since PR 93 the rendered posture is the physical trunk joint, not an
  // input-driven blend, so a frozen simulation cannot change it. Advance
  // 0.3 s of physics with the released controls before reading the pose.
  await page.evaluate(() => { const game = (window as any).__ski; game.step(36, game.getControls()); });
  await expect.poll(visualTuck, { timeout: 15000 }).toBeLessThan(heldPose - 0.1);

  await reset();
  await page.keyboard.down("ArrowUp");
  const keyboard = await descend();
  await page.keyboard.up("ArrowUp");
  expect(tucked.speedKmh).toBeCloseTo(keyboard.speedKmh, 5);
  expect(tucked.distanceZ).toBeCloseTo(keyboard.distanceZ, 5);
});
