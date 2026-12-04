import { expect, test } from "@playwright/test";

test("articulated racer respects arm and leg length, boot travel and grips through the speed envelope", async ({ page }) => {
  await page.goto("/?quality=low&racer=mobile&renderer=webgl2&anatomie=1");
  await expect(page.locator("#loading")).toHaveCount(0, {timeout:100000});
  await page.locator("#athlete-inspection summary").click();
  await page.locator("#play").click();
  const poses = await page.evaluate(async () => {
    const api = (window as any).__ski;
    api.start(); api.freezeSimulation(true);
    const data = [];
    for (const [i, kmh] of [0,20,50,80,100,120,140].entries()) {
      const edge = i===0 ? 0 : i%2 ? .91 : -.91;
      const flight = i===3 ? .42 : 0;
      api.inspectPose({t:i+3,startPhase:i+3,z:330,x:0,height:flight,heading:0,fallen:0,
        vx:0,vz:kmh/3.6,speed:kmh/3.6,tuck:1,edge,load:edge>0?.84:.16,pressure:1.4,
        flex:.7,skid:.03,landingShock:i===4?.9:0,lateralAcceleration:edge*16});
      for (let n=0;n<5;n++) await new Promise(resolve=>requestAnimationFrame(resolve));
      const d=api.getAthletePose().competitionPose;
      data.push({kmh,flight,knees:[d.leftKneeFlexionDeg,d.rightKneeFlexionDeg],scale:d.boneScaleError,
        length:d.segmentErrorM, cuff:d.cuffFlexDeg, hands:[d.leftHandGripErrorM,d.rightHandGripErrorM],
        ankles:[d.leftAnkleTargetErrorM,d.rightAnkleTargetErrorM], forces:d.physiology.supportN});
    }
    return data;
  });
  for (const p of poses) {
    expect(p.length).toBeLessThan(.00025);
    expect(p.scale).toBe(0);
    expect(p.cuff.every((v:number)=>v>=-5 && v<=9)).toBe(true);
    expect(p.knees.every((v:number)=>v>=7.9 && v<=145.1)).toBe(true);
    expect(Math.max(...p.ankles)).toBeLessThan(.001);
    expect(Math.max(...p.hands)).toBeLessThan(.002);
    if(p.flight) expect(p.forces).toEqual([0,0]);
  }
});
