import { describe, expect, it } from "vitest";
import { finishGesture } from "../src/game/athlete/finish-gesture";
import { RAD } from "../src/game/athlete/anatomy";

const moods = ["leader", "satisfied", "disappointed", "training"] as const;
/** Height of the hand over the shoulder, in arm lengths. */
const hand = (a: { shoulder: number; elbow: number }) => -(Math.cos(a.shoulder) + Math.cos(a.shoulder + a.elbow)) / 2;
describe("gestures once stopped after the finish", () => {
  it("keeps shoulders, elbows, neck and trunk inside their ranges at any time", () => {
    for (const mood of moods) for (const look of [-90, -20, 0, 35, 90]) for (let t = 0; t < 20; t += .05) {
      const g = finishGesture(mood, 1, look, t);
      for (const a of g.arms) {
        expect(a.shoulder / RAD).toBeGreaterThan(-20); expect(a.shoulder / RAD).toBeLessThan(180);
        expect(a.elbow / RAD).toBeGreaterThan(0); expect(a.elbow / RAD).toBeLessThan(150);
      }
      // Cervical rotation 80 deg, flexion and extension 45 deg (AAOS).
      expect(Math.abs(g.look / RAD)).toBeLessThan(80);
      expect(Math.abs(g.nod / RAD)).toBeLessThan(45);
      expect(Math.abs(g.flex / RAD)).toBeLessThan(30);
    }
  });
  it("tells the results apart", () => {
    const arms = (mood: typeof moods[number]) => finishGesture(mood, 1, 0, 3).arms.map(hand);
    expect(Math.min(...arms("leader"))).toBeGreaterThan(.7);
    expect(arms("satisfied")[0]).toBeGreaterThan(.7);
    expect(arms("satisfied")[1]).toBeLessThan(0);
    expect(Math.max(...arms("disappointed"), ...arms("training"))).toBeLessThan(0);
    expect(finishGesture("disappointed", 1, 0, 3).nod).toBeGreaterThan(finishGesture("training", 1, 0, 3).nod + 15 * RAD);
  });
  it("moves continuously, without a jump between two frames", () => {
    for (const mood of moods) for (let t = 0; t < 10; t += 1 / 60) {
      const a = finishGesture(mood, 1, 20, t), b = finishGesture(mood, 1, 20, t + 1 / 60);
      expect(Math.abs(a.arms[0].shoulder - b.arms[0].shoulder) / RAD).toBeLessThan(4);
      expect(Math.abs(a.look - b.look) / RAD).toBeLessThan(3);
    }
  });
});
