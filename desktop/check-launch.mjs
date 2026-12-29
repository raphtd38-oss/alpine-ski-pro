// Fast launch check on the installed Windows application in a disposable
// runner, or the Linux build with an isolated XDG profile.
import { _electron } from "playwright";
import { join, resolve } from "node:path";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import assert from "node:assert/strict";

const windows = process.platform === "win32";
if (windows && process.env.RUNNER_ENVIRONMENT !== "github-hosted")
  throw Error(
    "Run the Windows installation check on a disposable GitHub runner only",
  );
if (!windows && process.platform !== "linux")
  throw Error("Unsupported platform");
const executablePath = windows
  ? join(
      process.env.LOCALAPPDATA,
      "Programs",
      "Alpine Ski Pro",
      "Alpine Ski Pro.exe",
    )
  : resolve("release/linux-full/electron");
const profile = windows ? null : await mkdtemp(resolve("release/qa été #1 - "));
const args = [];
if (!windows && process.argv.includes("--ci-no-sandbox"))
  args.push("--no-sandbox");
const options = {
  executablePath,
  timeout: 60000,
  env: profile ? { ...process.env, XDG_CONFIG_HOME: profile } : process.env,
};

async function checkLaunch(compatibility) {
  const app = await _electron.launch({
    ...options,
    args: compatibility ? [...args, "--ski-compat"] : args,
  });
  try {
    const page = await app.firstWindow();
    await page.waitForSelector("#asp-race", { timeout: 30000 });
    assert.equal(await page.locator("[data-course]").count(), 4);
    assert.deepEqual(
      await page.evaluate(() => [
        location.href,
        typeof window.require,
        typeof window.process,
        typeof window.desktop?.display,
      ]),
      ["ski://game/", "undefined", "undefined", "function"],
    );
    await page.locator('[data-course="SL"]').click();
    assert.ok(await page.locator("#asp-race").isEnabled());
    assert.equal(
      await app.evaluate(({ app }) =>
        app.commandLine.hasSwitch("disable-gpu-compositing"),
      ),
      compatibility,
    );
    if (compatibility) {
      assert.equal(
        (await page.evaluate(() => window.desktop.display())).mode,
        "windowed",
      );
      assert.equal(
        await page.evaluate(() => localStorage.getItem("launch-check")),
        "preserved",
      );
    } else {
      await page.evaluate(() =>
        localStorage.setItem("launch-check", "preserved"),
      );
    }
    const root = await app.evaluate(({ app }) => app.getPath("userData"));
    const log = await readFile(join(root, "demarrage.log"), "utf8");
    assert.ok(log.trimEnd().endsWith("Menu prêt"));
    await page.screenshot({
      path: resolve(
        "release",
        compatibility ? "test-compat.png" : "test-menu.png",
      ),
    });
    console.log(
      "Menu and ski selection OK",
      compatibility ? "compatibility" : "normal",
    );

    if (!compatibility) return;
    // Simulate the old silent HTTP error during the next window creation.
    // Intercept the native dialog in this test process only.
    await app.evaluate(({ dialog, protocol }) => {
      protocol.unhandle("ski");
      protocol.handle("ski", () => new Response(null, { status: 404 }));
      dialog.showMessageBox = (_, options) => {
        globalThis.diagnostic = {
          message: options.message,
          code: options.detail.split("\n")[0],
        };
        return new Promise(() => {});
      };
    });
    const windowCreated = app.waitForEvent("window");
    await page.evaluate(() => {
      void window.desktop.apply({ mode: "windowed", size: "1280x720" });
    });
    await windowCreated;
    const diagnostic = await app.evaluate(async () => {
      for (let i = 0; i < 100 && !globalThis.diagnostic; i++)
        await new Promise((resolve) => setTimeout(resolve, 100));
      return globalThis.diagnostic;
    });
    assert.ok(diagnostic?.message);
    assert.match(diagnostic.code, /^Code (MENU|PAGE-|CHARGEMENT)/);
    console.log("Empty 404 detected", diagnostic.code);
  } finally {
    await app.close();
  }
}

try {
  await checkLaunch(false);
  await checkLaunch(true);
} finally {
  if (profile) await rm(profile, { recursive: true, force: true });
}
