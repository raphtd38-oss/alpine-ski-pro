import { expect, test, type Page } from "@playwright/test";

/* The snow that moves and the light on it (docs/NEIGE_PROJETEE.md). */

test.use({ viewport: { width: 960, height: 540 } });

async function open(page: Page, query: string, weather = "clear") {
  await page.addInitScript(w => localStorage.setItem("alpine-ski-pro:settings:v1", JSON.stringify({ weather: w })), weather);
  await page.goto(`/?quality=medium&renderer=webgl2&${query}`);
  await expect(page.locator("#loading")).toHaveCount(0, { timeout: 100000 });
}
/** Starts a run without its film and takes the racer down to `z` metres. */
const down = (page: Page, z: number) => page.evaluate(async z => {
  const api = (window as any).__ski, path = "/src/game/race-line-driver.ts", { raceLineControls } = await import(/* @vite-ignore */ path), course = api.getCourse();
  api.start(false, true); api.freezeSimulation(true);
  for (let i = 0; i < 9000 && api.getState().z < z; i++) { const s = api.getState(); api.step(1, raceLineControls(s, course, s.gate)); }
  return api.getState().z as number;
}, z);
const flakes = (page: Page) => page.evaluate(() => (window as any).__ski.getRenderMetrics().flakes as number);
const pictures = (page: Page, n: number) => page.evaluate(n => new Promise<void>(done => { const next = () => n-- > 0 ? requestAnimationFrame(next) : done(); next(); }), n);
/** Light of the pictures of the piste, 0 to 255: under half of its pixels, and nine in ten. */
const light = (page: Page) => page.evaluate(async () => {
  const { app } = await (async () => {
    const url = performance.getEntriesByType("resource").find(r => r.name.includes("/deps/playcanvas.js"))!.name, pc = await import(url) as typeof import("playcanvas");
    return { app: pc.Application.getApplication()! };
  })();
  const canvas = app.graphicsDevice.canvas as HTMLCanvasElement, copy = document.createElement("canvas"); copy.width = 480; copy.height = 270;
  const to = copy.getContext("2d")!; app.once("frameend", () => to.drawImage(canvas, 0, 0, 480, 270)); app.render();
  await new Promise<void>(done => requestAnimationFrame(() => requestAnimationFrame(() => done())));
  const { data } = to.getImageData(0, 150, 480, 120), v: number[] = []; for (let i = 0; i < data.length; i += 4) v.push(data[i + 1]); v.sort((a, b) => a - b);
  return { half: v[v.length >> 1], most: v[Math.floor(.9 * v.length)] };
});

test("a skid throws snow that a pause holds and a new run clears", async ({ page }) => {
  await open(page, "discipline=GS&terrain=veneto");
  expect(await down(page, 90)).toBeGreaterThan(89);
  await page.keyboard.down("ArrowLeft"); await page.keyboard.down("ArrowDown");
  await page.evaluate(() => (window as any).__ski.freezeSimulation(false));
  await expect.poll(() => flakes(page), { timeout: 60000, intervals: [100] }).toBeGreaterThan(60);
  await page.evaluate(() => (window as any).__ski.freezeSimulation(true)); await pictures(page, 2);
  const held = await flakes(page); expect(held).toBeGreaterThan(30);
  await pictures(page, 8); expect(await flakes(page)).toBe(held);
  await page.keyboard.up("ArrowLeft"); await page.keyboard.up("ArrowDown");
  await page.evaluate(() => { (window as any).__ski.start(false, true); (window as any).__ski.freezeSimulation(true); }); await pictures(page, 2);
  expect(await flakes(page)).toBe(0);
});

test("the sun alone lights the slalom piste by day, and its relief shows", async ({ page }) => {
  await open(page, "discipline=SL&terrain=veneto");
  await down(page, 60); await pictures(page, 3);
  const seen = await light(page), { lights } = await page.evaluate(() => (window as any).__ski.getRenderMetrics());
  expect(lights.total).toBeGreaterThan(0); expect(lights.active).toBe(0);
  expect(seen.half).toBeGreaterThan(185); expect(seen.half).toBeLessThan(230); expect(seen.most).toBeLessThan(242);
});

test("snow falls around the camera in the weather that has some", async ({ page }) => {
  await open(page, "discipline=GS&terrain=veneto", "snow");
  await down(page, 60); await pictures(page, 3);
  const falling = await page.evaluate(async () => {
    const url = performance.getEntriesByType("resource").find(r => r.name.includes("/deps/playcanvas.js"))!.name, pc = await import(url) as typeof import("playcanvas");
    const entity = pc.Application.getApplication()!.root.findByName("Falling snow") as import("playcanvas").Entity | null;
    return entity ? entity.render!.meshInstances[0].mesh!.primitive[0].count / 6 : -1;
  });
  expect(falling).toBeGreaterThan(200);
});
