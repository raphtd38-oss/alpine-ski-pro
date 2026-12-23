import { Quat, Vec3 } from "playcanvas";
import { describe, expect, it } from "vitest";
import { EQUIPMENT } from "../src/game/course";
import type { RaceEquipment } from "../src/game/athlete/ski";
import { poleBend, poleClearance, shaftPoints, straightenPole, underArm, type Obstacle } from "../src/render/held-pole";

const upright = new Quat(), grip = new Vec3(0, 2, 0);
const distanceToLine = (p: Vec3) => Math.hypot(p.x - grip.x, p.z - grip.z);

describe("pole in the hand (docs/BATONS.md)", () => {
  it("is straight in slalom and bent elsewhere", () => {
    for (const side of [-1, 1]) {
      expect(Math.max(...shaftPoints("SL", grip, upright, side).map(distanceToLine))).toBeCloseTo(0, 6);
      for (const id of ["GS", "SG", "DH"] as const)
        expect(Math.max(...shaftPoints(id, grip, upright, side).map(distanceToLine))).toBeGreaterThan(.08);
    }
  });

  it("turns its hollow toward the body in a tuck", () => {
    for (const side of [-1, 1]) {
      const turn = new Quat().setFromEulerAngles(0, poleBend("SG", side), 0);
      const middle = shaftPoints("SG", grip, turn, side)[3];
      expect(side * middle.x).toBeGreaterThan(.08);
    }
  });

  it("straightens the mesh without changing its thickness", () => {
    // A ring of the shaft at each end and in the middle of the bend.
    for (const side of [-1, 1]) for (const n of [1, 3, 5]) {
      const c = shaftPoints("SG", new Vec3(), upright, side)[n], positions: number[] = [], normals: number[] = [];
      for (let k = 0; k < 8; k++) {
        const a = k * Math.PI / 4;
        positions.push(c.x + .008 * Math.cos(a), c.y, c.z + .008 * Math.sin(a)); normals.push(Math.cos(a), 0, Math.sin(a));
      }
      straightenPole(positions, normals, side);
      for (let k = 0; k < 8; k++) {
        expect(Math.hypot(positions[3 * k], positions[3 * k + 2])).toBeCloseTo(.008, 6);
        expect(positions[3 * k + 1]).toBeCloseTo(c.y, 6);
        expect(Math.hypot(normals[3 * k], normals[3 * k + 1], normals[3 * k + 2])).toBeCloseTo(1, 6);
      }
    }
  });

  it("leaves the grip and its strap as they are", () => {
    const positions = [.038, .02, .012, .018, -.064, -.015], normals = [1, 0, 0, 0, 1, 0], before = [...positions];
    straightenPole(positions, normals, 1);
    expect(positions).toEqual(before);
    expect(normals).toEqual([1, 0, 0, 0, 1, 0]);
  });

  it("measures the room to a limb, negative inside", () => {
    const limb = (x: number): Obstacle => ({ name: "thighL", a: new Vec3(x, 1.4, -.5), b: new Vec3(x, 1.4, .5), r: .075 });
    const points = shaftPoints("SL", grip, upright, 1), e = EQUIPMENT.SL as RaceEquipment;
    expect(poleClearance(points, [limb(.2)], [], e).gap).toBeCloseTo(.2 - .075 - .0085, 4);
    expect(poleClearance(points, [limb(.03)], [], e)).toMatchObject({ worst: "thighL" });
    expect(poleClearance(points, [limb(.03)], [], e).gap).toBeLessThan(0);
  });

  it("tells whether it passes under the arm or over the shoulder", () => {
    const ahead = new Vec3(0, 0, 1), hand = new Vec3(0, 1.5, .5), shoulder = new Vec3(0, 1.5, 0);
    const held = (pitch: number) => shaftPoints("SL", hand, new Quat().setFromEulerAngles(pitch, 0, 0), 1);
    // A positive turn about x swings the tip back; past level it points up.
    expect(underArm(held(60), shoulder, ahead)).toBeGreaterThan(0);
    expect(underArm(held(110), shoulder, ahead)).toBeLessThan(0);
    // Hanging from the hand it does not reach the shoulder at all.
    expect(underArm(held(10), shoulder, ahead)).toBe(Infinity);
  });
});
