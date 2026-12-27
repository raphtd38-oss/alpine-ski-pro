import { test,expect } from "@playwright/test";

// Milestone 4 criterion (CLAUDE.md): no joint outside its anatomical range,
// no limb through the body, the skis or the snow, over a whole Cortina
// Super-G descent drawn by the real rig (src/render/racer/audit.ts).
test("the drawn athlete stays within anatomical ranges and clear of body, skis and snow over a full Super-G", async({page})=>{
  test.setTimeout(300000);
  const errors:string[]=[];page.on("pageerror",e=>errors.push(e.message));
  await page.goto("/?quality=low&renderer=webgl2");
  await expect(page.locator("#loading")).toHaveCount(0,{timeout:120000});
  const audit=await page.evaluate(()=>{
    const api=(window as any).__ski;
    api.start(true,true);api.freezeSimulation(true);
    return api.auditDescent(6);
  });
  expect(audit.course).toBe("SG");
  expect(audit.phase).toBe("finished");
  expect(audit.result?.valid).toBe(true);
  // The whole of a Super-G: one sample every 50 ms, for as long as it is timed.
  expect(audit.result.time).toBeGreaterThan(75);
  expect(audit.samples).toBeGreaterThanOrEqual(Math.floor(audit.result.time/.05));
  for(const [measure,[low,high]] of Object.entries(audit.ranges as Record<string,[number,number]>)) {
    expect(audit.min[measure].value,`${measure} at z ${audit.min[measure].z.toFixed(0)} m`).toBeGreaterThanOrEqual(low);
    expect(audit.max[measure].value,`${measure} at z ${audit.max[measure].z.toFixed(0)} m`).toBeLessThanOrEqual(high);
  }
  for(const clearance of ["snowClearance","skiClearance","bodyClearance","poleClearance","poleHeight"])
    expect(audit.min[clearance].value,`${clearance} at z ${audit.min[clearance].z.toFixed(0)} m`).toBeGreaterThanOrEqual(0);
  expect(audit.violations).toEqual([]);
  expect(errors).toEqual([]);
});
