// Milestone 3 before/after captures: the same discipline, driven by the
// inspector race-line driver with unmodified physics, photographed at the
// apex of the first turn after a given gate (largest lateral acceleration).
// Usage (dev server running, window.__ski is DEV only):
//   BASE_URL=http://127.0.0.1:5173 node scripts/capture-jalon3.mjs apres docs/jalon3
import { chromium } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
const label = process.argv[2] || 'apres', out = process.argv[3] || 'docs/jalon3';
mkdirSync(out, {recursive: true});
const browser = await chromium.launch({executablePath: process.env.CHROMIUM_PATH || '/opt/pw-browsers/chromium',
  args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage']});
const values = {};
// The inspection panel opens by default on a mouse pointer. Enable the test
// driver, keep the race camera, then fold the panel out of the picture.
async function setupInspector(page) {
  const panel = page.locator('#athlete-inspection');
  if (!(await panel.evaluate(p => p.open))) await panel.locator('summary').click();
  await page.locator('[name="driver"]').check();
  await page.locator('[name="orbit"]').uncheck();
  await panel.locator('summary').click();
}
for (const [discipline, gate] of [['SL', 12], ['GS', 10], ['SG', 11]]) {
  const page = await browser.newPage({viewport: {width: 1100, height: 720}});
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto((process.env.BASE_URL || 'http://127.0.0.1:5173') +
    `/?quality=low&renderer=webgl2&anatomie=1&discipline=${discipline}`);
  await page.locator('#loading').waitFor({state: 'detached', timeout: 120000});
  await setupInspector(page);
  await page.locator('#play').click();
  const apex = await page.evaluate(gate => {
    const api = window.__ski, neutral = {steer: 0, tuck: false, brake: false, jump: false};
    api.start(); api.freezeSimulation(true);
    let s = api.getState(), best = 0, bestTick = 0, tick = 0;
    // Run through the start countdown first: the race phase begins after it.
    while (s.phase !== 'racing' && tick < 2400) { api.step(6, neutral); tick += 6; s = api.getState(); }
    while (s.phase === 'racing' && s.gate < gate && tick < 30000) { api.step(6, neutral); tick += 6; s = api.getState(); }
    // Look for the strongest turn over the next four gates, then replay to it.
    const startTick = tick, lastGate = gate + 4;
    for (let i = 0; i < 2400 && s.phase === 'racing' && s.gate < lastGate; i += 2) {
      api.step(2, neutral); tick += 2; s = api.getState();
      if (Math.abs(s.lateralAcceleration) > best) { best = Math.abs(s.lateralAcceleration); bestTick = tick; }
    }
    return {startTick, bestTick, best};
  }, gate);
  // Deterministic replay from the start up to the apex tick.
  await page.reload();
  await page.locator('#loading').waitFor({state: 'detached', timeout: 120000});
  await setupInspector(page);
  await page.locator('#play').click();
  const s = await page.evaluate(n => {
    const api = window.__ski; api.start(); api.freezeSimulation(true);
    api.step(n, {steer: 0, tuck: false, brake: false, jump: false});
    const s = api.getState();
    return {z: s.z, kmh: Math.hypot(s.vx, s.vz) * 3.6, lateralG: s.lateralAcceleration / 9.81,
      edgeDeg: s.edge * 180 / Math.PI, bankDeg: (s.athlete?.bank ?? 0) * 180 / Math.PI,
      loadLeftN: s.normalForceLeft, loadRightN: s.normalForceRight, gate: s.gate};
  }, apex.bestTick);
  await page.waitForTimeout(2500);
  await page.screenshot({path: `${out}/${label}-${discipline}.jpg`, type: 'jpeg', quality: 85});
  values[discipline] = {...apex, ...s, errors};
  await page.close();
}
writeFileSync(`${out}/${label}-mesures.json`, JSON.stringify(values, null, 1));
await browser.close();
console.log(JSON.stringify(values, null, 1));
