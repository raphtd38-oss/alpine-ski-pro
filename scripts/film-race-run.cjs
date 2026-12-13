// Usage: node scripts/film-race-run.cjs <baseURL> <outDir> <D> [width height maxSeconds]
// Films one complete run with the game's own render loop and chase camera.
// Time is Playwright's fake clock (33 ms of game time per video frame, one
// render each), so the film plays at true speed whatever the software
// renderer's frame rate. Controls come from the test driver (src/game/race-line-driver.ts)
// through the normal input path, evaluated at each 120 Hz physics step; the
// physics, gates and judge are the game's own, unmodified.
const { chromium } = require("playwright");
const fs = require("fs");
const [base, out, D, W = "1280", H = "720", MAXS = "150"] = process.argv.slice(2);
/** Game time per video frame (ms): encode at 1000 / 33 = 30.30 frames/s
 * for true speed. */
const FRAME_MS = 33;
fs.mkdirSync(out, { recursive: true });
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ["--no-sandbox", "--enable-unsafe-swiftshader", "--disable-dev-shm-usage"] });
  const page = await browser.newPage({ viewport: { width: +W, height: +H }, deviceScaleFactor: 1 });
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.clock.install();
  await page.goto(`${base}/?terrain=veneto&quality=high&renderer=webgl2&discipline=${D}`);
  await page.locator("#loading").waitFor({ state: "detached", timeout: 600000 });
  await page.waitForTimeout(1500);
  // Freeze the page clock on the menu, before the run starts. A software
  // renderer under load can block the page for seconds, so the clock may
  // already be past a close target ("Cannot fast-forward to the past"):
  // retry further ahead; only menu time is skipped.
  let paused = false;
  for (const margin of [1500, 4000, 10000, 25000]) {
    const t = await page.evaluate(() => Date.now());
    try { await page.clock.pauseAt(t + margin); paused = true; break; }
    catch (e) { if (!/past/.test(String(e))) throw e; }
  }
  if (!paused) throw new Error("could not pause the page clock");
  // One render per video frame: the game draws at 30 Hz of game time
  // instead of 60, which halves the software-rendering cost. The physics
  // keeps its fixed 120 Hz step (4 steps per drawn frame).
  await page.evaluate(ms => {
    window.requestAnimationFrame = cb => setTimeout(() => cb(performance.now()), ms);
    window.cancelAnimationFrame = id => clearTimeout(id);
  }, FRAME_MS);
  await page.evaluate(async () => {
    const { raceLineControls } = await import(/* @vite-ignore */ "/src/game/race-line-driver.ts");
    const { Input } = await import(/* @vite-ignore */ "/src/game/input.ts");
    const api = window.__ski;
    let last = { steer: 0, tuck: false, brake: false, jump: false };
    const drive = () => {
      const s = api.getState();
      last = s.phase === "racing" ? { ...raceLineControls(s, api.getCourse(), s.gate), jump: false } : last;
      return last;
    };
    // Getters: main.ts spreads the control object at every fixed step, so the
    // driver sees the state of that step, as in the automated tests.
    Input.prototype.sample = function () {
      return {
        get steer() { return drive().steer; },
        get tuck() { return last.tuck; },
        get brake() { return last.brake; },
        get jump() { return false; },
        get push() { return last.push; },
      };
    };
    window.__filmLog = [];
  });
  await page.addStyleTag({ content: "#touch-controls,#debug,.debug{display:none!important}" });
  await page.evaluate(() => document.querySelector("#play").click());
  let n = 0, finishedAt = -1, lastGate = 0;
  const log = [];
  for (; n < +MAXS * 30; n++) {
    await page.clock.runFor(FRAME_MS);
    await page.screenshot({ path: `${out}/f${String(n).padStart(5, "0")}.jpg`, type: "jpeg", quality: 88 });
    const s = await page.evaluate(() => { const s = window.__ski.getState(); return { phase: s.phase, gate: s.gate, missed: s.missed, time: s.time, z: s.z, v: Math.hypot(s.vx, s.vz) * 3.6, fallen: s.fallen, crash: s.crashCause }; });
    if (n % 30 === 0 || s.gate !== lastGate) { log.push({ n, ...s }); lastGate = s.gate; }
    if (n % 300 === 0) console.log(D, n, JSON.stringify(s));
    if (s.phase === "finished" && finishedAt < 0) finishedAt = n;
    if (finishedAt >= 0 && n - finishedAt > 150) break;
  }
  const final = await page.evaluate(() => { const s = window.__ski.getState(); return { phase: s.phase, gate: s.gate, missed: s.missed, time: s.time, competitionTime: s.competitionTime, gates: window.__ski.getCourse().gates.length }; });
  fs.writeFileSync(`${out}/run.json`, JSON.stringify({ D, frames: n, final, errors, log }, null, 1));
  console.log(D, "final", JSON.stringify(final), errors.length ? errors.slice(0, 2).join(" | ") : "no page errors");
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
