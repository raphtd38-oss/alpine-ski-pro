import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import pack from "../scripts/alpine-pack.json";

const folder = "public/assets/alpine";

describe("photographs of snow and rock", () => {
  it("are six, from public-domain sources", () => {
    expect(pack.license).toBe("CC0-1.0");
    expect(pack.textures.map((t) => t.key).sort()).toEqual(
      ["rock-arm", "rock-diffuse", "rock-normal", "snow-diffuse", "snow-normal", "snow-roughness"],
    );
    for (const { key, url, source, license, author } of pack.textures) {
      const snow = key.startsWith("snow-");
      expect(url).toMatch(/^https:\/\/dl\.polyhaven\.org\//);
      expect(url).toContain(snow ? "/1k/snow_02/" : "/1k/rock_face_03/");
      expect(source).toBe("https://polyhaven.com/a/" + (snow ? "snow_02" : "rock_face_03"));
      expect(license).toBe("CC0-1.0");
      expect(author).toContain(snow ? "Rob Tuytel" : "Dario Barresi");
    }
    expect(pack.textures.reduce((sum, t) => sum + t.bytes, 0)).toBeLessThan(4_500_000);
  });

  // The nine models of the first scenery came from another site at every build:
  // the day it stopped answering, nothing could be checked nor published.
  it("come with the repository, byte for byte, and alone", () => {
    expect(readdirSync(folder).sort()).toEqual(pack.textures.map((t) => t.key + ".jpg").sort());
    for (const { key, bytes, sha256 } of pack.textures) {
      const file = readFileSync(`${folder}/${key}.jpg`);
      expect(file.length, key).toBe(bytes);
      expect(createHash("sha256").update(file).digest("hex"), key).toBe(sha256);
    }
  });

  it("are never asked from another site by a build", () => {
    const { scripts } = JSON.parse(readFileSync("package.json", "utf8")) as { scripts: Record<string, string> };
    const steps = readdirSync(".github/workflows").map((name) => readFileSync(".github/workflows/" + name, "utf8")).join("\n");
    for (const name of ["prebuild", "build", "assets", "assets:verify"]) expect(scripts[name] ?? "", name).not.toMatch(/fetch|https?:/);
    for (const [, name] of steps.matchAll(/npm run ([\w:-]+)/g)) expect(scripts, name).toHaveProperty([name]);
    expect(steps).not.toContain("assets:alpine");
    expect(existsSync("scripts/fetch_alpine_assets.mjs")).toBe(false);
  });
});
