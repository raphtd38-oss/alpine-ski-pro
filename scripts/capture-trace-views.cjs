// Usage: node scripts/capture-trace-views.cjs <baseURL> <outDir> <SL|GS|SG|DH>
// Viewpoints: docs/tracage/views.json (see docs/tracage/README.md). ONLY=3,8 keeps views 3 and 8.
// Same viewpoints for both versions (from the piste axis), player camera and aerial.
const { chromium } = require("playwright");
const fs = require("fs");
const [base, out, D] = process.argv.slice(2);
const V = JSON.parse(fs.readFileSync(__dirname + "/../docs/tracage/views.json", "utf8"))[D];
fs.mkdirSync(out, { recursive: true });
const k = { SL: .45, GS: .8, SG: 1.2, DH: 1.5 }[D];
const L = V.L;
const views = [
  ["1-depart-joueur", { player: 14 }],
  ["2-depart-aerien", { cam: [-35 * k, 40 * k, -25 * k], camZ: 0, look: [0, 0, 0], lookZ: 90 * k }],
  ["3-milieu-joueur", { player: L * .5 }],
  ["4-milieu-aerien", { cam: [60 * k, 55 * k, 0], camZ: L * .5 - 70 * k, look: [0, 0, 0], lookZ: L * .5 + 30 * k }],
  ["5-arrivee-joueur", { player: L - 70 * k }],
  ["6-arrivee-aerien", { cam: [45 * k, 45 * k, 0], camZ: L - 190 * k, look: [0, 0, 0], lookZ: L - 10 }],
  ["7-virage-serre-joueur", { player: V.tightZ - 18 * k }],
  ["8-virage-serre-aerien", { cam: [22 * k, 38 * k, 0], camZ: V.tightZ - 45 * k, look: [0, 0, 0], lookZ: V.tightZ + 5 * k }],
  ["9-cassure-joueur", { player: V.lipZ - 28 * k }],
  ["10-cassure-cote", { edge: true, camZ: V.lipZ - 26 * k, lookZ: V.lipZ + 10 * k, fov: 60 }],
  ["11-vue-ensemble", { cam: [L * .42, L * .5, 0], camZ: L * .5, look: [0, 0, 0], lookZ: L * .5, fov: 62 }],
];
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ["--no-sandbox", "--enable-unsafe-swiftshader", "--disable-dev-shm-usage"] });
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.goto(`${base}/?terrain=veneto&quality=high&renderer=webgl2&discipline=${D}`);
  await page.locator("#loading").waitFor({ state: "detached", timeout: 300000 });
  await page.waitForTimeout(1500);
  await page.evaluate(() => document.querySelector("#play").click());
  await page.evaluate(() => { const a = window.__ski; a.start(); a.freezeSimulation(true); });
  await page.addStyleTag({ content: "body > *:not(canvas){visibility:hidden!important}" });
  for (const [name, v] of views.filter(([n]) => !process.env.ONLY || process.env.ONLY.split(",").some(o => n.startsWith(o + "-")))) {
    await page.evaluate(async (v) => {
      const { terrainHeight, courseCenterX, courseNetX } = await import(/* @vite-ignore */ "/src/game/course.ts");
      const c = window.__ski.getCourse();
      const at = (z) => ({ x: courseCenterX(z, c), y: terrainHeight(courseCenterX(z, c), z, c) });
      if (v.player !== undefined) {
        const z = v.player, a = at(z - 3), b = at(z + 3);
        window.__ski.viewLandscape(null);
        window.__ski.inspectScenery({ t: 0, x: at(z).x, z, heading: Math.atan2(b.x - a.x, 6), edge: 0, height: 0, tuck: 0, fallen: 0, gateCrashElapsed: -1 });
      } else if (v.edge) {
        // Standing on the piste just inside the right-hand net, a few metres
        // above the snow under the camera, looking down across the break.
        const cx = courseCenterX(v.camZ, c) + courseNetX(v.camZ, 1, c) - 3, q = at(v.lookZ);
        window.__ski.inspectScenery(null);
        window.__ski.viewLandscape({ x: cx, y: terrainHeight(cx, v.camZ, c) + 4, z: v.camZ, tx: q.x - 4, ty: q.y, tz: v.lookZ, fov: v.fov });
      } else {
        const p = at(v.camZ), q = at(v.lookZ);
        window.__ski.inspectScenery(null);
        window.__ski.viewLandscape({ x: p.x + v.cam[0], y: p.y + v.cam[1], z: v.camZ + v.cam[2], tx: q.x, ty: q.y, tz: v.lookZ, fov: v.fov ?? 55 });
      }
    }, v);
    await page.waitForTimeout(2500);
    await page.screenshot({ path: `${out}/${D}-${name}.jpg`, type: "jpeg", quality: 86 });
  }
  fs.writeFileSync(`${out}/${D}-errors.json`, JSON.stringify(errors, null, 1));
  console.log(D, errors.length ? errors.slice(0, 3).join(" | ") : "ok");
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
