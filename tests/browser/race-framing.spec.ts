import { expect, test } from "@playwright/test";

test.use({ viewport: { width: 844, height: 390 }, hasTouch: true });

test("the live chase keeps the racer and gate in sight at 15 and 60 rendered frames per second", async ({ page }) => {
  await page.goto("/?quality=low&racer=mobile&renderer=webgl2");
  await expect(page.locator("#loading")).toHaveCount(0, { timeout: 100000 });
  await page.locator("#play").click();
  const samples = await page.evaluate(async () => {
    const api = (window as any).__ski;
    const moduleUrl = performance.getEntriesByType("resource").find(r => r.name.includes("/deps/playcanvas.js"))!.name;
    const pc = await import(moduleUrl) as typeof import("playcanvas");
    const terrain = await import(new URL("/src/game/course.ts", location.href).href) as typeof import("../../src/game/course");
    const app = pc.Application.getApplication()!;
    const camera = (app.root.findByName("Camera") as import("playcanvas").Entity).camera!;
    const athlete = app.root.findByName("Skier")!;
    const driverPath = "/src/game/race-line-driver.ts";
    const { raceLineControls } = await import(/* @vite-ignore */ driverPath);
    const course = api.getCourse() as import("../../src/game/types").Course;
    const project = (bone: string) => camera.worldToScreen(athlete.findByName(bone)!.getPosition());
    return [15, 60].map(hz => {
      api.start();
      api.freezeSimulation(true);
      // Ski the offset opening gates before comparing the same Schuss
      // approach at both render rates. Neutral now misses a gate.
      for (let i = 0; i < 4000; i++) {
        const s = api.getState();
        if (s.z >= 148) break;
        api.step(1, raceLineControls(s, course, s.gate));
      }
      const schuss = { steer: 0, tuck: true, brake: false, jump: false };
      app.fire("update", 1 / hz);
      for (let i = 0; i < .6 * hz; i++) {
        api.step(120 / hz, schuss);
        app.fire("update", 1 / hz);
      }
      // HM08 competitor rig (PR 93): the former "Head"/"LeftFoot"/"RightFoot"
      // bones of the removed 25-bone rig are now "head", "foot.L" and "foot.R".
      const head = project("head"), left = project("foot.L"), right = project("foot.R");
      const s = api.getState();
      const next = course.gates.find(g => g.z > s.z)!;
      const gate = camera.worldToScreen(new pc.Vec3(next.x, terrain.terrainHeight(next.x, next.z, course) + 1, next.z));
      const height = ((left.y + right.y) / 2 - head.y) / innerHeight;
      const timer = document.querySelector(".timing")!.getBoundingClientRect();
      const notice = document.querySelector("#toast")!.getBoundingClientRect();
      return { height, headY: head.y, feetY: Math.max(left.y, right.y),
        headX: head.x, clockRight: timer.right, noticeBottom: notice.bottom,
        gateX: gate.x, gateY: gate.y, gateDepth: gate.z, z: s.z, missed: s.missed, fallen: s.fallen, speed: Math.hypot(s.vx, s.vz) * 3.6 };
    });
  });
  for (const s of samples) {
    expect(s.z).toBeGreaterThan(157);
    expect(s.missed).toBe(0);
    expect(s.fallen).toBe(0);
    expect(s.speed).toBeGreaterThan(90);
    expect(s.height).toBeGreaterThan(.23);
    expect(s.height).toBeLessThan(.40);
    expect(s.headX).toBeGreaterThan(s.clockRight);
    expect(s.headY).toBeGreaterThan(s.noticeBottom);
    expect(s.feetY).toBeLessThan(390 * .86);
    expect(s.gateDepth).toBeGreaterThan(0);
    expect(s.gateX).toBeGreaterThan(844 * .15);
    expect(s.gateX).toBeLessThan(844 * .85);
    expect(s.gateY).toBeGreaterThan(s.noticeBottom);
    expect(s.gateY).toBeLessThan(390 * .84);
  }
  expect(samples[0].z).toBeCloseTo(samples[1].z, 6);
  expect(Math.abs(samples[0].height - samples[1].height)).toBeLessThan(.025);
});

test("seeking backwards restores the gate on approach and clears touch steering in replay", async ({ page }) => {
  await page.goto("/?quality=low&racer=mobile&renderer=webgl2&anatomie=1");
  await expect(page.locator("#loading")).toHaveCount(0, { timeout: 100000 });
  await page.locator("#athlete-inspection:not([open]) summary").click();
  await page.locator('[name="driver"]').check();
  await page.locator('[name="orbit"]').uncheck();
  await page.locator("#athlete-inspection summary").click();
  await page.locator("#play").click();
  const result = await page.evaluate(() => {
    const api = (window as any).__ski;
    api.start();
    api.freezeSimulation(true);
    api.step(36000, {steer: 0, tuck: false, brake: false, jump: false});
    api.freezeSimulation(false);
    const s = api.getState();
    return [s.gate, s.missed];
  });
  expect(result).toEqual([42, 0]);
  await page.locator("#replay").click();
  await expect(page.locator("#touch-controls")).toBeHidden();
  await page.locator("#replay-seek").fill("550");
  await expect(page.locator("#gates")).not.toHaveText("0 / 42");
  const cameraButton = page.getByRole("button", {name: "Changer de caméra"});
  for (const angle of ["Poursuite", "Rapprochée", "Subjective", "Télévision"]) {
    await cameraButton.tap();
    await expect(page.locator("#toast")).toHaveText(angle);
  }
  await page.locator("#replay-seek").fill("0");
  await expect(page.locator("#gates")).toHaveText("0 / 42");
  await expect(page.locator("#next-gate")).toContainText("PORTE 01");
  await expect(page.locator("#split")).toHaveText("REPLAY");
});
