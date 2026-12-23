import { describe, expect, it } from "vitest";
import { interpolateAthlete, type AthleteSample } from "../src/game/athlete/anatomy";
import type { Pose } from "../src/game/athlete/posture";

/* The game draws between two physics steps, and a replay between two recorded
 * frames: both must draw the whole posture solved from the forces. */
const limb = { heave: 0, pitch: 0, bend: 0, twist: 0, cuff: 0, shoulder: .5, elbow: 1, pronation: .3, pole: 1 };
const sample = (pose: Pose | undefined): AthleteSample => ({ hip: .8, bank: 0, trunk: .4, counter: 0, legs: [{ ...limb }, { ...limb }], pose });
const from: Required<Pose> = { incline: .1, roll: .2, bend: .3, shift: .04, hip: .8, swing: .05, flex: .6, lean: .02, compact: .2, guard: 1 };
const to: Required<Pose> = { incline: .3, roll: .4, bend: .1, shift: .08, hip: .7, swing: .15, flex: .9, lean: .06, compact: .6, guard: .4 };

describe("posture drawn between two steps", () => {
  it("keeps every channel of the solved posture", () => {
    for (const t of [0, .25, .5, 1]) {
      const pose = interpolateAthlete(sample(from), sample(to), t)!.pose!;
      for (const key of Object.keys(from) as (keyof Pose)[])
        expect(pose[key], `${key} at ${t}`).toBeCloseTo(from[key] + (to[key] - from[key]) * t, 10);
    }
  });
  it("invents no channel that was not solved", () => {
    // Outside slalom there is no hand guard: the renderer uses its own.
    const speed = ({ compact: _, guard: __, ...pose }: Required<Pose>): Pose => pose;
    const pose = interpolateAthlete(sample(speed(from)), sample(speed(to)), .5)!.pose!;
    expect(pose).not.toHaveProperty("guard");
    expect(pose).not.toHaveProperty("compact");
    expect(pose.flex).toBeCloseTo(.75, 10);
    // Archived frames have no posture at all.
    expect(interpolateAthlete(sample(undefined), sample(undefined), .5)!.pose).toBeUndefined();
  });
});
