import { auditPackage } from "../scripts/commercial-audit.mjs";
import { mediaLibrary } from "./ffmpeg.mjs";
import { readFile, readdir } from "node:fs/promises";
import assert from "node:assert/strict";
import { NtExecutable, NtExecutableResource, Resource } from "resedit";
import { join } from "node:path";

const { version } = JSON.parse(await readFile("package.json", "utf8"));
for (const edition of ["demo", "full"]) {
  const dir = join("release", "win32-" + edition);
  const product = "Alpine Ski Pro" + (edition === "demo" ? " Demo" : "");
  await mediaLibrary(dir, "win32");
  const file = await readFile(join(dir, product + ".exe"));
  const exe = NtExecutable.from(file);
  const res = NtExecutableResource.from(exe);
  assert.equal(exe.is32bit(), false);
  const info = Resource.VersionInfo.fromEntries(res.entries)[0];
  const labels = info.getStringValues({ lang: 1033, codepage: 1200 });
  assert.equal(labels.ProductName, product);
  assert.equal(
    labels.FileVersion,
    version + "." + (process.env.GITHUB_RUN_NUMBER || 0),
  );
  assert.ok(
    Resource.IconGroupEntry.fromEntries(res.entries)[0].getIconItemsFromEntries(
      res.entries,
    ).length >= 5,
  );
  const app = join(dir, "resources", "app");
  assert.deepEqual((await readdir(app)).sort(), [
    "game",
    "game-protocol.cjs",
    "main.cjs",
    "package.json",
    "preload.cjs",
    "security.cjs",
  ]);
  await auditPackage(join(app, "game"), edition);
  assert.deepEqual(
    await readFile(join(dir, "LICENSE")),
    await readFile("docs/licenses/Electron-MIT.txt"),
  );
  const credits = await readFile(join(dir, "LICENSES.chromium.html"), "utf8");
  assert.match(credits, /ffmpeg/i);
  assert.match(credits, /GNU LESSER GENERAL PUBLIC LICENSE/);
  const files = await readdir(join(app, "game"), { recursive: true });
  for (const name of files)
    assert.doesNotMatch(name, /(\.map|\.mp3|\.env|\.pem|\.key)$/i);
  assert.equal(
    files.filter((f) => f.endsWith(".f32")).length,
    edition === "demo" ? 1 : 4,
  );
  assert.ok(files.includes(join("terrain", "planai.f32")));
  if (edition === "demo")
    assert.ok(files.every((f) => !/(cortina|adelboden|wengen)/i.test(f)));
  for (const f of files.filter((f) => f.endsWith(".js"))) {
    const code = await readFile(join(app, "game", f), "utf8");
    assert.ok(
      !code.includes("window.__ski") &&
        !code.includes("https://developer.playcanvas.com/assets/modules/ammo/"),
    );
  }
  console.log(
    product,
    labels.FileVersion,
    files.length,
    "entries, 64-bit, icon and edition OK",
  );
}
