// The separate Electron ffmpeg archive uses the Chromium configuration.
// Do not silently fall back to the proprietary-codec build in electron.zip.
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { join, basename } from "node:path";
import { access, cp, mkdir, readFile, writeFile } from "node:fs/promises";
import { downloadArtifact } from "@electron/get";
import { extract } from "@electron-internal/extract-zip";
import lock from "./ffmpeg.json" with { type: "json" };

const sha = (data) => createHash("sha256").update(data).digest("hex");
const fileName = (path) =>
  path.endsWith("/.patches") ? "patches.txt" : basename(path);
const sources = (dir) => join(dir, "sources", "ffmpeg");
function check(value, expected, name) {
  if (!expected || value !== expected)
    throw Error("Unexpected FFmpeg file: " + name);
}

// Gitiles stamps its tar headers at download time. Check the listing and
// concatenated bytes separately, without ever unpacking the source tree.
function checkSource(archive) {
  const tar = (flag) =>
    execFileSync("tar", [flag, archive], { maxBuffer: 150_000_000 });
  check(
    sha(tar("-tzf").toString().replaceAll("\r\n", "\n")),
    lock.paths,
    archive,
  );
  check(sha(tar("-xOzf")), lock.contents, archive);
}
async function cached(name, url, validate) {
  const dir = join("release", ".cache-ffmpeg", lock.version);
  await mkdir(dir, { recursive: true });
  const path = join(dir, name);
  try {
    await access(path);
    await validate(path);
  } catch {
    const res = await fetch(url, { signal: AbortSignal.timeout(90000) });
    if (!res.ok) throw Error(url + " HTTP " + res.status);
    await writeFile(path, new Uint8Array(await res.arrayBuffer()));
    await validate(path);
  }
  return path;
}
const matches = (expected) => async (path) =>
  check(sha(await readFile(path)), expected, path);
async function sourcesFor(target, install) {
  const dir = sources(target);
  async function provide(name, url, validate) {
    if (install) {
      await mkdir(dir, { recursive: true });
      await cp(await cached(name, url, validate), join(dir, name));
    } else await validate(join(dir, name));
  }
  await provide(
    "ffmpeg.tar.gz",
    "https://chromium.googlesource.com/chromium/third_party/ffmpeg/+archive/" +
      lock.revision +
      ".tar.gz",
    checkSource,
  );
  const items = Object.entries(lock.inputs);
  for (let i = 0; i < items.length; i += 4)
    await Promise.all(
      items
        .slice(i, i + 4)
        .map(([path, expected]) =>
          provide(
            fileName(path),
            "https://raw.githubusercontent.com/electron/electron/v" +
              lock.version +
              "/" +
              path,
            matches(expected),
          ),
        ),
    );
}
export async function mediaLibrary(target, platform, install = false) {
  check(
    (await readFile(join(target, "version"), "utf8")).trim(),
    lock.version,
    "Electron version",
  );
  const name = platform === "win32" ? "ffmpeg.dll" : "libffmpeg.so";
  if (install) {
    const archive = await downloadArtifact({
      artifactName: "ffmpeg",
      version: lock.version,
      arch: "x64",
      platform,
      checksums: lock.archives,
    });
    await matches(lock.archives[basename(archive)])(archive);
    await extract(archive, { dir: target });
  }
  await matches(lock.libraries[name])(join(target, name));
  await sourcesFor(target, install);
}
