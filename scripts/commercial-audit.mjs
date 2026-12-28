// Reviewed, edition-independent hashes are distinct from the generated inventory.
// A green result checks package contents. It does not certify title to the game.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import { join, relative } from "node:path";
import reviewed from "../commercial/pc-files.json" with { type: "json" };
import notices from "../commercial/notices.json" with { type: "json" };
import { records, sitesFor } from "./open-data.mjs";

export async function auditPackage(dir, edition) {
  const sites = sitesFor(edition);
  const expected = new Set(
    Object.keys(reviewed).filter(
      (f) =>
        edition === "full" ||
        !/^(?:mountains|terrain)\/(?:cortina|adelboden|wengen)/.test(f),
    ),
  );
  for (const site of sites) expected.add("open-data/" + site + ".json");
  expected.add("index.html");
  assert.deepEqual(
    [...expected].filter((f) => f.startsWith("licenses/")).sort(),
    notices.map((n) => "licenses/" + n + ".txt").sort(),
    "Credits and packaged licences disagree",
  );
  const files = await readdir(dir, { recursive: true, withFileTypes: true });
  for (const entry of files) {
    if (entry.isDirectory()) continue;
    const path = join(entry.parentPath, entry.name);
    const file = relative(dir, path).replaceAll("\\", "/");
    assert.ok(entry.isFile(), "Unsupported entry: " + file);
    if (/^assets\/[\w-]+\.(?:js|css)$/.test(file)) continue;
    assert.ok(expected.delete(file), "Unreviewed file: " + file);
    if (reviewed[file]) {
      const digest = createHash("sha256")
        .update(await readFile(path))
        .digest("hex");
      assert.equal(digest, reviewed[file], "Review changed asset: " + file);
    }
  }
  assert.equal(expected.size, 0, "Missing: " + [...expected].join(", "));
  let houses = 0;
  for (const site of sites) {
    const data = await records(dir, site);
    const actual = JSON.parse(
      await readFile(join(dir, "open-data", site + ".json"), "utf8"),
    );
    assert.deepEqual(actual, data, "Incorrect open database: " + site);
    houses += data.houses.length;
  }
  console.log(
    edition,
    notices.length,
    "licences and notices,",
    sites.length,
    "axes,",
    houses,
    "houses checked",
  );
}
if (import.meta.main) {
  for (const mode of ["demo", "full"])
    await auditPackage(join("release", mode), mode);
}
