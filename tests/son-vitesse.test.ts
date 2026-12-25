import { describe, expect, it } from "vitest";
import { computeSkiSoundMix } from "../src/game/audio-mix";
import { gatePoles } from "../src/game/gate-geometry";
import { passBy } from "../src/game/pass-by";
import type { Discipline, Gate } from "../src/game/types";
import { drawnRun, loadCourse } from "./drawn-run";

describe("the sound of speed", () => {
  const wind = (kmh: number, tuck = 0) => computeSkiSoundMix(kmh / 3.6, .3, 0, true, 1, { tuck });
  it("keeps growing up to the speeds of a downhill", () => {
    // It used to stop at 85 km/h: 90 and 130 km/h sounded the same.
    const at = [40, 60, 80, 100, 120, 129].map(v => wind(v).wind);
    for (let i = 1; i < at.length; i++) expect(at[i]).toBeGreaterThan(at[i - 1] * 1.05);
    expect(wind(125).glide).toBeGreaterThanOrEqual(wind(60).glide); expect(wind(125).air).toBeGreaterThan(4 * wind(60).air);
  });
  it("tells a tucked racer from one who stands in the wind", () => {
    expect(wind(110, 1).wind).toBeLessThan(.9 * wind(110).wind); expect(wind(110, 1).air).toBeGreaterThan(1.3 * wind(110).air);
  });
});

describe("the swish of the gates", () => {
  const gate: Gate = { id: 3, x: 0, z: 50, width: 8, color: "red", turnSide: 1 } as unknown as Gate, poles = gatePoles(gate).map(p => p.x), inside = Math.min(...poles.filter(x => x > 0)), by = (x: number, v: number) => passBy(gate, x, 50, 0, v);
  it("is louder, shorter and higher for a gate that is near and fast", () => {
    const near = by(inside - .5, 27)!, far = by(inside - 3, 27)!, slow = by(inside - .5, 12)!;
    expect(near.gain).toBeGreaterThan(2 * far.gain); expect(near.seconds).toBeLessThan(far.seconds); expect(near.hz).toBeGreaterThan(far.hz);
    expect(near.gain).toBeGreaterThan(2 * slow.gain); expect(near.seconds).toBeLessThan(slow.seconds);
  });
  it("comes from the side of the gate: +x is on the left of a racer who goes toward +z", () => {
    expect(by(inside - .5, 27)!.side).toBeLessThan(-.3); expect(by(-inside + .5, 27)!.side).toBeGreaterThan(.3);
  });
  it("is not heard far away or at a walking pace", () => { expect(by(inside + 40, 27)).toBeNull(); expect(by(inside - .5, 2)).toBeNull(); });
  for (const id of ["GS", "SG", "DH"] as Discipline[]) it("is heard at each gate of a race · " + id, async () => {
    await loadCourse(id); let gate = 0; const heard: number[] = [];
    drawnRun(id, (_, course, __, s) => { while (gate < course.gates.length && course.gates[gate].z <= s.z) heard.push(passBy(course.gates[gate++], s.x, s.z, s.vx, s.vz)?.gain ?? 0); }, { stride: 1 });
    expect(heard.length).toBeGreaterThan(20); expect(Math.min(...heard.slice(3))).toBeGreaterThan(.06); expect(Math.max(...heard)).toBeLessThanOrEqual(1);
  }, 120000);
});
