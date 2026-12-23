import { beforeAll, expect, it } from "vitest";
import { readFileSync } from "fs";
import { configureVenetoCourse, COURSES } from "../src/game/course";
import { playSuperG } from "./simulated-player";

beforeAll(async () => {
  (globalThis as { fetch: unknown }).fetch = async (u: URL) => {
    const b = readFileSync(u);
    return { ok: true, arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), json: async () => JSON.parse(b.toString()) };
  };
  await configureVenetoCourse(new URL("../public/terrain/", import.meta.url));
});

// On the course set before (designed at 1.6 g, side slope and jumps ignored) one
// of these sixteen runs was clean; docs/JALON1_PORTES.md has the whole table.
it.each(["keys", "mouse"] as const)("lets an imperfect player finish the Cortina Super-G with %s, without assistance", device => {
  const runs = Array.from({ length: 8 }, (_, i) => playSuperG({ device, reaction: .18, error: .05, seed: i + 1 }));
  console.log(`Simulated players ${device}: ${runs.map(r => r.finished ? r.time.toFixed(1) : `${r.passed}p`).join(" ")}`);
  const clean = runs.filter(r => r.finished && r.passed === COURSES.SG.gates.length);
  expect(clean.length).toBeGreaterThanOrEqual(6);
}, 180000);
