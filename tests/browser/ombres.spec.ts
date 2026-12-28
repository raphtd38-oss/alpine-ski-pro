import { expect, test, type Page } from "@playwright/test";

/* The shadows on the snow (docs/OMBRES.md). */

test.use({ viewport: { width: 960, height: 540 } });

/** Pictures that a surface may read on any graphics card: one more, and it is not drawn at all. The software
 * renderer of the tests allows 32 and would not say a word. */
const MOST = 16;

/** Opens the game and takes the racer down to 90 m; his legs, his shadow and the snow then stand still. */
async function stand(page: Page, query: string, weather: string) {
  await page.addInitScript(w => {
    localStorage.setItem("alpine-ski-pro:settings:v1", JSON.stringify({ weather: w }));
    const programs: [WebGL2RenderingContext, WebGLProgram][] = (window as any).programs = [], link = WebGL2RenderingContext.prototype.linkProgram;
    WebGL2RenderingContext.prototype.linkProgram = function (program) { programs.push([this, program]); link.call(this, program); };
  }, weather);
  await page.goto(`/?renderer=webgl2&terrain=veneto&${query}`);
  await expect(page.locator("#loading")).toHaveCount(0, { timeout: 100000 });
  await page.evaluate(async () => {
    const api = (window as any).__ski, path = "/src/game/race-line-driver.ts", { raceLineControls } = await import(/* @vite-ignore */ path), course = api.getCourse();
    api.start(false, true); api.freezeSimulation(true);
    for (let i = 0; i < 9000 && api.getState().z < 90; i++) { const s = api.getState(); api.step(1, raceLineControls(s, course, s.gate)); }
    for (let i = 0; i < 4; i++) await new Promise(done => requestAnimationFrame(done));
  });
}
/** Light of the snow in the picture, over what it would be without the shade of the racer: where the sun throws the
 * shadow of his chest, or the darkest tenth of the snow around his boots if there is no sun; and a few steps away. */
const shade = (page: Page, sunny: boolean) => page.evaluate(async sunny => {
  const url = performance.getEntriesByType("resource").find(r => r.name.includes("/deps/playcanvas.js"))!.name, pc = await import(/* @vite-ignore */ url) as typeof import("playcanvas"), app = pc.Application.getApplication()!;
  const path = "/src/game/course.ts", { terrainHeight } = await import(/* @vite-ignore */ path), api = (window as any).__ski, course = api.getCourse();
  const bone = (name: string) => app.root.findByName("Skier")!.findByName(name)!.getPosition().clone(), snow = (x: number, z: number) => new pc.Vec3(x, terrainHeight(x, z, course), z);
  const [left, right, chest] = ["mountL", "mountR", "spine2"].map(bone), rays = app.root.findByName("Shadow of the racer")!.up.clone().mulScalar(-1);
  const p = sunny ? chest : left.clone().add(right).mulScalar(.5); while (sunny && p.y > terrainHeight(p.x, p.z, course)) p.add(rays.clone().mulScalar(.01));
  const dark = snow(p.x, p.z), around = sunny ? [dark] : Array.from({ length: 121 }, (_, i) => snow(p.x + .1 * (i % 11 - 5), p.z + .1 * (Math.floor(i / 11) - 5)));
  const lit = snow(dark.x - 4 * Math.sign(rays.x || 1), dark.z), eye = dark.clone().add(new pc.Vec3(-rays.z, 0, rays.x).normalize().mulScalar(3.4)); eye.y = Math.max(eye.y, terrainHeight(eye.x, eye.z, course)) + 2.2;
  api.viewLandscape({ x: eye.x, y: eye.y, z: eye.z, tx: (2 * dark.x + lit.x) / 3, ty: (2 * dark.y + lit.y) / 3, tz: (2 * dark.z + lit.z) / 3, fov: 58 });
  for (let i = 0; i < 3; i++) await new Promise(done => requestAnimationFrame(done));

  const canvas = app.graphicsDevice.canvas as HTMLCanvasElement, copy = document.createElement("canvas"); copy.width = 960; copy.height = 540;
  const to = copy.getContext("2d", { willReadFrequently: true })!, camera = (app.root.findByName("Camera") as import("playcanvas").Entity).camera!;
  const light = (at: import("playcanvas").Vec3) => {
    const p = camera.worldToScreen(at), k = 960 / app.graphicsDevice.clientRect.width, { data } = to.getImageData(Math.round(p.x * k) - 1, Math.round(p.y * k) - 1, 3, 3);
    let sum = 0; for (let i = 0; i < data.length; i += 4) sum += data[i + 1]; return sum / 9;
  };
  const seen: number[][] = [];
  for (const without of [false, true]) {
    // Set after the game has: the same picture, but that he shades nothing.
    const off = () => { for (const [name, value] of [["racerShadeWay", [0, 0, 0, 0]], ["racerSkyRound", [0, 0, 0, 1e9]], ["racerSkySkis[0]", new Float32Array(32).map((_, i) => i % 16 === 3 ? 1e9 : 1)]] as const) app.graphicsDevice.scope.resolve(name).setValue(value); };
    if (without) app.scene.on("prerender", off);
    // The picture can only be read until the end of its frame.
    await new Promise<void>(done => app.once("frameend", () => { to.drawImage(canvas, 0, 0, 960, 540); done(); }));
    app.scene.off("prerender", off);
    seen.push([lit, ...around].map(light));
  }
  api.viewLandscape(null);
  const [away, ...near] = seen[0].map((v, i) => v / seen[1][i]);
  return { under: near.sort((a, b) => a - b)[Math.floor(near.length / 10)], away, light: seen[1][0] };
}, sunny);
/** The most pictures that one of the programs reads. */
const pictures = (page: Page) => page.evaluate(() => Math.max(...((window as any).programs as [WebGL2RenderingContext, WebGLProgram][]).map(([gl, program]) => {
  const reads = new Set<number>([gl.SAMPLER_2D, gl.SAMPLER_3D, gl.SAMPLER_CUBE, gl.SAMPLER_2D_SHADOW, gl.SAMPLER_2D_ARRAY, gl.SAMPLER_2D_ARRAY_SHADOW, gl.SAMPLER_CUBE_SHADOW,
    gl.INT_SAMPLER_2D, gl.INT_SAMPLER_3D, gl.INT_SAMPLER_CUBE, gl.INT_SAMPLER_2D_ARRAY, gl.UNSIGNED_INT_SAMPLER_2D, gl.UNSIGNED_INT_SAMPLER_3D, gl.UNSIGNED_INT_SAMPLER_CUBE, gl.UNSIGNED_INT_SAMPLER_2D_ARRAY]);
  let count = 0;
  for (let i = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS) - 1; i >= 0; i--) { const u = gl.getActiveUniform(program, i)!; if (reads.has(u.type)) count += u.size; }
  return count;
})));

test("the racer throws his shadow on the snow at low quality too", async ({ page }) => {
  await stand(page, "quality=low&discipline=GS", "clear");
  const seen = await shade(page, true);
  expect(seen.light).toBeGreaterThan(150); expect(seen.under).toBeLessThan(.8); expect(seen.away).toBeGreaterThan(.98);
  expect(await pictures(page)).toBeLessThanOrEqual(MOST);
});

test("under clouds the snow is darker around his boots", async ({ page }) => {
  await stand(page, "quality=high&discipline=SG", "overcast");
  const seen = await shade(page, false);
  expect(seen.light).toBeGreaterThan(150); expect(seen.under).toBeLessThan(.95); expect(seen.away).toBeGreaterThan(.98);
  expect(await pictures(page)).toBeLessThanOrEqual(MOST);
});
