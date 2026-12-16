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

test("pilot assistance slider accepts every percent and persists the exact value", async ({page}) => {
  await page.goto("./");
  await page.getByRole("button",{name:"Paramètres",exact:true}).click();
  const assistance=page.getByRole("slider",{name:"Assistance au pilotage"});
  await expect(assistance).toHaveAttribute("min","0");
  await expect(assistance).toHaveAttribute("max","100");
  await expect(assistance).toHaveAttribute("step","1");
  await expect(assistance).toHaveValue("0");
  await assistance.fill("32");
  await assistance.press("ArrowRight");
  await expect(assistance).toHaveValue("33");
  await expect(page.locator("#asp-assist-value")).toHaveText("33 %");
  await assistance.fill("100");
  await expect(page.locator("#asp-assist-value")).toHaveText("100 % · Pilote automatique");
  await assistance.fill("33");
  await page.getByRole("button",{name:"ENREGISTRER"}).click();
  await page.reload();
  await page.getByRole("button",{name:"Paramètres",exact:true}).click();
  await expect(assistance).toHaveValue("33");
});
