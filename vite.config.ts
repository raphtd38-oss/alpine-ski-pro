import { defineConfig } from "vitest/config";
export default defineConfig({
  base: "./",
  build: { target: "es2022", chunkSizeWarningLimit: 1600 },
  server: { host: "0.0.0.0" },
  // Many unit tests ski a whole course at 120 Hz: 3 to 4 s on the CI machines,
  // over 5 s on a slow one, where Vitest's default limit then failed a test
  // whose race was right. The limit only has to catch a run that never ends.
  test: { testTimeout: 30_000 },
});
