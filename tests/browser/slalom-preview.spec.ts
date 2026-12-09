import { test,expect } from "@playwright/test";
test("SL opt-in starts a real Planai session without changing the SG URL",async({page},info)=>{
  const errors:string[]=[];
  page.on("pageerror",e=>errors.push(e.message));
  await page.goto("/?discipline=SL");
  await expect(page.locator("#loading")).toHaveCount(0,{timeout:90000});
  await expect(page.locator("#sl-run")).toContainText("MANCHE 1 / 2");
  await expect(page.locator("#sl-gates")).toContainText("0 / 64");
  await page.locator("#sl-start").click();
  // The timer begins at the physical start crossing, not on GO. Software
  // WebGL can run below real time; still require actual timed movement.
  await expect.poll(async()=>{if(errors.length)throw Error(errors.join("\n"));return parseFloat(await page.locator("#sl-time").innerText());},{timeout:60000}).toBeGreaterThan(0.5);
  expect(parseInt(await page.locator("#sl-speed").innerText(),10)).toBeGreaterThan(0);
  await page.keyboard.down("a");
  await page.waitForTimeout(300);
  await page.keyboard.up("a");
  await page.locator("#sl-pause").click();
  await expect(page.locator("#sl-center")).toHaveText("PAUSE");
  const file=info.outputPath("planai-night-running.png");
  await page.screenshot({path:file});
  await info.attach("Planai night running (engine screenshot)",{path:file,contentType:"image/png"});
  expect(errors).toEqual([]);
  await expect(page.getByRole("link",{name:"Retour Super-G"})).toHaveAttribute("href","./");
});
