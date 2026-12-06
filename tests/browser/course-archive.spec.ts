import { expect, test } from "@playwright/test";
import type { Frame, Result } from "../../src/game/types";

test("a returning racer can save and reload the new ghost beside a full previous archive", async ({ page }) => {
  await page.goto("/icon.svg", { waitUntil: "commit" });
  const report = await page.evaluate(async () => {
    const storageModule = "/src/game/storage.ts";
    const { Progress } = await import(/* @vite-ignore */ storageModule);
    const oldKey = "alpine-ski-pro:cortina-2026:42g-v3";
    const newKey = "alpine-ski-pro:cortina-2026:profil-v1";
    const frame: Frame = { t: 0, x: 1, z: 3, heading: 0, edge: 0, height: 0, tuck: 0, fallen: 0 };
    const sample = { ...frame, flex: 0.537, pressure: 0.481, heading: -0.376, vx: -0.87, vz: 24.53,
      edgeLeft: 0.701, edgeRight: 0.661, normalForceLeft: 546.17, normalForceRight: 289.65,
      lateralAcceleration: 3.072, suspensionVelocity: 0.13, skid: 0.15 };
    // Fill the previous save with normal frame fields just below the browser quota.
    const oldFrames = Array(Math.floor(4_600_000 / (JSON.stringify(sample).length + 1))).fill(sample);
    const previous = JSON.stringify({ version: 1, name: "Cortina", xp: 150, completed: 1,
      records: {}, ghosts: { SG: { time: 155, frames: oldFrames } } });
    localStorage.setItem(oldKey, previous);
    const frames = Array.from({ length: 12000 }, (_, i) => ({ ...frame, t: i / 30, z: 3 + i / 6 }));
    const result: Result = { valid: true, time: 119, course: "SG", equipment: "SG", missed: 0, splits: [], date: "2026-12-05" };
    const first = new Progress();
    first.record(result, frames);
    await first.replayReady;
    const reload = new Progress();
    reload.data.name = "Cortina II";
    reload.save();
    await reload.replayReady;
    return {
      previousIntact: localStorage.getItem(oldKey) === previous,
      profile: JSON.parse(localStorage.getItem(newKey)!),
      length: reload.data.ghosts.SG.frames.length,
      lastFrame: reload.data.ghosts.SG.frames.at(-1),
      expectedLast: frames.at(-1),
    };
  });
  expect(report.previousIntact).toBe(true);
  expect(report.profile).toMatchObject({ name: "Cortina II", completed: 2, xp: 300,
    records: { SG: [{ time: 119 }] }, ghosts: { SG: { time: 119, external: true } } });
  expect(report.length).toBe(12000);
  expect(report.lastFrame).toEqual(report.expectedLast);
});
