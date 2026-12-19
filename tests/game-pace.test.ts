// Calm game pace (docs/RYTHME_CALME.md): slower race clock and eased
// keyboard steering, physics untouched.
import { afterEach, describe, expect, it, vi } from "vitest";
import { GAME_PACES, SteerEase, gamePace, normalizeGamePace, paceSeconds } from "../src/game/game-pace";
import { FixedClock } from "../src/game/physics";
import { readSettings } from "../src/game/settings";

const TICK = 1 / 120;

describe("Game pace preference", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("defaults to the calm pace and keeps a stored choice", () => {
    expect(normalizeGamePace(undefined)).toBe("calm");
    expect(normalizeGamePace("turbo")).toBe("calm");
    expect(normalizeGamePace("race")).toBe("race");
    vi.stubGlobal("localStorage", { getItem: () => null });
    expect(readSettings().pace).toBe("calm");
    vi.stubGlobal("localStorage", { getItem: () => JSON.stringify({ pace: "relaxed" }) });
    expect(readSettings().pace).toBe("relaxed");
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

  it("keeps the race pace exactly as before", () => {
    const race = gamePace("race");
    expect(race.timeScale).toBe(1);
    expect(race.calmCamera).toBe(false);
    const ease = new SteerEase();
    expect(ease.apply(.72, race.steerRate, TICK)).toBe(.72);
    expect(ease.apply(-1, race.steerRate, TICK)).toBe(-1);
  });
});

describe("Eased keyboard steering (no assistance)", () => {
  const ticksTo = (ease: SteerEase, target: number, rate: number, reach: number) => {
    let n = 0, v = 0;
    while (Math.abs(v - reach) > 1e-9 && n < 1000) { v = ease.apply(target, rate, TICK); n++; }
    return n;
  };

  it("builds full lock over about 0.17 race seconds and reverses in about a third of a second", () => {
    const rate = gamePace("calm").steerRate, ease = new SteerEase();
    expect(ticksTo(ease, 1, rate, 1)).toBe(20);
    expect(ticksTo(ease, -1, rate, -1)).toBe(40);
  });

  it("always reaches the command the player holds and stops on release", () => {
    for (const p of GAME_PACES) {
      const ease = new SteerEase();
      let v = 0;
      for (let i = 0; i < 120; i++) v = ease.apply(-1, p.steerRate, TICK);
      expect(v).toBe(-1);
      for (let i = 0; i < 120; i++) v = ease.apply(0, p.steerRate, TICK);
      expect(v).toBe(0);
    }
  });
});
