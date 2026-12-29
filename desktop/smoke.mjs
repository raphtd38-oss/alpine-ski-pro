// Run from the repository root, against a built copy. The test never opens
// the player's Windows profile. The launcher must run on the target OS.
import { _electron } from "playwright";
import { resolve } from "node:path";
import { mkdtemp, rm } from "node:fs/promises";
import assert from "node:assert/strict";
if (process.platform !== "linux")
  throw Error("Isolated profile smoke test currently supports Linux only");
const profile = await mkdtemp(resolve("release", "qa-"));
const args = ["--enable-unsafe-swiftshader", "--disable-dev-shm-usage"];
if (process.argv.includes("--ci-no-sandbox")) args.push("--no-sandbox");
const opts = {
  executablePath: resolve("release/linux-demo/electron"),
  env: { ...process.env, XDG_CONFIG_HOME: profile },
  args,
  timeout: 60000,
};
const logged = [];
const app = await _electron.launch(opts);
try {
  let page = await app.firstWindow();
  await page.waitForSelector("#asp-race");
  assert.equal(await page.locator("[data-course]").count(), 1);
  assert.deepEqual(
    await page.evaluate(() => [typeof window.require, typeof window.process]),
    ["undefined", "undefined"],
  );
  const rightsRequests = [];
  page.on("request", (r) => {
    if (!r.url().startsWith("ski://game/")) rightsRequests.push(r.url());
  });
  await page.locator("[data-view=credits]").click();
  const credits = page.locator("#asp-notices details");
  assert.equal(await credits.count(), 17);
  await credits.evaluateAll((rows) => rows.forEach((row) => (row.open = true)));
  await page.waitForFunction(() =>
    [...document.querySelectorAll("#asp-notices pre")].every(
      (p) => p.textContent.length > 200,
    ),
  );
  const sources = await page.locator("#asp-notices").textContent();
  for (const text of [
    "Open Database License",
    "GNU LESSER GENERAL PUBLIC LICENSE",
    "© OpenStreetMap contributors",
    "CC BY 3.0 AT",
    "ffmpeg.tar.gz",
  ])
    assert.ok(sources.includes(text), text);
  assert.deepEqual(rightsRequests, []);
  console.log("17 offline notices displayed");
  await page.goto("ski://game/?discipline=GS&terrain=profile&quality=low");
  await page.waitForSelector("#asp-race");
  await page.locator("[data-view=settings]").click();
  await page.selectOption("[name=quality]", "minimum");
  await page.selectOption("[name=assist]", "automatic");
  await page.locator("#asp-settings button[type=submit]").click();
  assert.equal(
    await page.evaluate(() =>
      window.desktop.apply({ mode: "windowed", size: "2x1000" }),
    ),
    false,
  );
  for (const mode of ["borderless", "fullscreen", "windowed"]) {
    const ready = app.waitForEvent("window");
    await page.evaluate((mode) => {
      void window.desktop.apply({ mode, size: "1280x720" });
    }, mode);
    page = await ready;
    await page.waitForSelector("#asp-race");
    assert.equal(
      await page.evaluate(async () => (await window.desktop.display()).mode),
      mode,
    );
    assert.equal(
      await app.evaluate(({ BrowserWindow }) =>
        BrowserWindow.getAllWindows()[0].isFullScreen(),
      ),
      mode === "fullscreen",
    );
  }
  page.on("pageerror", (err) => logged.push(err.message));
  page.on("console", (m) => {
    if (m.type() === "error") logged.push(m.text().slice(0, 200));
  });
  page.on("response", (r) => {
    if (!r.ok()) logged.push(r.url());
  });
  page.on("request", (r) => {
    if (r.url().startsWith("http")) logged.push(r.url());
  });
  await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()[0].setSize(760, 480),
  );
  await page.goto("ski://game/?renderer=webgl2");
  await page.locator("#asp-race").click();
  await page.waitForSelector("#loading", {
    state: "detached",
    timeout: 150000,
  });
  await page.waitForSelector("#game");
  await page.keyboard.press("r");
  await page.waitForFunction(
    () => document.querySelector("#gates")?.textContent.includes("61"),
    null,
    { timeout: 120000 },
  );
  await page.screenshot({ path: "release/test-start.png", timeout: 120000 });
  assert.deepEqual(logged, []);
} finally {
  await app.close();
}
const reopened = await _electron.launch(opts);
try {
  const page = await reopened.firstWindow();
  await page.waitForSelector("#asp-race");
  const stored = await page.evaluate(() =>
    JSON.parse(localStorage.getItem("alpine-ski-pro:settings:v1")),
  );
  assert.equal(stored.assist, "automatic");
  assert.equal(stored.graphics.preset, "minimum");
  await page.locator("#asp-quit").click();
} finally {
  await reopened.close().catch(() => {});
  await rm(profile, { recursive: true, force: true });
}
