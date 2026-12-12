import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const git = (...args) => execFileSync("git", args, { cwd: root, encoding: "utf8" }).trimEnd();
const status = readFileSync(new URL("../docs/STATUS.md", import.meta.url), "utf8");
const sections = status.split(/^## /m);
const handoff = sections[1]?.trimEnd();
if (!handoff) throw new Error("La première rubrique de docs/STATUS.md doit contenir la passation.");

console.log("Copie de travail");
console.log(git("status", "--short", "--branch"));
console.log(git("log", "-1", "--format=%h %s"));
console.log("\nCopies de travail Git");
console.log(git("worktree", "list"));
console.log("\nDernière passation enregistrée dans docs/STATUS.md");
console.log(handoff);
