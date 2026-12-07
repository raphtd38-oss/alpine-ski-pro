import {test,expect} from "@playwright/test";
test("A250 mobile actually loads and renders with 225 secondary controls",async({page},info)=>{
 test.setTimeout(150000);
 await page.setViewportSize({width:960,height:720});
 const errors:string[]=[];page.on("pageerror",e=>errors.push(e.message));
 await page.goto("/?quality=low&racer=mobile&renderer=webgl2&model=a250");
 await expect(page.locator("#loading")).toHaveCount(0,{timeout:100000});
 await page.locator("#play").click();
 const data=await page.evaluate(()=>{
  const api=(window as any).__ski;api.start();api.freezeSimulation(true);
  api.inspectAthleteModel({t:15,x:0,z:330,heading:0,edge:.75,height:0,tuck:.7,fallen:0,vz:29,pressure:1,load:.85,startPhase:15},{yaw:25,distance:3.9,lift:.30,target:"body"});
  return api.athleteModelDetails();
 });
 expect(data.anatomicalControls).toBe(225);
 expect(data.lod).toBe("mobile");
 expect(data.v4).toBe(true);
 await page.screenshot({path:info.outputPath("a250-carve.png")});
 expect(errors).toEqual([]);
});