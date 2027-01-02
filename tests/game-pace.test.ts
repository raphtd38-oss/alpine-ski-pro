// Game pace (docs/RYTHME_CALME.md, docs/VITESSE_REELLE.md): the race clock runs
// in real time, or slower if the player chooses to, physics untouched.
import { afterEach, describe, expect, it, vi } from "vitest";
import { gamePace, normalizeGamePace, paceSeconds } from "../src/game/game-pace";
import { FixedClock } from "../src/game/physics";
import { readSettings, writeSettings } from "../src/game/settings";

const TICK = 1 / 120;

describe("Game pace preference", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("runs in real time by default and keeps a choice", () => {
    expect(normalizeGamePace(undefined)).toBe("race");
    expect(normalizeGamePace("turbo")).toBe("race");
    expect(normalizeGamePace("calm")).toBe("calm");
    vi.stubGlobal("localStorage", { getItem: () => null });
    expect(readSettings().pace).toBe("race");
    vi.stubGlobal("localStorage", { getItem: () => JSON.stringify({ pace: "relaxed" }) });
    expect(readSettings().pace).toBe("relaxed");
  });

  it("does not take the default of the settings before for a choice", () => {
    const stored = (value: object) => { vi.stubGlobal("localStorage", { getItem: () => JSON.stringify(value) }); return readSettings(); };
    // « Calme » was written with any other preference: nobody had picked it.
    expect(stored({ pace: "calm", sound: false }).pace).toBe("race");
    expect(stored({ pace: "calm", sound: false }).sound).toBe(false);
    let written = "";
    vi.stubGlobal("localStorage", { getItem: () => written || null, setItem: (_: string, v: string) => { written = v; } });
    expect(writeSettings({ ...readSettings(), pace: "calm", edge: "player" })).toBe(true);
    expect([readSettings().pace, readSettings().edge]).toEqual(["calm", "player"]);
    expect([stored({ edge: "player" }).edge, stored({ edge: "?" }).edge, stored({}).edge]).toEqual(["player", "racer", "racer"]);
  });

  it("runs fewer physics steps per real second, each of the same length", () => {
    const steps = (pace: string) => {
      const clock = new FixedClock(), dts: number[] = [];
      for (let i = 0; i < 600; i++) clock.advance(paceSeconds(1 / 60, pace), (d) => dts.push(d));
      return dts;
    };
    // 10 real seconds at 60 Hz.
    expect(steps("race").length).toBe(1200);
    expect(steps("calm").length).toBeGreaterThanOrEqual(959);
    expect(steps("calm").length).toBeLessThanOrEqual(960);
    expect(steps("relaxed").length).toBeGreaterThanOrEqual(779);
    expect(steps("relaxed").length).toBeLessThanOrEqual(780);
    expect(new Set([...steps("race"), ...steps("calm")])).toEqual(new Set([TICK]));
  });

  it("keeps the calm camera for the slower paces", () => {
    expect([gamePace("race").timeScale, gamePace("race").calmCamera]).toEqual([1, false]);
    expect([gamePace("calm").calmCamera, gamePace("relaxed").calmCamera]).toEqual([true, true]);
  });
});

describe("times run at the former speed, or on the former gates", () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.resetModules(); });
  it.each([["SL", "sl-measured:v3:finish-v4"], ["GS", "gs-measured:v4:finish-v4"], ["SG", "cortina-2026:veneto-lidar-v7"], ["DH", "dh-measured:v4:finish-v4"],
    ["SL", "sl-measured:v4:finish-v4"], ["GS", "gs-measured:v5:finish-v4"], ["SG", "cortina-2026:veneto-lidar-v8"], ["DH", "dh-measured:v5:finish-v4"]] as const)(
    "keeps the career totals but not the times (%s, %s)", async (d, key) => {
      const run = { time: 104, valid: true, missed: 0, splits: [], course: d, equipment: d, date: "2026-12-24T10:00:00Z" };
      const map = new Map([[`alpine-ski-pro:${key}`, JSON.stringify({ version: 1, name: "Léa", xp: 340, completed: 7, records: { [d]: [run] }, ghosts: {} })]]);
      vi.stubGlobal("localStorage", { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => map.set(k, v) });
      const storage = await import("../src/game/storage");
      if (d === "SG") storage.useVenetoProgressNamespace(storage.VENETO_TODAY); else storage.useMeasuredProgressNamespace(d);
      storage.useFinishTimingNamespace();
      const progress = new storage.Progress();
      expect([progress.data.name, progress.data.xp, progress.data.completed]).toEqual(["Léa", 340, 7]);
      expect(progress.data.records[d] ?? []).toEqual([]);
      progress.data.name = "Léo";
      progress.save();
      expect(JSON.parse(map.get(storage.RECORD_KEYS[d])!).name).toBe("Léo");
    });
});
