import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "./tests/browser",
  // A guard against a check that hangs, not a measure of the game: without a graphics card a
  // picture takes 0.2 to 1.2 s, and GitHub's machines are up to twice as slow as one another.
  timeout: 300000,
  workers: 1,
  // In its log, GitHub shows how long each check took: that is how one sees which come near the limit.
  reporter: process.env.CI ? "list" : "line",
  use: {
    baseURL: "http://127.0.0.1:5173",
    viewport: { width: 1100, height: 720 },
    launchOptions: {
      executablePath: process.env.CHROMIUM_PATH || undefined,
      args: [
        "--no-sandbox",
        "--enable-unsafe-swiftshader",
        "--disable-dev-shm-usage",
      ],
    },
    screenshot: "only-on-failure",
  },
  webServer: {
    command: "npm run dev -- --port 5173",
    url: "http://127.0.0.1:5173",
    reuseExistingServer: !process.env.CI,
    timeout: 30000,
  },
});
