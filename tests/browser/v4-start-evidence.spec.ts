import {test,expect} from "@playwright/test";
test("V4 live game start: capture every phase and quick restart",async({browser},testInfo)=>{
  test.setTimeout(240000);
  const context=await browser.newContext({viewport:{width:1280,height:720},
    recordVideo:{dir:testInfo.outputPath("video"),size:{width:1280,height:720}}});
  const page=await context.newPage();
  const errors:string[]=[];page.on("pageerror",e=>errors.push(e.message));
  try{
    await page.goto("/?quality=low&racer=mobile&renderer=webgl2");
    await expect(page.locator("#loading")).toHaveCount(0,{timeout:90000});
    await page.locator("#play").click();
    await page.evaluate(()=>{const api=(window as any).__ski;api.start();api.freezeSimulation(true);});
    const marks=[[.20,"01-facade"],[1.05,"02-helmet"],[1.72,"03-preparation"],[3.5,"04-queue"],[6,"05-coach"],[7.45,"06-timing"],[9.2,"07-wand"],[10.8,"08-launch"],[12.4,"09-gameplay"]] as const;
    let last=0;
    for(const [t,name] of marks){
      const tick=Math.round(t*120);
      await page.evaluate(n=>(window as any).__ski.step(n,{steer:0,tuck:false,brake:false,jump:false}),tick-last);
      last=tick;
      await page.waitForTimeout(300);
      await page.screenshot({path:testInfo.outputPath(name+".png")});
    }
    await page.evaluate(()=>{const api=(window as any).__ski;api.start(false,true);api.freezeSimulation(true);});
    await page.waitForTimeout(200);
    const state=await page.evaluate(()=>(window as any).__ski.getState());
    expect(state.skipStartFilm).toBe(true);expect(state.countdown).toBe(3);
    await expect(page.locator("#worldcup-tv-start-lowerthird")).not.toHaveClass(/active/);
    await page.screenshot({path:testInfo.outputPath("10-quick-restart.png")});
    expect(errors).toEqual([]);
  }finally{await context.close();}
});