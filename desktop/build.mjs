import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { cp, readFile, writeFile, rm, mkdir } from "node:fs/promises";
import { resolve } from "node:path";

const platform = process.argv.includes("win32") ? "win32" : process.platform;
if (!["linux", "win32"].includes(platform))
  throw Error("Windows or Linux x64 build only");
const edition = process.argv.includes("--demo") ? "demo" : "full";
const windows = platform === "win32";
const title = "Alpine Ski Pro" + (edition === "demo" ? " Demo" : "");
const { version } = JSON.parse(await readFile("package.json", "utf8"));
const { storeURL } = JSON.parse(
  await readFile("commercial/config.json", "utf8"),
);
const build = Number(process.env.GITHUB_RUN_NUMBER || 0);
if (!Number.isInteger(build) || build < 0 || build > 65535)
  throw Error("Invalid build number");
const revision = version + "." + build;
const target = resolve("release", platform + "-" + edition);
const root = resolve(target, "resources/app");
const run = (file, ...args) => execFileSync(file, args, { stdio: "inherit" });
const npm = (...args) =>
  run(process.execPath, process.env.npm_execpath, ...args);
if (!existsSync("desktop/node_modules/@electron/get"))
  npm("ci", "--prefix", "desktop", "--no-audit");
npm("run", "build:" + edition);
const { downloadArtifact } = await import("@electron/get");
const { extract } = await import("@electron-internal/extract-zip");
const archive = await downloadArtifact({
  artifactName: "electron",
  version: "45.8.2",
  arch: "x64",
  platform,
  checksums: {
    "electron-v45.8.2-win32-x64.zip":
      "995589212d0daceb6e37e828dcc565765c343aba9bf2b7acbc4f912c8b1be3b3",
    "electron-v45.8.2-linux-x64.zip":
      "fac4e412c83c71d4fe78c098aba46486db84e76e7511bce28dfe914ee2c737a3",
  },
});
await rm(target, { recursive: true, force: true });
await mkdir(target, { recursive: true });
await extract(archive, { dir: target });
const { mediaLibrary } = await import("./ffmpeg.mjs");
await mediaLibrary(target, platform, true);
await rm(resolve(target, "resources/default_app.asar"), { force: true });
await cp("release/" + edition, resolve(root, "game"), { recursive: true });
for (const f of [
  "main.cjs",
  "security.cjs",
  "preload.cjs",
  "game-protocol.cjs",
])
  await cp("desktop/" + f, resolve(root, f));
await writeFile(
  resolve(root, "package.json"),
  JSON.stringify({
    name: "alpine-ski-pro-" + edition,
    productName: title,
    version,
    main: "main.cjs",
    storeURL,
  }),
);
if (windows) {
  const { NtExecutable, NtExecutableResource, Resource, Data } =
    await import("resedit");
  const source = resolve(target, "electron.exe");
  const exe = NtExecutable.from(await readFile(source), { ignoreCert: true });
  const res = NtExecutableResource.from(exe);
  const icons = Data.IconFile.from(
    await readFile("desktop/icon.ico"),
  ).icons.map((i) => i.data);
  const group = Resource.IconGroupEntry.fromEntries(res.entries)[0];
  Resource.IconGroupEntry.replaceIconsForResource(
    res.entries,
    group.id,
    group.lang,
    icons,
  );
  const info = Resource.VersionInfo.fromEntries(res.entries)[0];
  info.setFileVersion(revision, 1033);
  info.setProductVersion(revision, 1033);
  info.setStringValues(
    { lang: 1033, codepage: 1200 },
    {
      FileDescription: title,
      ProductName: title,
      CompanyName: "Alpine Ski Pro",
      InternalName: title,
      OriginalFilename: title + ".exe",
    },
  );
  info.outputToResourceEntries(res.entries);
  res.outputResource(exe);
  await writeFile(resolve(target, title + ".exe"), Buffer.from(exe.generate()));
  await rm(source);
  const flag = process.platform === "win32" ? "/" : "-";
  if (process.argv.includes("win32"))
    run(
      process.env.MAKENSIS || "makensis",
      flag + "V2",
      flag + "DTITLE=" + title,
      flag + "DREVISION=" + revision,
      flag + "DEDITION=" + edition,
      "desktop/install.nsi",
    );
}
console.log(title, revision, target);
