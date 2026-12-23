import { test, expect } from "@playwright/test";
import { mkdirSync, writeFileSync } from "fs";

/** SL Schladming, GS Adelboden and DH Wengen in the main game, on their
 * measured terrain. Replaces slalom-preview.spec.ts and gs-dh.spec.ts, which
 * covered the removed beta scenes. Captures go to test-results/measured-sites. */
const SITES = [
  { d: "SL", site: "planai", gates: 61, shots: [["start", 0], ["middle", .5], ["finish", 1]] },
  { d: "GS", site: "adelboden", gates: 49, shots: [["start", 0], ["middle", .5], ["finish", 1]] },
  { d: "DH", site: "wengen", gates: 22, shots: [["start", 0], ["middle", .5], ["finish", 1]] },
] as const;

for (const { d, site, gates, shots } of SITES) test(`${d} runs on the measured ${site} terrain`, async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", e => errors.push(String(e)));
  await page.goto(`/?discipline=${d}&quality=low&renderer=webgl2`);
  await expect(page.locator("#loading")).toHaveCount(0, { timeout: 90000 });
  const dir = "test-results/measured-sites"; mkdirSync(dir, { recursive: true });
  await expect(page.locator("#discipline-label")).not.toHaveText("SUPER-G / SG");
  await page.screenshot({ path: `${dir}/${d}-menu.png` });
  const course = await page.evaluate(() => {
    const c = (window as any).__ski.getCourse();
    return { id: c.id, site: c.site, gates: c.gates.length, slalom: c.gates.filter((g: any) => g.gateKind === "slalom").length, length: c.length };
  });
  expect(course).toMatchObject({ id: d, site, gates });
  expect(course.slalom).toBe(d === "SL" ? gates : 0);
  // The toy trees, stones, signs and houses of the imported village stay out.
  const toys = await page.evaluate(() => (window as any).__ski.getApp().root
    .find((n: { name: string }) => n.name.startsWith("CC0 Alpine detail")).length);
  expect(toys, "toy models in the scenery").toBe(0);
  await page.evaluate(() => (window as any).__ski.start());
  for (const [name, fraction] of shots) {
    await page.evaluate(f => {
      const api = (window as any).__ski, c = api.getCourse(), i = Math.round(f * (c.gates.length - 1)), g = c.gates[i];
      api.inspectScenery({ ...api.getState(), x: g.x, z: g.z - 12, t: 0, heading: g.heading, edge: 0, height: 0, tuck: 0, fallen: 0 });
    }, fraction);
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${dir}/${d}-${name}.png` });
  }
  await page.evaluate(() => (window as any).__ski.inspectScenery(null));
  // The racer waits in the start house; the first pushes open the timed wand.
  const start = await page.evaluate(() => {
    const api = (window as any).__ski;
    api.step(1500, { steer: 0, tuck: false, brake: false, jump: false, push: true });
    const s = api.getState();
    return { z: s.z, speed: Math.hypot(s.vx, s.vz), finite: [s.x, s.z, s.vx, s.vz].every(Number.isFinite) };
  });
  writeFileSync(`${dir}/${d}-start.json`, JSON.stringify({ course, start }, null, 1));
  expect(start.finite).toBe(true);
  expect(start.z).toBeGreaterThan(4);
  expect(errors).toEqual([]);
});
