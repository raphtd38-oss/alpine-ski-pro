import { expect, test } from "@playwright/test";

// The start as it is drawn (docs/DEPART.md): the ten seconds in the gate and
// the pushes down the ramp, in the four disciplines. The audits of a whole
// run (athlete-disciplines.spec.ts) begin at the signal and see one push only
// every 50 ms.
for (const code of ["SG", "SL", "GS", "DH"])
  test(`the racer waits on planted poles and pushes without crossing them (${code})`, async ({ page }) => {
    test.setTimeout(180000);
    const errors: string[] = []; page.on("pageerror", e => errors.push(e.message));
    await page.goto(`/?quality=low&renderer=webgl2&discipline=${code}&terrain=veneto`);
    await expect(page.locator("#loading")).toHaveCount(0, { timeout: 120000 });
    const audit = await page.evaluate(() => {
      const api = (window as any).__ski;
      document.querySelector<HTMLButtonElement>("#play")!.click();
      api.start(); api.freezeSimulation(true);
      return api.auditStart(3.2);
    });
    expect(audit.course).toBe(code);
    expect(audit.samples).toBeGreaterThan(780); // 13.2 s, 60 images a second
    expect(audit.violations).toEqual([]);
    for (const clearance of ["snowClearance", "skiClearance", "bodyClearance", "poleClearance", "poleHeight"])
      expect(audit.min[clearance].value, clearance).toBeGreaterThanOrEqual(0);
    // Both poles are drawn in their holes while he waits and pushes. In the
    // last tenth of a second of a push the arm is straight and pulls the tip.
    const tips = audit.tips as { t: number; pole: number; gap: number }[];
    const waiting = tips.filter(tip => tip.t < 0), pushing = tips.filter(tip => tip.t >= 0);
    expect(waiting.length).toBeGreaterThan(1180);
    expect(Math.max(...waiting.map(tip => tip.gap))).toBeLessThan(.01);
    expect(pushing.length).toBeGreaterThan(120);
    expect(pushing.filter(tip => tip.gap < .02).length / pushing.length).toBeGreaterThan(.85);
    expect(Math.max(...pushing.map(tip => tip.gap))).toBeLessThan(.25);
    expect(errors).toEqual([]);
  });
