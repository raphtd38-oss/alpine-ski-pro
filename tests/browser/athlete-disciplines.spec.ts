import { test,expect } from "@playwright/test";

// Milestone 4 criterion (CLAUDE.md) beyond the Super-G: over a whole race run
// in giant slalom, slalom and downhill, no joint outside its anatomical range
// and no limb through the body, the skis or the snow. The Super-G has its own
// test (athlete-biomechanics.spec.ts).
// DH: the run is 1777 m long since its start moved (docs/DEPART_DESCENTE.md),
// and takes 70 s at its real speed (docs/VITESSE_REELLE.md).
const runs=[{code:"GS",samples:1400},{code:"SL",samples:1000},{code:"DH",samples:1300}];
for(const {code,samples} of runs)
  test(`the drawn athlete stays within anatomical ranges over a full ${code} run`,async({page})=>{
    test.setTimeout(300000);
    const errors:string[]=[];page.on("pageerror",e=>errors.push(e.message));
    await page.goto(`/?quality=low&renderer=webgl2&discipline=${code}`);
    await expect(page.locator("#loading")).toHaveCount(0,{timeout:120000});
    const audit=await page.evaluate(()=>{
      const api=(window as any).__ski;
      document.querySelector<HTMLButtonElement>("#play")!.click();
      api.start(true,true);api.freezeSimulation(true);
      return api.auditDescent(6);
    });
    expect(audit.course).toBe(code);
    expect(audit.phase).toBe("finished");
    // One sample every 50 ms, from the start push to the finish line.
    expect(audit.samples).toBeGreaterThan(samples);
    expect(audit.violations).toEqual([]);
    for(const clearance of ["snowClearance","skiClearance","bodyClearance","poleClearance","poleHeight"])
      expect(audit.min[clearance].value,`${clearance} at z ${audit.min[clearance].z.toFixed(0)} m`).toBeGreaterThanOrEqual(0);
    expect(errors).toEqual([]);
  });
