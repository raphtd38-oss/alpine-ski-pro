#!/usr/bin/env node
/**
 * Rendering cost of a course at a few places, on the dev server:
 *   npm run dev                                   (in another terminal)
 *   node scripts/measure-render-cost.cjs [url] [SG|GS|SL|DH] [z,z,...] [quality]
 *
 * Prints draw calls, triangles and the CPU time of app.render(). The CPU time
 * does not depend on the GPU, so it can be compared on machines without one;
 * frames per second can only be judged on a real graphics card.
 */
const { chromium } = require("playwright");
const [base = "http://127.0.0.1:5173", discipline = "SG", places = "20,500,1300,2000", quality = "high"] = process.argv.slice(2);

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || undefined,
    args: ["--no-sandbox", "--enable-unsafe-swiftshader", "--disable-dev-shm-usage"],
  });
  try {
    const page = await browser.newPage({ viewport: { width: 160, height: 90 } });
    await page.goto(`${base}/?terrain=veneto&quality=${quality}&renderer=webgl2&discipline=${discipline}`);
    await page.locator("#loading").waitFor({ state: "detached", timeout: 120000 });
    await page.evaluate(() => { document.querySelector("#play").click(); const s = window.__ski; s.start(); s.freezeSimulation(true); });
    for (const z of places.split(",").map(Number)) {
      const cost = await page.evaluate(async z => {
        const { courseCenterX } = await import("/src/game/course.ts");
        const ski = window.__ski, course = ski.getCourse(), x = at => courseCenterX(at, course), app = ski.getApp();
        ski.inspectScenery({ t: 0, x: x(z), z, heading: Math.atan2(x(z + 3) - x(z - 3), 6), edge: 0, height: 0, tuck: 0, fallen: 0, gateCrashElapsed: -1 });
        await new Promise(r => setTimeout(r, 1500)); // camera and distance culling settle
        const gl = WebGL2RenderingContext.prototype, stock = {};
        let calls = 0, triangles = 0;
        for (const name of ["drawElements", "drawArrays", "drawElementsInstanced"]) {
          stock[name] = gl[name];
          gl[name] = function (...a) { calls++; if (name !== "drawArrays") triangles += a[1] * (a[4] ?? 1) / 3; return stock[name].apply(this, a); };
        }
        app.autoRender = false;
        app.render();
        Object.assign(gl, stock);
        const times = [];
        for (let k = 0; k < 14; k++) {
          await new Promise(r => setTimeout(r, 120));
          const start = performance.now(); app.render(); times.push(performance.now() - start);
        }
        app.autoRender = true;
        times.sort((a, b) => a - b);
        return { calls, triangles: Math.round(triangles), cpuMs: +times[4].toFixed(1) };
      }, z);
      console.log(`${discipline} z=${z} m`, JSON.stringify(cost));
    }
  } finally { await browser.close(); }
})().catch(error => { console.error(error.message); process.exit(1); });
