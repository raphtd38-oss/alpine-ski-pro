import { test, expect } from "@playwright/test";
import type { Field as FieldType } from "../../src/game/rivals";

/** The racers to beat, read from the game's own module. */
const leader = (page: import("@playwright/test").Page, circuit: 0 | 1 | 2) => page.evaluate(async c => {
  const { Field } = await import(/* @vite-ignore */ new URL("/src/game/rivals.ts", location.href).href);
  const { formatTime } = await import(/* @vite-ignore */ new URL("/src/game/race.ts", location.href).href);
  const { name, time } = (new Field("GS", c) as FieldType).leader;
  return { name, time: formatTime(time) as string };
}, circuit);

test("a giant slalom against 26 racers, from the time to beat to the next circuit", async ({ page }) => {
  test.setTimeout(300000);
  const errors: string[] = []; page.on("pageerror", e => errors.push(e.message));
  await page.goto("/?quality=low&renderer=webgl2&discipline=GS");
  await expect(page.locator("#loading")).toHaveCount(0, { timeout: 120000 });
  const first = await leader(page, 0);
  await expect(page.locator("#event-target")).toHaveText(`${first.name} ${first.time}`);
  await expect(page.locator("#event-circuit")).toHaveText("Régional");

  await page.evaluate(() => { const api = (window as any).__ski; api.start(false, true); api.freezeSimulation(true); });
  await expect(page.locator("#split")).toContainText(`À BATTRE ${first.name}`);
  await page.evaluate(() => { (window as any).__ski.auditDescent(4000); });
  await expect(page.locator("#chase-row")).toContainText("1er");
  await page.evaluate(() => (window as any).__ski.freezeSimulation(false));

  // The automatic pilot wins: the list, then the circuit this podium opens.
  await expect(page.locator(".modal-results")).toBeVisible({ timeout: 120000 });
  await expect(page.locator(".ranking > div")).toHaveCount(8);
  await expect(page.locator(".ranking .me .rank")).toHaveText("1");
  await expect(page.locator(".ranking > div").nth(1)).toContainText(first.name);
  await expect(page.locator(".result-next")).toContainText("Circuit National ouvert");

  // The circuit is kept, and the one before stays open.
  await page.reload();
  await expect(page.locator("#loading")).toHaveCount(0, { timeout: 120000 });
  const next = await leader(page, 1);
  await expect(page.locator("#event-circuit select option")).toHaveText(["Régional", "National"]);
  await expect(page.locator("#event-target")).toHaveText(`${next.name} ${next.time}`);
  await page.locator("#event-circuit select").selectOption({ label: "Régional" });
  await expect(page.locator("#event-target")).toHaveText(`${first.name} ${first.time}`);

  await page.goto("/");
  await page.locator("[data-course=GS]").click();
  await expect(page.locator("#asp-target")).toContainText(first.name);
  await page.locator("#asp-circuit").selectOption({ label: "National" });
  await expect(page.locator("#asp-target")).toContainText(next.name);
  await page.getByRole("button", { name: "Records" }).click();
  await expect(page.locator("[data-rank=GS]")).toContainText("Circuit National");
  expect(errors).toEqual([]);
});

// The picture used to be taken before the frame was drawn, from a canvas the
// browser had already emptied: the screen blinked between black and blue.
test("the giant screen films the skier", async ({ page }) => {
  test.setTimeout(300000);
  await page.setViewportSize({ width: 640, height: 360 });
  await page.addInitScript(() => {
    const make = document.createElement.bind(document), made: HTMLCanvasElement[] = (window as any).canvases = [];
    document.createElement = ((name: string, options?: ElementCreationOptions) => {
      const element = make(name, options);
      if (element instanceof HTMLCanvasElement) made.push(element);
      return element;
    }) as typeof document.createElement;
  });
  await page.goto("/?quality=high&renderer=webgl2&discipline=GS");
  await expect(page.locator("#loading")).toHaveCount(0, { timeout: 120000 });
  await page.evaluate(() => {
    const api = (window as any).__ski; api.start(false, true); api.freezeSimulation(true);
    for (let k = 0; k < 60 && api.getCourse().length - api.getState().z > 150; k++) api.auditDescent(4000, 240);
    api.freezeSimulation(false);
  });
  // The middle of the picture: snow, gates and skier, on several frames in a row.
  for (let k = 0; k < 3; k++) {
    await page.waitForTimeout(700);
    const light = await page.evaluate(() => {
      const screen = ((window as any).canvases as HTMLCanvasElement[]).filter(c => c.width === 1024 && c.height === 576).at(-1)!;
      const { data } = screen.getContext("2d")!.getImageData(40, 100, 380, 280);
      let sum = 0, low = 255, high = 0;
      for (let i = 0; i < data.length; i += 4) { const v = (data[i] + data[i + 1] + data[i + 2]) / 3; sum += v; low = Math.min(low, v); high = Math.max(high, v); }
      return { mean: sum / (data.length / 4), range: high - low };
    });
    expect(light.mean).toBeGreaterThan(90);
    expect(light.range).toBeGreaterThan(40);
  }
});
