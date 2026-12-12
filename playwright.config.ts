import { defineConfig } from "@playwright/test";

const requestedPort = process.env.ALPINE_E2E_PORT;
const port = Number(requestedPort ?? 5173);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error("ALPINE_E2E_PORT doit être un port TCP entre 1 et 65535.");
}
const baseURL = `http://127.0.0.1:${port}`;

export default defineConfig({
  testDir: "./tests/browser",
  timeout: 180000,
  workers: 1,
  use: {
    baseURL,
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
    command: `npm run dev -- --port ${port} --strictPort`,
    url: baseURL,
    reuseExistingServer: !process.env.CI && requestedPort === undefined,
    timeout: 30000,
  },
});
