import { describe, expect, it } from "vitest";
import { EQUIPMENT } from "../src/game/course";
import { RAD } from "../src/game/athlete/anatomy";
import type { RaceEquipment } from "../src/game/athlete/ski";
import { Body, stageOf } from "../src/render/racer/body";
import { poleAside, poleHeight, poleRoom, shaftOf, type Capsule } from "../src/render/racer/clear";
import type { Figure } from "../src/render/racer/figure";
import { STILL, add, dot, gapBetween, mix, mul, pitch, size, square, sub, unit, type V3 } from "../src/render/racer/space";
import { drawnRun, loadCourse } from "./drawn-run";

const upright = { grip: [0, 2, 0] as V3, pole: STILL }, e = EQUIPMENT.SL as RaceEquipment;
const fromAxis = (p: V3) => Math.hypot(p[0], p[2]);
const limb = (name: string, a: V3, b: V3, r = .075): Capsule => ({ name, a, b, ra: r, rb: r });

describe("pole in the hand (docs/BATONS.md)", () => {
  it("is straight in slalom and bent elsewhere", () => {
    for (const i of [0, 1]) {
      expect(Math.max(...shaftOf(true, i, upright).map(fromAxis))).toBeCloseTo(0, 6);
      expect(Math.max(...shaftOf(false, i, upright).map(fromAxis))).toBeGreaterThan(.08);
      // Both are as long, and the bent one comes back under the hand.
      const straight = shaftOf(true, i, upright).at(-1)!, bent = shaftOf(false, i, upright).at(-1)!;
      expect(bent[1]).toBeCloseTo(straight[1], 6); expect(fromAxis(bent)).toBeLessThan(.03);
    }
  });

  it("lies along the forearm in a tuck, its hollow toward the body, and trails under the arm", async () => {
    // In downhill, where a racer holds his tuck: in a super-G set as wide as a real
    // one he comes back up for each turn.
    const course = await loadCourse("DH"), body = new Body(EQUIPMENT.DH), tucks: Figure[] = [];
    drawnRun("DH", (f, c, dt) => { const g = body.pose(f, course, dt, stageOf(f, c)); if (body.tuck > .97 && !f.athlete!.poling) tucks.push(g); }, { stride: 2, until: 40 });
    expect(tucks.length).toBeGreaterThan(60);
    for (const g of tucks.slice(30)) for (const i of [0, 1]) {
      const arm = g.arms[i], out = i === 0 ? -1 : 1, shaft = shaftOf(false, i, arm), middle = shaft[5], line = unit(sub(shaft.at(-1)!, arm.grip));
      // The belly of the shaft lies outward and up of the line from grip to tip.
      const belly = square(sub(middle, arm.grip), line);
      expect(size(belly)).toBeGreaterThan(.08); expect(out * belly[0]).toBeGreaterThan(.02);
      // It trails: its tip is far behind the hand, and it passes the elbow on
      // the outside or below, within a hand's width of the forearm.
      expect(shaft.at(-1)![2]).toBeLessThan(arm.grip[2] - .8);
      const beside = Math.min(...shaft.slice(1).map((p, n) => gapBetween(shaft[n], p, arm.elbow, mix(arm.elbow, arm.wrist, .5))[0]));
      expect(beside).toBeLessThan(.16);
    }
  }, 60_000);

  it("measures the room to a limb, negative inside", () => {
    const points = shaftOf(true, 1, upright), beside = (x: number) => limb("thighL", [x, 1.4, -.5], [x, 1.4, .5]);
    expect(poleRoom(points, [beside(.2)], [], e).gap).toBeCloseTo(.2 - .075 - .0085, 3);
    expect(poleRoom(points, [beside(.03), beside(.4)], [], e).worst).toBe("thighL");
    expect(poleRoom(points, [beside(.03)], [], e).gap).toBeLessThan(0);
  });

  it("belongs outside its own leg or in front of it, neither across nor behind", () => {
    // A left leg bent at the knee, a pole that hangs at x, z.
    const knee: V3 = [.15, .55, .25], leg = [limb("thighL", [.12, .85, -.12], knee), limb("shankL", knee, [.15, .15, .05], .05)] as const;
    const hung = (x: number, z: number) => poleAside(shaftOf(true, 1, { grip: [x, 1.2, z], pole: STILL }), 1, leg);
    expect(hung(.42, .1)).toBeGreaterThan(.1);
    expect(hung(.15, .55)).toBeGreaterThan(.1);
    expect(hung(-.12, .05)).toBeLessThan(0);
    expect(hung(.15, .12)).toBeLessThan(0);
    // One that trails behind him, its grip beside the hip, may be behind the
    // leg, not inside it.
    const trailing = (x: number, z: number) => poleAside(shaftOf(true, 1, { grip: [x, .8, z], pole: pitch(70 * RAD) }), 1, leg);
    expect(trailing(.26, -.32)).toBeGreaterThan(.1);
    expect(trailing(.15, -.45)).toBeGreaterThan(.1);
    expect(trailing(-.14, -.2)).toBeLessThan(0);
    // From the outside to the inside it changes without a jump.
    let last = hung(.6, .1);
    for (let x = .595; x > -.3; x -= .005) { const now = hung(x, .1); expect(Math.abs(now - last)).toBeLessThan(.08); last = now; }
  });

  it("knows the outside of a leg that lies along the snow in a hard turn", () => {
    // Leg and pole turned together: a lean of the whole racer changes nothing.
    const knee: V3 = [.15, .55, .25], leg = [limb("thighL", [.12, .85, -.12], knee), limb("shankL", knee, [.15, .15, .05], .05)] as const;
    const leaned = (p: V3, a: number): V3 => [p[0] * Math.cos(a) - p[1] * Math.sin(a), p[0] * Math.sin(a) + p[1] * Math.cos(a), p[2]];
    for (const [x, z] of [[.42, .1], [.15, .55], [-.12, .05], [.15, .12]]) {
      const shaft = shaftOf(true, 1, { grip: [x, 1.2, z], pole: STILL }), upright = poleAside(shaft, 1, leg);
      for (const lean of [-75, -50, -25, 25, 50, 75]) {
        const over = leg.map(c => ({ ...c, a: leaned(c.a, lean * RAD), b: leaned(c.b, lean * RAD) })) as unknown as readonly [Capsule, Capsule];
        expect(Math.abs(poleAside(shaft.map(q => leaned(q, lean * RAD)), 1, over) - upright), `${x} ${z} at ${lean} degrees`).toBeLessThan(.01);
      }
    }
  });

  it("tells how far the shaft is over the snow", () => {
    const slope = (x: number, z: number) => -.3 * z, points = shaftOf(true, 0, { grip: [0, 1.2, 0], pole: STILL });
    expect(poleHeight(points, slope)).toBeCloseTo(1.2 - 1.138 - .002, 6);
    const lower = shaftOf(true, 0, { grip: add([0, 1.2, 0], mul([0, 1, 0], -.1)), pole: STILL });
    expect(poleHeight(lower, slope)).toBeLessThan(0);
    expect(dot(sub(points.at(-1)!, points[0]), [0, 1, 0])).toBeLessThan(0);
  });
});
