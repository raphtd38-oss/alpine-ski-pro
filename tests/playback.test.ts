import { afterEach, expect, it, vi } from "vitest";
import { Playback } from "../src/game/playback";
import { Progress, currentRecordKey, hasRecording } from "../src/game/storage";
import type { Frame, Result } from "../src/game/types";

const result: Result = {
  course: "GS", equipment: "GS", time: 70, splits: [20, 50],
  valid: true, missed: 0, date: "2026-12-22",
};
const frame = (t: number): Frame => ({
  t, x: 0, z: t * 10, heading: 0, edge: 0, height: 0, tuck: 0, fallen: 0,
});
const frames = [frame(0), frame(19), frame(69.99)];

afterEach(() => vi.unstubAllGlobals());

it("seeks by race time and never spills past the last frame", () => {
  const playback = new Playback(frames, result, false, 1, ["passed", "missed"]);
  playback.speed = 0.5;
  playback.seek(19.25);
  playback.advance(0.5);
  expect(playback.time).toBe(19.5);
  playback.seek(NaN);
  expect(playback.time).toBe(19.5);
  playback.seek(-5);
  expect(playback.time).toBe(0);
  playback.advance(180);
  expect(playback.time).toBe(playback.duration);
  expect(playback.duration).toBe(69.99);
  expect(playback.gates).toEqual(["passed", "missed"]);
});

it("does not display missed gates from another run while reviewing a personal best", () => {
  const gates = ["missed", "pending"] as ("missed" | "pending")[];
  const saved = new Playback(frames, result, true, 0, gates);
  expect(saved.gates).toEqual(["passed", "passed"]);
  expect(gates).toEqual(["missed", "pending"]);
});

it("keeps the record even when the replay is absent, truncated or from a different run", () => {
  const p = new Progress();
  p.data.records.GS = [result];
  const set = (values: Frame[], time = 70) => {
    p.data.ghosts.GS = {time, frames: values};
    return p.personalReplay("GS");
  };
  expect(set([])).toBeUndefined();
  expect(set(frames, 72)).toBeUndefined();
  expect(set([frame(0), frame(40)])).toBeUndefined();
  expect(set([frame(0), frame(40), frame(30), frame(70)])).toBeUndefined();
  expect(set(frames)).toEqual({ result, frames });
  expect(p.data.records.GS).toEqual([result]);
});

it("reads valid recorded settings and frames after a storage round trip", () => {
  const store = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => store.set(key, value),
  });
  const configuration = {
    setup: { length: 1.99, radius: 32, flex: 95, edgeAngle: 87.5 },
    weather: "overcast" as const, pace: "relaxed" as const,
  };
  const p = new Progress();
  p.record({ ...result, configuration }, frames);
  const read = new Progress();
  expect(read.personalReplay("GS")?.result.configuration).toEqual(configuration);
  expect(read.personalReplay("GS")?.frames).toEqual(frames);
  expect(read.data.completed).toBe(1);
});

it("identifies local and overflow recordings only on the current layout", () => {
  expect(currentRecordKey("DH")).toBe("alpine-ski-pro:dh-measured:v3:finish-v4");
  expect(currentRecordKey("SG")).toBe("alpine-ski-pro:cortina-2026:veneto-lidar-v5");
  expect(hasRecording({external:true, time:70}, result)).toBe(true);
  expect(hasRecording({external:true, time:60}, result)).toBe(false);
  expect(hasRecording({time:70, frames}, result)).toBe(true);
  expect(hasRecording({time:70, frames:[]}, result)).toBe(false);
  expect(hasRecording({time:70, frames})).toBe(false);
});

it.each([
  ["SL", "sl-measured:v1:finish-v4"],
  ["GS", "gs-measured:v1:finish-v4"],
  ["SG", "cortina-2026:veneto-lidar-v4"],
  ["DH", "dh-measured:v2:finish-v4"],
] as const)("keeps %s career progress but never replays the previous gate set", async (course, oldKey) => {
  vi.resetModules();
  const storage = await import("../src/game/storage");
  const run = { ...result, course, equipment: course };
  const previous = JSON.stringify({
    version: 1, name: "Alex", xp: 150, completed: 1,
    records: { [course]: [run] }, ghosts: { [course]: { time: run.time, frames } },
  });
  const archive = "alpine-ski-pro:" + oldKey;
  const saves = new Map([[archive, previous]]);
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => saves.get(key) ?? null,
    setItem: (key: string, value: string) => saves.set(key, value),
  });
  if (course === "SG") storage.useVenetoProgressNamespace("v5");
  else storage.useMeasuredProgressNamespace(course);
  storage.useFinishTimingNamespace();
  const progress = new storage.Progress();
  expect(progress.data).toMatchObject({ name: "Alex", xp: 150, completed: 1 });
  expect(progress.previousLayoutBest(course)).toBe(run.time);
  expect(progress.data.records[course]).toEqual([]);
  expect(progress.personalReplay(course)).toBeUndefined();
  progress.record(run, frames);
  expect(saves.get(archive)).toBe(previous);
  expect(saves.has(currentRecordKey(course))).toBe(true);
  expect(new storage.Progress().personalReplay(course)?.frames).toEqual(frames);
});
