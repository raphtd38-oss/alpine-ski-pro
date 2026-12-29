import { test, expect } from "@playwright/test";

test("lobby requires a discipline and loads no racing canvas", async ({ page }) => {
  await page.goto("./");
  await expect(page.getByRole("heading", {name:"Choisissez votre discipline"})).toBeVisible();
  await expect(page.locator("#game")).toBeHidden();
  await expect(page.locator("#asp-race")).toBeDisabled();
  await expect(page.locator("#asp-training")).toBeDisabled();
  await expect(page.locator("[data-course]")).toHaveCount(4);
  await page.locator("[data-course=GS]").click();
  await expect(page.locator("[data-course=GS]")).toHaveAttribute("aria-pressed","true");
  await expect(page.locator("#asp-race")).toBeEnabled();
  await expect(page.locator("#asp-training")).toBeEnabled();
});

test("a skier who has already raced finds the four events and the record", async ({page}) => {
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto("./");
  await page.evaluate(async () => {
    const { RECORD_KEYS } = await import(/* @vite-ignore */ new URL("./src/game/storage.ts", location.href).href);
    const result = { time: 89.117, valid: true, missed: 0, splits: [], course: "GS", equipment: "GS", date: "2026-12-22T10:00:00Z" };
    localStorage.setItem(RECORD_KEYS.GS, JSON.stringify({ version: 1, name: "Skieur", xp: 150, completed: 1, records: { GS: [result] }, ghosts: {} }));
  });
  await page.reload();
  await expect(page.locator("[data-course]")).toHaveCount(4);
  await expect(page.locator("[data-course=GS] .asp-card-best")).toHaveText("RECORD 1:29.11");
  await expect(page.locator("[data-course=SL] .asp-card-best")).toHaveText("RECORD —");
  await page.locator("[data-course=GS]").click();
  await expect(page.locator("#asp-race")).toBeEnabled();
  expect(errors).toEqual([]);
});

test("lobby saves graphics and assist settings before loading a course", async ({page}) => {
  await page.goto("./");
  await page.getByRole("button", {name:"Paramètres"}).click();
  await page.locator("select[name=quality]").selectOption("low");
  await page.locator("input[name=raceLine]").check();
  await page.getByRole("button", {name:"ENREGISTRER"}).click();
  await expect(page.locator("#asp-save")).toHaveText("Préférences enregistrées.");
  await page.reload();
  await page.getByRole("button", {name:"Paramètres"}).click();
  await expect(page.locator("select[name=quality]")).toHaveValue("low");
  await expect(page.locator("input[name=raceLine]")).toBeChecked();
});

test("training sends the selected discipline and explicit mode", async ({page}) => {
  await page.goto("./");
  await page.route(/discipline=SL&launch=training/, route=>route.fulfill({contentType:"text/html",body:"selected"}));
  await page.locator("[data-course=SL]").click();
  await page.locator("#asp-training").click();
  await expect(page).toHaveURL(/discipline=SL&launch=training/);
});

test("menu views and equipment settings work without loading the game", async ({page}) => {
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto("./");
  await page.screenshot({path:test.info().outputPath("01-accueil.png"),fullPage:true});
  await page.getByRole("button",{name:"Équipement",exact:true}).click();
  await expect(page.getByRole("heading",{name:"Équipement",exact:true})).toBeVisible();
  await page.getByRole("button",{name:"Jaune",exact:true}).click();
  await expect(page.getByRole("button",{name:"Jaune",exact:true})).toHaveAttribute("aria-pressed","true");
  await page.screenshot({path:test.info().outputPath("02-equipement.png"),fullPage:true});
  await page.reload();
  await page.getByRole("button",{name:"Équipement",exact:true}).click();
  await expect(page.getByRole("button",{name:"Jaune",exact:true})).toHaveAttribute("aria-pressed","true");
  await page.getByRole("button",{name:"Records",exact:true}).click();
  await expect(page.getByRole("heading",{name:"Vos records"})).toBeVisible();
  await page.screenshot({path:test.info().outputPath("03-records.png"),fullPage:true});
  await page.getByRole("button",{name:"Commandes",exact:true}).click();
  await expect(page.getByRole("heading",{name:"Commandes",exact:true})).toBeVisible();
  await page.getByRole("button",{name:"Paramètres",exact:true}).click();
  await page.screenshot({path:test.info().outputPath("04-parametres.png"),fullPage:true});
  await page.getByRole("button",{name:"Jouer",exact:true}).click();
  await expect(page.locator("#game")).toBeHidden();
  expect(errors).toEqual([]);
});

test("race launch preserves selected discipline and mode", async ({page}) => {
  await page.goto("./");
  await page.route(/discipline=DH&launch=race/, route=>route.fulfill({contentType:"text/html",body:"selected"}));
  await page.locator("[data-course=DH]").click();
  await page.locator("#asp-race").click();
  await expect(page).toHaveURL(/discipline=DH&launch=race/);
});

test("pilot assistance level is selectable and persisted in the lobby", async ({page}) => {
  await page.goto("./");
  await page.getByRole("button",{name:"Paramètres",exact:true}).click();
  const assistance=page.locator("select[name=assist]");
  await expect(assistance.locator("option")).toHaveText([
    /0 %$/, /5 %$/, /25 %$/, /50 %$/, /60 %$/, /75 %$/, /90 %$/, /100 %$/
  ]);
  await expect(assistance).toHaveValue("simulation");
  await assistance.selectOption("intermediate");
  await page.getByRole("button",{name:"ENREGISTRER"}).click();
  await page.reload();
  await page.getByRole("button",{name:"Paramètres",exact:true}).click();
  await expect(assistance).toHaveValue("intermediate");
});

test("workshop setup is measured, saved within FIS limits and reset to stock", async ({page}) => {
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto("./");
  await page.getByRole("button",{name:"Équipement",exact:true}).click();
  await page.getByRole("tab",{name:/GS/}).click();
  await expect(page.locator("#asp-bench")).not.toContainText("…",{timeout:15000});
  const radius = page.getByRole("slider",{name:"Rayon de cote"});
  await expect(radius).toHaveAttribute("min","30");
  await radius.fill("33");
  await expect(page.locator("#asp-out-radius")).toHaveText("33,0 m");
  await page.getByRole("button",{name:"ENREGISTRER LE RÉGLAGE"}).click();
  await expect(page.locator("#asp-setup-status")).toContainText("Réglage enregistré");
  await page.reload();
  await page.getByRole("button",{name:"Équipement",exact:true}).click();
  await page.getByRole("tab",{name:/GS/}).click();
  await expect(page.locator("#asp-out-radius")).toHaveText("33,0 m");
  await page.getByRole("button",{name:"Revenir à la série"}).click();
  await expect(page.locator("#asp-out-radius")).toHaveText("30,0 m");
  expect(errors).toEqual([]);
});

test("binds keys, rejects conflicts, resets and keeps custom graphics",async({page})=>{
  await page.goto("./");
  await page.locator('[data-view=help]').click();
  const left=page.locator('[data-action=left]');
  await left.click();
  await page.keyboard.press("c");
  await expect(page.locator("#asp-controls-status")).toContainText("déjà utilisée");
  await left.click();
  await page.keyboard.press("j");
  await page.locator('[name=deadZone]').fill("20");
  await page.locator("#asp-bindings button.asp-primary").click();
  await page.locator('[data-view=settings]').click();
  await page.selectOption("[name=quality]","custom");
  await page.selectOption("[name=scale]","75");
  await page.selectOption("[name=assist]","automatic");
  await page.locator("#asp-settings button[type=submit]").click();
  await page.reload();
  await page.locator('[data-view=settings]').click();
  await expect(page.locator("[name=scale]")).toHaveValue("75");
  await expect(page.locator("[name=assist]")).toHaveValue("automatic");
  await page.locator('[data-view=help]').click();
  await expect(left).toHaveText("KeyJ");
  await expect(page.locator("[name=deadZone]")).toHaveValue("20");
  await page.locator("#asp-bindings button[type=reset]").click();
  await expect(left).toContainText("ArrowLeft");
  await page.locator('[data-view=credits]').click();
  await page.locator("summary").first().click();
  await expect(page.locator("pre").first()).toContainText("Veneto");
});

test("standard controller in slot two, remapped keyboard and release on blur",async({page})=>{
  await page.goto("./");
  const controls=await page.evaluate(async()=>{
    const {Input}=await import(/* @vite-ignore */new URL("./src/game/input.ts",location.href).href);
    const pad={index:1,connected:true,mapping:"standard",axes:[.6],buttons:Array.from({length:16},(_,i)=>({pressed:i===7}))};
    Object.defineProperty(navigator,"getGamepads",{value:()=>[null,pad]});
    const input=new Input({sensitivity:100,deadZone:20,bindings:{left:"KeyJ",restart:"KeyX"}});
    const commands:string[]=[];
    input.onAction=(key:string)=>commands.push(key);
    const stick=input.sample();
    const press=(code:string)=>document.body.dispatchEvent(new KeyboardEvent("keydown",{bubbles:true,code}));
    press("KeyJ");press("KeyR");press("KeyX");
    const keyboard=input.sample();
    pad.connected=false;
    window.dispatchEvent(new Event("blur"));
    return {stick,keyboard,commands,after:input.sample()};
  });
  expect(controls.stick.steer).toBeCloseTo(-.5);
  expect(controls.stick.tuck).toBe(true);
  expect(controls.keyboard.steer).toBe(1);
  expect(controls.commands.filter((k:string)=>k==="KeyR")).toHaveLength(1);
  expect(controls.after.steer).toBe(0);
});

test("language preference changes the menu after restart",async({page})=>{
  await page.goto("./");
  await page.locator("[data-view=settings]").click();
  await page.selectOption("[name=lang]","en");
  await page.locator("#asp-settings button[type=submit]").click();
  await expect(page.getByRole("heading",{name:"Choose your discipline"})).toBeVisible();
  await expect(page.getByRole("button",{name:"Credits"})).toBeVisible();
});
