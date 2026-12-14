// Milestone 4 before/after captures: one Cortina Super-G descent driven by
// the race-line driver, then the same recorded frames drawn twice by the
// real rig: "avant" with the mechanical pelvis of milestone 3, "apres" with
// the posture solved from the forces (src/game/athlete/posture.ts).
// Usage (dev server running, window.__ski is DEV only):
//   BASE_URL=http://127.0.0.1:5173 node scripts/capture-jalon4.mjs docs/jalon4
import { chromium } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
const out = process.argv[2] || 'docs/jalon4';
mkdirSync(out, {recursive: true});
const browser = await chromium.launch({executablePath: process.env.CHROMIUM_PATH || '/opt/pw-browsers/chromium',
  args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage']});
const page = await browser.newPage({viewport: {width: 900, height: 720}});
const errors = []; page.on('pageerror', e => errors.push(e.message));
await page.goto((process.env.BASE_URL || 'http://127.0.0.1:5173') + '/?quality=low&renderer=webgl2');
await page.locator('#loading').waitFor({state: 'detached', timeout: 120000});
// Run the descent, then pick the moments to photograph from its frames.
const moments = await page.evaluate(() => {
  const api = window.__ski;
  api.start(true, true); api.freezeSimulation(true);
  const audit = api.auditDescent(6);
  const frames = api.getRaceFrames().filter(f => f.athlete?.pose && f.z > 20 && !f.crashCause);
  const deg = r => r * 180 / Math.PI;
  const pick = (score) => frames.reduce((a, b) => score(b) > score(a) ? b : a);
  const chosen = {
    virage: pick(f => (f.normalForceLeft + f.normalForceRight) > .7 * 88 * 9.81 ? Math.abs(f.athlete.pose.incline) : 0),
    compression: pick(f => (f.normalForceLeft ?? 0) + (f.normalForceRight ?? 0)),
    recherche: pick(f => f.athlete.trunk * Math.hypot(f.vx, f.vz)),
  };
  const values = Object.fromEntries(Object.entries(chosen).map(([k, f]) => [k, {
    z: f.z, kmh: Math.hypot(f.vx, f.vz) * 3.6,
    reactionDeg: deg(Math.atan2(f.lateralAcceleration * 88, Math.max(1, f.normalForceLeft + f.normalForceRight))),
    loadBW: (f.normalForceLeft + f.normalForceRight) / (88 * 9.81),
    inclineDeg: deg(f.athlete.pose.incline), bankDeg: deg(f.athlete.bank),
    pelvisShiftM: f.athlete.pose.shift, pelvisHeightM: f.athlete.pose.hip, mechanicalPelvisHeightM: f.athlete.hip,
  }]));
  window.__jalon4 = chosen;
  return {values, time: audit.result?.time, valid: audit.result?.valid};
});
const views = {face: {yaw: 0, distance: 3.6, lift: .35, target: 'body'}, dos: {yaw: 180, distance: 4.2, lift: 1.1, target: 'body'}};
for (const name of Object.keys(moments.values)) for (const [view, shot] of Object.entries(views)) {
  const files = [];
  for (const label of ['avant', 'apres']) {
    await page.evaluate(([name, label, shot]) => {
      const f = structuredClone(window.__jalon4[name]);
      if (label === 'avant') f.athlete.pose = undefined;
      window.__ski.inspectAthleteModel(f, shot);
    }, [name, label, shot]);
    await page.waitForFunction(() => window.__ski.athleteModelDetails().inspectionSteps >= 2);
    await page.waitForTimeout(900);
    // The canvas alone, without the race overlay.
    const data = await page.evaluate(() => window.__ski.readInspectionCanvas());
    const file = `${tmpdir()}/${label}-${name}-${view}.jpg`;
    writeFileSync(file, Buffer.from(data.split(',')[1], 'base64'));
    files.push(file);
  }
  // Side by side, labelled, for the documentation and the pull request.
  const caption = (file, text) => ['(', file, '-gravity', 'northwest', '-pointsize', '24', '-fill', 'white',
    '-undercolor', '#000a', '-annotate', '+10+10', text, ')'];
  execFileSync('convert', [...caption(files[0], ' avant : bassin mécanique (jalon 3) '),
    ...caption(files[1], ' après : posture issue des forces '), '+append', '-resize', '1400x', '-quality', '85',
    `${out}/${name}-${view}.jpg`]);
}
writeFileSync(`${out}/mesures.json`, JSON.stringify({...moments, errors}, null, 1));
await browser.close();
console.log(JSON.stringify({...moments, errors}, null, 1));
