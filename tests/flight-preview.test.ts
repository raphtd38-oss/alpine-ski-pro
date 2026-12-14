import { describe, expect, it } from "vitest";
import { flightPreview } from "../src/game/race-line-driver";

describe("Inspector pilot: flight anticipation", () => {
  const approach = { x: 0, z: 0, vx: 0, vz: 30 };
  it("does not anticipate a jump on constant or flattening slopes", () => {
    expect(flightPreview((_x,z)=>-.4*z,approach)).toBeUndefined();
    expect(flightPreview((_x,z)=>z<10?-.5*z:-5-.2*(z-10),approach)).toBeUndefined();
  });
  it("anticipates a steepening crest before the skier reaches it", () => {
    const f=flightPreview((_x,z)=>z<15?-.1*z:-1.5-.65*(z-15),approach);
    expect(f).toBeDefined();
    expect(f!.takeoff).toBeGreaterThan(0);
    expect(f!.takeoff).toBeLessThan(.6);
    expect(f!.duration).toBeGreaterThanOrEqual(.36);
  });
  it("does not predict an extended flight at low speed", () => {
    expect(flightPreview((_x,z)=>z<15?0:-z+15,{...approach,vz:6})).toBeUndefined();
  });
});
