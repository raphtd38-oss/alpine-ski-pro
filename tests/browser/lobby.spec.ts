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
