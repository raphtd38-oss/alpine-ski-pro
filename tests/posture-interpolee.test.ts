import { describe, expect, it } from "vitest";
import { interpolateAthlete, type AthleteSample } from "../src/game/athlete/anatomy";
import type { Pose } from "../src/game/athlete/posture";
import { COURSES, EQUIPMENT } from "../src/game/course";
import type { Frame } from "../src/game/types";
import { Body } from "../src/render/racer/body";
import { bonesOf } from "../src/render/racer/figure";

/* The game draws between two physics steps, and a replay between two recorded
 * frames: both must draw the whole posture solved from the forces. */
const limb = { heave: 0, pitch: 0, bend: 0, twist: 0, cuff: 0, shoulder: .5, elbow: 1, pronation: .3, pole: 1 };
const sample = (pose: Pose | undefined): AthleteSample => ({ hip: .8, bank: 0, trunk: .4, counter: 0, legs: [{ ...limb }, { ...limb }], pose });
const from: Required<Pose> = { incline: .1, roll: .2, bend: .3, shift: .04, hip: .8, fore: -.16, flex: .6, lean: .02, compact: .2, lead: .05, round: .3 };
const to: Required<Pose> = { incline: .3, roll: .4, bend: .1, shift: .08, hip: .7, fore: -.22, flex: .9, lean: .06, compact: .6, lead: -.03, round: .7 };
/** As in the replays saved before the skis could go one ahead of the other
 * (docs/GESTES.md): the pelvis swung about the ankles instead, and the bend of
 * the back was not solved. */
const before = ({ fore: _, lead: __, round: ___, ...pose }: Pose) => ({ ...pose, swing: .05, guard: 1 }) as unknown as Pose;

describe("posture drawn between two steps", () => {
  it("keeps every channel of the solved posture", () => {
    for (const t of [0, .25, .5, 1]) {
      const pose = interpolateAthlete(sample(from), sample(to), t)!.pose!;
      for (const key of Object.keys(from) as (keyof Pose)[])
        expect(pose[key], `${key} at ${t}`).toBeCloseTo(from[key] + (to[key] - from[key]) * t, 10);
    }
  });
  it("invents no channel that was not solved", () => {
    const pose = interpolateAthlete(sample(before(from)), sample(before(to)), .5)!.pose!;
    expect(pose).not.toHaveProperty("fore");
    expect(pose).not.toHaveProperty("lead");
    expect(pose).not.toHaveProperty("round");
    expect(pose.flex).toBeCloseTo(.75, 10);
    // Archived frames have no posture at all.
    expect(interpolateAthlete(sample(undefined), sample(undefined), .5)!.pose).toBeUndefined();
  });
  it("draws the replays that were saved with the postures of before", () => {
    const frame = (pose: Pose | undefined): Frame => ({ t: 9, x: 0, z: 40, vx: 0, vz: 20, heading: 0, edge: 0, height: 0, tuck: 0, fallen: 0, athlete: sample(pose) });
    for (const pose of [from, before(from), undefined])
      for (const place of Object.values(bonesOf(new Body(EQUIPMENT.SG).pose(frame(pose), COURSES.SG, 1 / 60))))
        for (const v of [...place.at, ...place.turn.flat()]) expect(Number.isFinite(v)).toBe(true);
  });
});
