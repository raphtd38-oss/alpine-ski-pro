import { expect, test } from "@playwright/test";

/**
 * The scene is drawn from near to far so that hidden trees and slopes are not
 * shaded for nothing (docs/COUT_IMAGE.md). The order may only change the cost:
 * the same frame, drawn in both orders, must give the same image.
 */
test.skip(process.env.VENETO_LIDAR !== "1", "Requires native Veneto terrain");
test("drawing from near to far gives the same image as grouping by material", async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 640, height: 360 });
  await page.goto("/?terrain=veneto&quality=medium&renderer=webgl2&racer=mobile&lighting=daylight");
  await expect(page.locator("#loading")).toHaveCount(0, { timeout: 120_000 });
  // The page hands its test access over as it takes the loading screen away, then
  // draws its first pictures: in software they take 8 to 10 s, more than 15 s on a CI
  // machine. A call waits for them; a wait with a limit of its own gave up.
  expect(await page.evaluate(() => !!(window as any).__ski)).toBe(true);
  const result = await page.evaluate(async () => {
    const api = (window as any).__ski, app = api.getApp();
    api.start(); api.freezeSimulation(true);
    const g = api.getCourse().gates[14];
    api.inspectScenery({ ...api.getState(), x: g.x, z: g.z, t: 0, heading: g.heading, edge: 0, height: 0, tuck: 0, fallen: 0 });
    for (let k = 0; k < 4; k++) await new Promise(r => requestAnimationFrame(r));
    const layers = ["World", "Cortina far relief"].map(name => app.scene.layers.getLayerByName(name));
    const shipped = layers.map(l => l.opaqueSortMode as number);
    const source = app.graphicsDevice.canvas as HTMLCanvasElement;
    const copy = document.createElement("canvas"); copy.width = source.width; copy.height = source.height;
    const context = copy.getContext("2d", { willReadFrequently: true })!;
    // Both images come from the same tick: nothing moves between them.
    const draw = (modes: number[]) => {
      layers.forEach((l, k) => { l.opaqueSortMode = modes[k]; });
      app.render();
      context.drawImage(source, 0, 0);
      return context.getImageData(0, 0, copy.width, copy.height).data;
    };
    const BY_MATERIAL = 2;
    const near = draw(shipped), grouped = draw([BY_MATERIAL, BY_MATERIAL]);
    draw(shipped);
    let changed = 0, bright = 0;
    for (let k = 0; k < near.length; k += 4) {
      if (Math.max(...[0, 1, 2].map(c => Math.abs(near[k + c] - grouped[k + c]))) > 8) changed++;
      if (near[k] > 60) bright++;
    }
    return { shipped, changed: changed / (near.length / 4), bright: bright / (near.length / 4) };
  });
  const FRONT_TO_BACK = 4;
  expect(result.shipped).toEqual([FRONT_TO_BACK, FRONT_TO_BACK]);
  expect(result.bright).toBeGreaterThan(.3); // the scene was really drawn
  // A few edge samples of foliage may differ where two surfaces meet.
  expect(result.changed).toBeLessThan(.002);
});
