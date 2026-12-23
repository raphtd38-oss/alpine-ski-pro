// The downhill starts at 1814 m, below the long traverse under the
// Hundschopf. From the earlier start (1870 m) a skier leaving the gate at a
// standstill crossed that traverse at 30 km/h for twenty seconds, and a third
// of the keyboard players fell there: docs/DEPART_DESCENTE.md.
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { readFileSync } from "fs";
import { configureMeasuredCourse, courseCenterX, COURSES, terrainHeight } from "../src/game/course";
import { play } from "./simulated-player";

(globalThis as { fetch: unknown }).fetch = async (u: URL) => {
  const b = readFileSync(u);
  return { ok: true, arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), json: async () => JSON.parse(b.toString()) };
};

describe("Downhill of Wengen from 1814 m", () => {
  beforeAll(() => configureMeasuredCourse(new URL("../public/terrain/", import.meta.url), "DH"));

  it("leaves the start on a real slope", () => {
    const c = COURSES.DH, height = (z: number) => terrainHeight(courseCenterX(z, c), z, c);
    const path = (from: number, to: number) => { let s = 0; for (let z = from; z < to; z++) s += Math.hypot(1, courseCenterX(z + 1, c) - courseCenterX(z, c)); return s; };
    expect((height(0) - height(60)) / path(0, 60)).toBeGreaterThan(.25);
  });
  it("is up to speed within ten seconds of the start and never crawls again", () => {
    const { speeds, finished, passed } = play("DH", { device: "mouse", reaction: 0, error: 0, seed: 1 });
    console.log(`DH reference racer: ${[5, 10, 15, 20, 30].map(t => speeds[t * 10].toFixed(0)).join(", ")} km/h at 5, 10, 15, 20, 30 s; least after 10 s ${Math.min(...speeds.slice(100)).toFixed(0)} km/h`);
    expect(finished && passed === COURSES.DH.gates.length).toBe(true);
    // Since the start ramp (docs/DEPART.md) he is at 72 km/h after 7 s and
    // already slowing for the third gate at 10 s.
    const upToSpeed = speeds.findIndex(kmh => kmh > 65) / 10;
    expect(upToSpeed).toBeGreaterThan(0);
    expect(upToSpeed).toBeLessThan(8);
    expect(Math.min(...speeds.slice(100))).toBeGreaterThan(50);
  }, 60000);
  it.each([.18, .25])("a careful keyboard player answering in %s s mostly runs clean without assistance", reaction => {
    const gates = COURSES.DH.gates.length;
    const runs = Array.from({ length: 16 }, (_, i) => play("DH", { device: "keys", reaction, error: .05, seed: i + 1, pace: .6 }));
    const clean = runs.filter(r => r.finished && r.passed === gates);
    console.log(`DH keys ${reaction} s: ${clean.length}/16 clean, ${(clean.reduce((a, r) => a + r.time, 0) / Math.max(1, clean.length)).toFixed(1)} s`);
    expect(clean.length).toBeGreaterThanOrEqual(12);
  }, 240000);
});

describe("Times of the earlier downhill", () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.resetModules(); });
  it("keeps the career totals but not the times run from the other start", async () => {
    const run = { time: 118, valid: true, missed: 0, splits: [], course: "DH", equipment: "DH", date: "2026-12-20T10:00:00Z" };
    const map = new Map([["alpine-ski-pro:dh-measured:v1:finish-v4", JSON.stringify({ version: 1, name: "Léa", xp: 340, completed: 7, records: { DH: [run] }, ghosts: {} })]]);
    vi.stubGlobal("localStorage", { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => map.set(k, v) });
    const storage = await import("../src/game/storage");
    storage.useMeasuredProgressNamespace("DH"); storage.useFinishTimingNamespace();
    const { data } = new storage.Progress();
    expect([data.name, data.xp, data.completed]).toEqual(["Léa", 340, 7]);
    expect(data.records.DH).toEqual([]);
  });
});
