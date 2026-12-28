const test = require("node:test");
const assert = require("node:assert/strict");
const { display, resource } = require("./security.cjs");
test("restrict scheme to local game files", () => {
  assert.equal(resource("ski://game/?discipline=SL"), "index.html");
  assert.equal(resource("ski://game/assets/b-55.woff2"), "assets/b-55.woff2");
  for (const url of [
    "https://game/",
    "ski://x/",
    "ski://user@game/",
    "ski://game/%2e%2e%5csecret",
    "ski://game/%2F..%2Fsecret",
    "ski://game/C:",
    "ski://game/%",
    "ski://game/.env",
  ])
    assert.equal(resource(url), null, url);
});
test("reject unknown modes and strip extra IPC fields", () => {
  assert.equal(display({ mode: "windowed", size: "2x1000" }), null);
  assert.equal(display({ mode: "unknown", size: "1280x720" }), null);
  assert.deepEqual(
    display({ mode: "borderless", size: "1280x720", webPreferences: {} }),
    { mode: "borderless", size: "1280x720" },
  );
});
