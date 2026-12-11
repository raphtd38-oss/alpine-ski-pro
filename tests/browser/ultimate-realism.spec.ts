import { waitForGameFrame } from "./render-frame";
import { expect, test } from "@playwright/test";

test("ultimate Super-G: actual spotlights and independently pressured carved skis", async ({page}) => {
  const pageErrors: string[] = [];
  page.on("pageerror", error => pageErrors.push(error.message));
  await page.goto("/?quality=low&racer=mobile&renderer=webgl2");
  await expect(page.locator("#loading")).toHaveCount(0, {timeout:60000});
  const light = await page.evaluate(() => (window as any).__ski.getState().cortinaSpotlights);
  expect(light.total).toBe(15);
  expect(light.active).toBeGreaterThanOrEqual(1);
  expect(light.active).toBeLessThanOrEqual(1);
  expect(light.spotlights).toBe(true);
  expect(light.shadows).toBe(0); // mobile: no expensive shadow atlas
  const materials = await page.evaluate(() => (window as any).__ski.getSceneryMaterials());
  expect(materials.environmentAtlas).toBeNull(); // Low budgets ambient fill instead of IBL
  expect(materials.skyboxVisible).toBe(false);
  expect(materials.backcountry).toBe(true);
  expect(materials.rock).toHaveLength(3);
  for (const rock of materials.rock) {
    expect(rock.diffuse).toBe("CC0 rock-diffuse");
    expect(rock.normal).toBe("CC0 rock-normal");
    expect(rock.ao).toBe("CC0 rock-arm");
    expect(rock.roughness).toBe("CC0 rock-arm");
    expect(rock.roughnessInverted).toBe(true);
  }
  expect(materials.snow.diffuse).toBe("Soft groomed snow albedo");
  expect(materials.snow.normal).toBe("Fine grain snow normals");
  expect(materials.snow.normalDetail).toBeUndefined(); // Low: no extra detail fetches
  await page.screenshot({path:"test-results/ultimate-cortina-spotlight-start.png"});

  await page.locator("#play").click();
  await page.evaluate(() => {
    const api=(window as any).__ski;
    api.start(true,true);api.freezeSimulation(true);api.prepareAthleteTrial(540,18);
    api.step(74,{steer:.78,tuck:false,brake:false,jump:false});
  });
  await waitForGameFrame(page);
  const {p,s}=await page.evaluate(()=>{const a=(window as any).__ski;return {p:a.getAthletePose(),s:a.getState()};});
  expect(p.segmentErrorM).toBeLessThan(.0005);
  expect(p.leftAnkleTargetErrorM).toBeLessThan(.003);expect(p.rightAnkleTargetErrorM).toBeLessThan(.003);
  expect(s.normalForceLeft).toBeGreaterThan(s.normalForceRight);
  expect(s.mechanics.skis[0].contacts.length).toBe(5);
  await page.screenshot({path:"test-results/ultimate-cortina-loaded-carve.png"});
  expect(pageErrors).toEqual([]);
});
