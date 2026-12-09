import { test,expect } from "@playwright/test";
for(const mode of ["GS","DH"] as const){
 test(mode+" starts an independent timed race in PlayCanvas",async({page},info)=>{
  const errors:string[]=[];page.on("pageerror",e=>errors.push(e.message));
  await page.goto("/?discipline="+mode+"&quality=low");
  await expect(page.locator("#loading")).toHaveCount(0,{timeout:90000});
  await expect(page.locator("#sl-run")).toContainText(mode==="GS"?"MANCHE 1 / 2 · 53 portes":"MANCHE 1 / 1 · 38 portes");
  await expect(page.locator("#speed-sector")).toContainText(mode==="GS"?"Cannon barrel":"Start");
  await page.locator("#sl-start").click();
  await expect.poll(async()=>{if(errors.length)throw Error(errors.join("\n"));return parseFloat(await page.locator("#sl-time").innerText());},{timeout:60000}).toBeGreaterThan(.5);
  expect(parseInt(await page.locator("#sl-speed").innerText(),10)).toBeGreaterThan(0);
  await page.keyboard.down("a");await page.waitForTimeout(300);await page.keyboard.up("a");
  await page.locator("#sl-pause").click();await expect(page.locator("#sl-center")).toHaveText("PAUSE");
  const path=info.outputPath(mode.toLowerCase()+"-engine.png");
  await page.screenshot({path});await info.attach(mode+" engine screenshot",{path,contentType:"image/png"});
  if(mode==="DH")await expect(page.locator("#sl-next")).toBeHidden();
  expect(errors).toEqual([]);
  await expect(page.getByRole("link",{name:"Retour menu"})).toHaveAttribute("href","./");
 });
}
