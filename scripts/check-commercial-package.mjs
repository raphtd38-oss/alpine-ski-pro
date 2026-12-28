import { test } from "node:test";
import assert from "node:assert/strict";
import { cp, mkdtemp, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { auditPackage } from "./commercial-audit.mjs";

test("Reject unreviewed content or a missing credit without modifying the build", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "alpine-audit-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await cp("release/demo", dir, { recursive: true });
  await auditPackage(dir, "demo");
  for (const name of [
    "menu.mp3",
    "unknown.wav",
    "open-data/wengen.json",
    "assets/extra.glb",
  ]) {
    await writeFile(join(dir, name), "test");
    await assert.rejects(auditPackage(dir, "demo"), /Unreviewed file/);
    await rm(join(dir, name));
  }
  const database = join(dir, "open-data/planai.json");
  await writeFile(database, "{}");
  await assert.rejects(auditPackage(dir, "demo"), /Incorrect open database/);
  const license = join(dir, "licenses/ODbL-1.0.txt");
  await writeFile(license, "changed");
  await assert.rejects(auditPackage(dir, "demo"), /Review changed asset/);
  await rm(license);
  await assert.rejects(auditPackage(dir, "demo"), /Missing: licenses\/ODbL/);
});
