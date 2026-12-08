import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Result } from "../src/game/types";

const v2 = "alpine-ski-pro:cortina-2026:veneto-lidar-v2";
const v4 = "alpine-ski-pro:cortina-2026:veneto-lidar-v4";
const result = (time: number, valid = true): Result => ({
  time, valid, missed: valid ? 0 : 1, splits: [], course: "SG", equipment: "SG",
  date: "2026-12-07T18:00:00Z",
});
let map: Map<string, string>;
beforeEach(() => {
  vi.resetModules();
  map = new Map();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => map.set(key, value),
  });
});
afterEach(() => { vi.unstubAllGlobals(); vi.resetModules(); });

it("archives V3 Veneto records and ghosts byte-for-byte, migrates career, and isolates V4 times", async () => {
  const { Progress, useVenetoProgressNamespace } = await import("../src/game/storage");
  useVenetoProgressNamespace();
  const old = new Progress();
  old.data.name = "Racer";
  old.record(result(95), []);
  const archive = map.get(v2);
  expect(archive).toBeDefined();
  useVenetoProgressNamespace("v4");
  const next = new Progress();
  expect(next.data).toMatchObject({ name: "Racer", xp: 150, completed: 1 });
  expect(next.data.records.SG).toEqual([]);
  expect(next.data.ghosts.SG).toBeUndefined();
  expect(next.previousLayoutBest("SG")).toBe(95);
  expect(next.record(result(10, false), [])).toBe(false);
  expect(next.record(result(105), [])).toBe(true);
  expect(map.get(v2)).toBe(archive);
  expect(map.has(v4)).toBe(true);
  const reload = new Progress();
  expect(reload.data.completed).toBe(2);
  expect(reload.data.records.SG?.map(r => r.time)).toEqual([105]);
  expect(reload.data.ghosts.SG?.time).toBe(105);
  expect(reload.previousLayoutBest("SG")).toBe(95);
});

it("falls back to the older Veneto career when no V3 archive exists", async () => {
  map.set("alpine-ski-pro:cortina-2026:veneto-lidar-v1", JSON.stringify({
    version: 1, name: "Legacy", xp: 400, completed: 3,
    records: { SG: [result(82)] }, ghosts: { SG: { time: 82, frames: [] } },
  }));
  const { Progress, useVenetoProgressNamespace } = await import("../src/game/storage");
  useVenetoProgressNamespace("v4");
  const p = new Progress();
  expect(p.data).toMatchObject({ name: "Legacy", xp: 400, completed: 3 });
  expect(p.data.records.SG).toEqual([]);
  expect(p.data.ghosts.SG).toBeUndefined();
  expect(p.previousLayoutBest("SG")).toBe(82);
});
