import { test, expect, type Page } from "@playwright/test";

async function openRecords(page: Page) {
  await page.addInitScript(() => {
    const run = { valid: true, missed: 0, date: "2026-12-22", course: "GS", equipment: "GS" };
    const configuration = {
      setup: { length: 1.98, radius: 34.5, flex: 95, edgeAngle: 87.5 },
      weather: "overcast", pace: "race",
    };
    localStorage.setItem("alpine-ski-pro:gs-measured:v2:finish-v4", JSON.stringify({
      version: 1, name: "Raph", xp: 250, completed: 2,
      records: { GS: [
        { ...run, time: 66.752, splits: [20, 45.501], configuration },
        { ...run, time: 65.509, splits: [21, 44.251] },
        { ...run, time: 10, splits: [], valid: false },
      ] },
    }));
    localStorage.setItem("alpine-ski-pro:dh-measured:v2:finish-v4", JSON.stringify({
      version: 1, records: { DH: [{ ...run, course: "DH", equipment: "DH", time: 80, splits: [] }] },
    }));
    localStorage.setItem("alpine-ski-pro:sl-measured:v2:finish-v4", "{");
  });
  await page.goto("./");
  await expect(page.locator("[data-course=GS] .asp-card-best")).toContainText("01:05.50");
  await page.getByRole("button", { name: "Records", exact: true }).click();
}

test("a local run can be compared sector by sector and copied to the ski workshop", async ({page}) => {
  const errors: string[] = [];
  page.on("pageerror", e => errors.push(e.message));
  await openRecords(page);
  await expect(page.locator("[data-event=GS]")).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#asp-copy-setup")).toHaveCount(0);
  await expect(page.locator("#asp-run option")).toHaveCount(2);
  await page.locator("#asp-run").selectOption("1");
  const rows = page.locator(".asp-sectors tbody tr");
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(0)).toContainText("−1.00");
  await expect(rows.nth(1)).toContainText("P5 → P10");
  await expect(rows.nth(1)).toContainText("+2.25");
  await expect(page.locator(".asp-sector-focus")).toContainText("P5 → P10 · +2.25 s");
  await expect(rows.nth(2)).toContainText("00:21.25");
  await expect(page.locator("#asp-run-setup")).toContainText("Ciel couvert · Course");
  await page.locator("#asp-reference").selectOption("ideal");
  await expect(page.locator("#asp-reference option:checked")).toContainText("01:04.50");
  await expect(rows.nth(0)).toContainText("0.00");
  await page.screenshot({path:test.info().outputPath("records.png"),fullPage:true});
  await page.locator("#asp-copy-setup").click();
  await expect(page.locator("[data-gear=GS]")).toHaveAttribute("aria-selected", "true");
  await expect(page.locator("#asp-out-radius")).toHaveText("34,5 m");
  await expect(page.locator("#asp-setup-status")).toContainText("non enregistré");
  const settings = () => page.evaluate(() => JSON.parse(localStorage.getItem("alpine-ski-pro:settings:v1") ?? "null"));
  expect(await settings()).toBeNull();
  await page.getByRole("button", {name: "ENREGISTRER LE RÉGLAGE"}).click();
  expect(await settings()).toMatchObject({
    weather: "clear", pace: "calm", setups: { GS: { length: 1.98, radius: 34.5, flex: 95, edgeAngle: 87.5 } },
  });
  await page.reload();
  await page.locator("[data-course=GS]").click();
  await expect(page.locator(".asp-sel-facts")).toContainText("198 cm");
  await expect(page.locator("#game")).toBeHidden();
  expect(errors).toEqual([]);
});

test("records remain usable on a phone and do not mix courses or archive versions", async ({page}) => {
  await page.setViewportSize({width: 360, height: 740});
  await openRecords(page);
  await page.locator("#asp-run").selectOption("1");
  await expect(page.locator("[data-event=DH] b")).toHaveText("—");
  await expect(page.locator(".asp-sectors")).toBeVisible();
  expect(await page.locator("#app").evaluate(e => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(1);
  await page.screenshot({path:test.info().outputPath("mobile-records.png")});
  await page.locator("[data-event=SL]").click();
  await expect(page.locator(".asp-times-empty")).toContainText("Schladming");
  await expect(page.locator("#asp-run")).toHaveCount(0);
  await page.locator("[data-event=GS]").click();
  await page.locator("#asp-run").focus();
  await page.keyboard.press("Escape");
  await expect(page.locator("[data-view=race]")).toBeFocused();
});

test("cancelling an imported ski restores the draft, even if saving is blocked", async ({page}) => {
  await openRecords(page);
  await page.locator("[data-view=gear]").click();
  await page.locator("[data-gear=GS]").click();
  await page.getByRole("slider", {name: "Rayon de cote"}).fill("33");
  await page.locator("[data-view=records]").click();
  await page.locator("#asp-run").selectOption("1");
  await page.locator("#asp-copy-setup").click();
  await page.evaluate(() => {
    Storage.prototype.setItem = () => { throw new DOMException("full", "QuotaExceededError"); };
  });
  await page.getByRole("button", {name: "ENREGISTRER LE RÉGLAGE"}).click();
  await expect(page.locator("#asp-setup-status")).toContainText("Stockage indisponible");
  await page.getByRole("button", {name: "Annuler la copie"}).click();
  await expect(page.locator("#asp-out-radius")).toHaveText("33,0 m");
  await page.locator("[data-view=race]").click();
  await page.locator("[data-course=GS]").click();
  await expect(page.locator(".asp-sel-facts")).toContainText("193 cm");
});

test("lobby saves pace and steering without entering a race", async ({ page }) => {
  await page.goto("./");
  await page.locator("[data-view=settings]").click();
  await page.locator("[name=pace]").selectOption("relaxed");
  await page.locator("[name=steering]").selectOption("mouse");
  await page.getByRole("button", {name:"ENREGISTRER"}).click();
  await page.reload();
  await page.locator("[data-view=settings]").click();
  await expect(page.locator("[name=pace]")).toHaveValue("relaxed");
  await expect(page.locator("[name=steering]")).toHaveValue("mouse");
});

test("only the top run with a matching ghost offers to watch the measured course", async ({ page }) => {
  await page.addInitScript(() => {
    const first = { valid: true, missed: 0, date: "2026-12-22", course: "SG", equipment: "SG", time: 87, splits: [40] };
    localStorage.setItem("alpine-ski-pro:cortina-2026:veneto-lidar-v5", JSON.stringify({
      version: 1, records: { SG: [first, { ...first, time: 90 }] },
      ghosts: { SG: { time: 87, external: true } },
    }));
  });
  await page.goto("./");
  await page.locator("[data-view=records]").click();
  await expect(page.locator("#asp-watch-best")).toBeVisible();
  await page.locator("#asp-run").selectOption("1");
  await expect(page.locator("#asp-watch-best")).toHaveCount(0);
  await page.locator("#asp-run").selectOption("0");
  await page.route(/discipline=SG&launch=record/, r => r.fulfill({ contentType: "text/html", body: "record" }));
  await page.locator("#asp-watch-best").click();
  await expect(page).toHaveURL(/discipline=SG&launch=record&terrain=veneto/);
});
