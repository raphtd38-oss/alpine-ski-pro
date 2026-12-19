import { describe, expect, it } from "vitest";
import { RaceDirections } from "../src/game/race-directions";
import { FIXED_DT } from "../src/game/physics";

describe("short manual race inputs", () => {
  it.each([
    [1, 1],
    [17, 2],
    [25, 3],
    [90, 4],
  ])("limits an unseen %i ms tap to %i ticks", (ms, count) => {
    const input = new RaceDirections();
    input.press("ArrowRight", -1, 0);
    input.release("ArrowRight", ms);
    expect(input.direction).toBe(0);
    const ticks = Array.from({ length: 5 }, () => input.tick(0, FIXED_DT, ms + 5));
    expect(ticks).toEqual([...Array(count).fill(-1), ...Array(5 - count).fill(0)]);
  });

  it("does not duplicate a press already applied by physics", () => {
    const input = new RaceDirections();
    input.press(42, 1, 0);
    expect(input.tick(input.direction, FIXED_DT, 3)).toBe(1);
    input.release(42, 17);
    expect(input.tick(0, FIXED_DT, 25)).toBe(0);
  });

  it("discards cancelled touches, old taps and input cleared on blur", () => {
    const input = new RaceDirections();
    input.press(1, -1, 0);
    input.release(1, 17, true);
    expect(input.tick(0, FIXED_DT, 20)).toBe(0);
    input.press(2, 1, 25);
    input.release(2, 42);
    expect(input.tick(0, FIXED_DT, 200)).toBe(0);
    input.press(3, -1, 210);
    input.release(3, 227);
    input.clear();
    expect(input.tick(0, FIXED_DT, 230)).toBe(0);
  });

  it("keeps a registered touch after pointerup followed by lostpointercapture", () => {
    const input = new RaceDirections();
    input.press(4, -1, 10);
    input.release(4, 17);
    input.release(4, 17, true);
    expect(input.tick(0, FIXED_DT, 24)).toBe(-1);
    expect(input.tick(0, FIXED_DT, 24)).toBe(0);
  });

  it("yields to held controls and never queues a delayed turn behind them", () => {
    const input = new RaceDirections();
    input.press("KeyA", 1, 0);
    input.press(4, -1, 5);
    input.release(4, 13);
    expect(input.tick(input.direction, FIXED_DT, 16)).toBe(1);
    input.release("KeyA", 18);
    expect(input.tick(0, FIXED_DT, 20)).toBe(0);
    input.press(5, 1, 24);
    input.release(5, 40);
    expect(input.tick(-0.45, FIXED_DT, 44)).toBe(-0.45);
    expect(input.tick(0, FIXED_DT, 51)).toBe(0);
  });
});
