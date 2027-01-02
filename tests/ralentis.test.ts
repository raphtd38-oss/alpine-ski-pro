import { describe, expect, it } from "vitest";
import { replayAt } from "../src/game/race";
import { momentAt, replayPace, SLOW, slowMoments } from "../src/game/slow-motion";
import type { Frame } from "../src/game/types";

/** A minute of a run at 20 m/s, thirty frames a second, turns of 3 s that press him by `press(k)` m/s² at their middle. */
function run(press: (turn: number) => number, change: (f: Frame) => void = () => {}) {
  return Array.from({ length: 1801 }, (_, k) => {
    const t = k / 30, f: Frame = { t, x: 0, z: 20 * t, heading: 0, edge: 0, height: 0, tuck: 0, fallen: 0, lateralAcceleration: press(Math.floor(t / 3)) * Math.sin((t % 3) / 3 * Math.PI) ** 2 };
    change(f);
    return f;
  });
}
const LINE = 1190, hard = (turn: number) => 6 + (turn * 7 % 5);

describe("the slow motions of the replay", () => {
  it("show the line, and the three turns where he is pressed the hardest", () => {
    const moments = slowMoments(run(hard), LINE);
    expect(moments.map(m => m.why)).toEqual(["turn", "turn", "turn", "line"]);
    const line = moments[3];
    expect(line.from).toBeLessThan(LINE / 20);
    expect(line.to).toBeGreaterThan(LINE / 20);
    for (const { from, to } of moments.slice(0, 3)) {
      const middle = (from + .55) % 3;
      expect(Math.abs(middle - 1.5)).toBeLessThan(.06);
      expect(hard(Math.floor((from + .55) / 3))).toBe(10);
      expect(to - from).toBeCloseTo(1, 2);
    }
  });
  it("leave the picture alone in between, where he glides, and where it goes to another operator", () => {
    const moments = slowMoments(run(hard), LINE);
    moments.slice(1).forEach((m, k) => expect(m.from - moments[k].to).toBeGreaterThan(7));
    expect(slowMoments(run(() => 2), LINE).map(m => m.why)).toEqual(["line"]);
    const cut = 20 * (moments[1].from + .5), others = slowMoments(run(hard), LINE, [cut]);
    expect(others.some(m => 20 * m.from < cut && 20 * m.to > cut)).toBe(false);
    expect(others.filter(m => m.why === "turn")).toHaveLength(3);
  });
  it("show the longest jump", () => {
    const flying = (f: Frame) => { f.height = f.t > 20 && f.t < 20.6 ? .4 : f.t > 40 && f.t < 41 ? .9 : f.t > 50 && f.t < 50.3 ? .3 : 0; };
    const jumps = slowMoments(run(hard, flying), LINE).filter(m => m.why === "jump");
    expect(jumps).toHaveLength(1);
    expect(jumps[0].from).toBeLessThan(40.05);
    expect(jumps[0].to).toBeGreaterThan(41);
  });
  it("show a fall, and nothing after it", () => {
    const moments = slowMoments(run(hard, f => { if (f.t >= 33) f.crashCause = "edge"; }), LINE);
    expect(moments[moments.length - 1].why).toBe("fall");
    expect(moments[moments.length - 1].from).toBeCloseTo(32.5, 1);
  });
  it("slow down and speed up again without a jerk", () => {
    const moments = slowMoments(run(hard), LINE); let was = replayPace(moments, 0), slowest = 1;
    for (let t = 0; t < 60; t += .01) {
      const pace = replayPace(moments, t), m = momentAt(moments, t);
      expect(Math.abs(pace - was)).toBeLessThan(.06);
      if (!m) expect(pace).toBe(1);
      was = pace; slowest = Math.min(slowest, pace);
    }
    expect(slowest).toBeCloseTo(SLOW, 5);
  });
  it("need a run", () => {
    expect(slowMoments([], LINE)).toEqual([]);
    expect(replayPace([], 3)).toBe(1);
  });
});

describe("the replay goes on after the line", () => {
  it("with what he shows of his result", () => {
    const at = (t: number, more: Partial<Frame>): Frame => ({ t, x: 0, z: 0, heading: 0, edge: 0, height: 0, tuck: 0, fallen: 0, ...more });
    const frames = [at(0, {}), at(1, { finishMood: "leader", finishReaction: .2, finishLookYaw: 10 }), at(2, { finishMood: "leader", finishReaction: .8, finishLookYaw: 30 })];
    const between = replayAt(frames, 1.5)!;
    expect(between.finishMood).toBe("leader");
    expect(between.finishReaction).toBeCloseTo(.5, 5);
    expect(between.finishLookYaw).toBeCloseTo(20, 5);
    expect(replayAt(frames, 0)!.finishMood).toBeUndefined();
  });
});
