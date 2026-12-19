import { test, expect } from "@playwright/test";

test.use({ hasTouch: true, isMobile: true, viewport: { width: 844, height: 390 } });

for (const discipline of ["SL", "SG"] as const) {
  const route =
    "/?discipline=" +
    discipline +
    "&quality=low&renderer=webgl2&physics=off" +
    (discipline === "SG" ? "&terrain=veneto" : "");

  test(
    discipline + " changes direction on the new press, even before the old key or finger lifts",
    async ({ page }) => {
      await page.goto(route);
      await expect(page.locator("#loading")).toHaveCount(0, { timeout: 75000 });
      await page.evaluate(() => {
        const game = (window as any).__ski;
        game.start(false, true);
        game.prepareAthleteTrial(170, 12.5);
      });
      await expect(page.locator("#pilot-assist-label")).toHaveText("");
      const controls = () => page.evaluate(() => (window as any).__ski.getControls());

      await page.keyboard.down("ArrowLeft");
      expect((await controls()).steer).toBe(1);
      await page.keyboard.down("ArrowRight");
      expect((await controls()).steer).toBe(-1);
      await page.keyboard.down("ArrowLeft"); // OS key repeat, not a new press
      expect((await controls()).steer).toBe(-1);
      await page.keyboard.up("ArrowRight");
      expect((await controls()).steer).toBe(1);
      await page.keyboard.down("d");
      await page.keyboard.up("ArrowLeft");
      expect((await controls()).steer).toBe(-1);
      await page.keyboard.up("d");
      expect((await controls()).steer).toBe(0);

      const session = await page.context().newCDPSession(page);
      async function point(name: string, id: number) {
        const key = page.locator('[data-touch="' + name + '"]');
        await expect(key).toBeVisible();
        const box = (await key.boundingBox())!;
        return { id, x: box.x + box.width / 2, y: box.y + box.height / 2 };
      }
      const left = await point("left", 1),
        right = await point("right", 2),
        brake = await point("brake", 3);
      const touch = (type: "touchStart" | "touchEnd" | "touchCancel", ...touchPoints: (typeof left)[]) =>
        session.send("Input.dispatchTouchEvent", { type, touchPoints });
      await touch("touchStart", right);
      await touch("touchStart", right, left);
      expect((await controls()).steer).toBe(1);
      await touch("touchStart", right, left, brake);
      expect(await controls()).toMatchObject({ steer: 1, brake: true });
      await touch("touchEnd", left);
      expect(await controls()).toMatchObject({ steer: -1, brake: true });
      await touch("touchCancel");
      expect(await controls()).toMatchObject({ steer: 0, brake: false });
    },
  );

  test(discipline + " applies the same steering ramp at 24, 30, 60, 120 and 144 Hz", async ({ page }) => {
    await page.goto(route);
    await expect(page.locator("#loading")).toHaveCount(0, { timeout: 75000 });
    const samples = await page.evaluate(async () => {
      const api = (window as any).__ski;
      const url = performance
        .getEntriesByType("resource")
        .find((r) => r.name.includes("/deps/playcanvas.js"))!.name;
      const pc = (await import(url)) as typeof import("playcanvas");
      const app = pc.Application.getApplication()!;
      const press = (code: string, down: boolean) =>
        document.body.dispatchEvent(new KeyboardEvent(down ? "keydown" : "keyup", { code, bubbles: true }));
      // All transitions land on common frame boundaries. Fire the real update loop,
      // including the keyboard and shaper, instead of passing controls to api.step.
      return [24, 30, 60, 120, 144].map((hz) => {
        api.start(false, true);
        api.prepareAthleteTrial(170, 12.5);
        api.freezeSimulation(false);
        const readings = [];
        for (const code of ["ArrowLeft", "ArrowRight", "ArrowLeft"]) {
          press(code, true);
          for (let frame = 0; frame < hz / 3; frame++) app.fire("update", 1 / hz);
          press(code, false);
          const { x, z, vx, vz, edge, crashCause } = api.getState();
          readings.push({ x, z, vx, vz, edge, crashCause });
        }
        api.freezeSimulation(true);
        return readings;
      });
    });
    const ends = samples.map((r) => r[2]);
    expect(ends[0].z).toBeGreaterThan(178);
    expect(samples[0].map((s) => Math.sign(s.edge))).toEqual([1, -1, 1]);
    for (const sample of samples) {
      for (const s of sample) expect(s.crashCause).toBeUndefined();
      expect(sample).toEqual(samples[0]);
    }
  });

  test(discipline + " keeps a 17 ms tap between frames without adding a second turn", async ({ page }) => {
    await page.goto(route);
    await expect(page.locator("#loading")).toHaveCount(0, { timeout: 75000 });
    const result = await page.evaluate(async () => {
      const api = (window as any).__ski;
      const url = performance
        .getEntriesByType("resource")
        .find((r) => r.name.includes("/deps/playcanvas.js"))!.name;
      const pc = (await import(url)) as typeof import("playcanvas");
      const app = pc.Application.getApplication()!;
      function run(mode: "neutral" | "held" | "tap" | "restart") {
        const start = () => {
          api.start(false, true);
          api.prepareAthleteTrial(170, 12.5);
          api.freezeSimulation(false);
        };
        start();
        const direction = (type: string, age: number) => {
          const e = new KeyboardEvent(type, { code: "ArrowLeft", bubbles: true });
          Object.defineProperty(e, "timeStamp", { value: performance.now() - age });
          document.body.dispatchEvent(e);
        };
        if (mode !== "neutral") {
          direction("keydown", 17);
          if (mode === "held") app.fire("update", 2 / 120);
          direction("keyup", 0);
          if (mode === "restart") start();
        }
        // Reading the HUD must not consume input. Compare a 30 Hz frame
        // against two ticks on the key and two ticks off it.
        api.getControls();
        app.fire("update", mode === "held" ? 2 / 120 : 4 / 120);
        for (let i = 0; i < 5; i++) app.fire("update", 1 / 30);
        api.freezeSimulation(true);
        const { x, z, vx, vz, edge } = api.getState();
        return { x, z, vx, vz, edge };
      }
      return { neutral: run("neutral"), held: run("held"), tap: run("tap"), restart: run("restart") };
    });
    expect(result.held).not.toEqual(result.neutral);
    expect(result.tap).toEqual(result.held);
    expect(result.restart).toEqual(result.neutral);
  });
}
