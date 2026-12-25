import { expect, test } from "@playwright/test";

test.use({ viewport: { width: 1280, height: 720 } });

test("the chase shows the whole racer and the next gate, his helmet his hands and skis", async ({ page }) => {
  test.setTimeout(240000);
  await page.goto("/?quality=low&renderer=webgl2&discipline=SL");
  await expect(page.locator("#loading")).toHaveCount(0, { timeout: 150000 });
  await page.locator("#play").click();
  // The racer is taken to a turn of the course, then drawn at 60 pictures a second.
  await page.evaluate(async () => {
    const api = (window as any).__ski, { raceLineControls } = await import(/* @vite-ignore */ "/src/game/race-line-driver.ts" as string), url = performance.getEntriesByType("resource").find(r => r.name.includes("/deps/playcanvas.js"))!.name;
    const pc = await import(/* @vite-ignore */ url) as typeof import("playcanvas"), terrain = await import(/* @vite-ignore */ "/src/game/course.ts" as string) as typeof import("../../src/game/course"), app = pc.Application.getApplication()!;
    const course = api.getCourse() as import("../../src/game/types").Course, camera = app.root.findByName("Camera") as import("playcanvas").Entity, racer = app.root.findByName("Skier")!;
    api.start(false, true); api.freezeSimulation(true);
    for (let i = 0; i < 6000 && api.getState().z < 140; i++) api.step(1, raceLineControls(api.getState(), course, api.getState().gate));
    (window as any).__shot = (pictures: number) => {
      for (let i = 0; i < pictures; i++) { api.step(2, raceLineControls(api.getState(), course, api.getState().gate)); app.fire("update", 1 / 60); }
      const s = api.getState(), at = (bone: string) => { const p = camera.camera!.worldToScreen(racer.findByName(bone)!.getPosition()); return [p.x, p.y, p.z]; }, next = course.gates.find(g => g.z > s.z + 1)!;
      const gate = camera.camera!.worldToScreen(new pc.Vec3(next.x, terrain.terrainHeight(next.x, next.z, course) + 1, next.z)), head = racer.findByName("head")! as import("playcanvas").Entity, up = camera.up;
      return { head: at("head"), left: at("cuffL"), right: at("cuffR"), handL: at("handL"), handR: at("handR"), gate: [gate.x, gate.y, gate.z], shown: head.getLocalScale().x, room: head.getPosition().distance(camera.getPosition()),
        tilt: Math.abs(Math.asin(camera.right.y)) * 180 / Math.PI, up: up.y, panel: document.querySelector(".gate-info")!.getBoundingClientRect().toJSON() as { left: number; right: number; top: number } };
    };
  });
  type Shot = { head: number[]; left: number[]; right: number[]; handL: number[]; handR: number[]; gate: number[]; shown: number; room: number; tilt: number; up: number; panel: { left: number; right: number; top: number } };
  const shot = (pictures: number) => page.evaluate(n => (window as any).__shot(n), pictures) as Promise<Shot>;
  for (const s of [await shot(30), await shot(20), await shot(20)]) {
    expect(s.shown).toBe(1); expect(s.room).toBeGreaterThan(2.5); expect(s.tilt).toBeLessThan(6);
    for (const [x, y, z] of [s.head, s.left, s.right, s.gate]) { expect(z).toBeGreaterThan(0); expect(x).toBeGreaterThan(1280 * .2); expect(x).toBeLessThan(1280 * .8); expect(y).toBeGreaterThan(720 * .1); expect(y).toBeLessThan(720 * .9); }
    expect(s.head[1]).toBeLessThan(Math.min(s.left[1], s.right[1])); expect(s.gate[1]).toBeLessThan(Math.max(s.left[1], s.right[1]));
    // The lower middle of the picture is for his skis, not for the display.
    expect(s.panel.right).toBeLessThan(Math.min(s.left[0], s.right[0]) - 40);
  }
  await page.keyboard.press("KeyC"); await page.waitForTimeout(700); expect((await shot(5)).room).toBeLessThan(4);
  await page.keyboard.press("KeyC"); await page.waitForTimeout(700); const eyes = await shot(5);
  expect(eyes.shown).toBeLessThan(.01); expect(eyes.room).toBeLessThan(.3); expect(eyes.gate[2]).toBeGreaterThan(0);
  expect([eyes.handL, eyes.handR].some(([x, y, z]) => z > 0 && x > -100 && x < 1380 && y > 300 && y < 1000)).toBe(true);
  await page.keyboard.press("KeyC"); await page.waitForTimeout(700); expect((await shot(5)).shown).toBe(1);
});
