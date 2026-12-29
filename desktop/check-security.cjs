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

const { gameProtocol } = require("./game-protocol.cjs");
const { mkdir, mkdtemp, writeFile, rm } = require("node:fs/promises");
const { join } = require("node:path");
const { tmpdir } = require("node:os");

test("reads a local menu from a path with accents, spaces and URL punctuation", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "Été #1 à 100% - "));
  t.after(() => rm(root, { force: true, recursive: true }));
  await mkdir(join(root, "assets"));
  const request = gameProtocol(root, assert.fail);
  for (const [file, type] of [
    ["index.html", "text/html"],
    ["assets/menu.js", "text/javascript"],
    ["assets/menu.css", "text/css"],
    ["assets/body.glb", "model/gltf-binary"],
    ["assets/logo.svg", "image/svg+xml"],
    ["assets/terrain.f32", "application/octet-stream"],
    ["assets/fonts.woff2", "font/woff2"],
  ]) {
    const bytes = Buffer.from([0x00, 0x7f, 0xfe, 0xff]);
    await writeFile(join(root, file), bytes);
    const url =
      "ski://game/" + (file === "index.html" ? "?discipline=SL" : file);
    const r = await request({ method: "GET", url });
    assert.equal(r.status, 200);
    assert.equal(r.headers.get("content-type").split(";")[0], type);
    assert.equal(r.headers.get("x-content-type-options"), "nosniff");
    assert.match(r.headers.get("content-security-policy"), /object-src 'none'/);
    assert.deepEqual(Buffer.from(await r.arrayBuffer()), bytes);
  }
});

test("rejects foreign origins, Windows devices and non-game files before reading", async () => {
  const request = gameProtocol(".", assert.fail);
  for (const target of [
    "https://game/index.html",
    "ski://game:80/index.html",
    "ski://game/%2f..%2fprofile.json",
    "ski://game/assets/%5cfoo.js",
    "ski://game/CON.txt",
    "ski://game/aux.css",
    "ski://game/assets/lpt1.js",
    "ski://game/secret.cjs",
    "ski://game/secret.key",
  ]) {
    assert.equal(
      (await request({ method: "GET", url: target })).status,
      403,
      target,
    );
  }
  assert.equal(
    (await request({ method: "POST", url: "ski://game/" })).status,
    403,
  );
});

test("missing and empty home pages report an error without exposing local paths", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "ski-test-"));
  t.after(() => rm(root, { force: true, recursive: true }));
  const events = [];
  const request = gameProtocol(root, (...args) => events.push(args));
  const page = { method: "GET", url: "ski://game/" };
  const missing = await request(page);
  assert.equal(missing.status, 404);
  const message = await missing.text();
  assert.ok(message.length > 0 && !message.includes(root));
  await writeFile(join(root, "index.html"), "");
  assert.equal((await request(page)).status, 500);
  assert.deepEqual(events, [
    ["ENOENT", "index.html"],
    ["EMPTY", "index.html"],
  ]);
});
