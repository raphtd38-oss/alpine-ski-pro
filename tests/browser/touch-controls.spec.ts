import { expect, test } from "@playwright/test";

test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });

test("touch steering and braking survive independent releases and rotation", async ({ page, context }) => {
  await page.goto("/?quality=low&renderer=webgl2");
  await expect(page.locator("#loading")).toHaveCount(0, { timeout: 75000 });
  await page.locator("#play").tap();
  await page.evaluate(() => (window as any).__ski.step(1450,
    { steer: 0, tuck: false, brake: false, jump: false }));
  const session = await context.newCDPSession(page);
  type Contact = { id: number; x: number; y: number };
  async function contact(action: string, id: number, offset = 0): Promise<Contact> {
    const button = page.locator(`[data-touch="${action}"]`);
    await expect(button).toBeVisible();
    const box = (await button.boundingBox())!;
    return { id, x: box.x + box.width / 2 + offset, y: box.y + box.height / 2 };
  }
  const touch = (type: "touchStart" | "touchEnd" | "touchCancel", ...touchPoints: Contact[]) =>
    session.send("Input.dispatchTouchEvent", { type, touchPoints });
  const controls = () => page.evaluate(() => (window as any).__ski.getControls());

  for (const viewport of [{ width: 390, height: 844 }, { width: 844, height: 390 }]) {
    await page.setViewportSize(viewport);
    const left = await contact("left", 1), brake = await contact("brake", 2);
    if (viewport.width > viewport.height) {
      const right = await contact("right", 3);
      expect(right.x).toBeLessThan(viewport.width / 2);
      expect(brake.x).toBeGreaterThan(viewport.width / 2);
    }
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
