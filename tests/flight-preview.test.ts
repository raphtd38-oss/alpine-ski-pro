import { describe, expect, it } from "vitest";
import { crestSpeedLimit, nearestGateSegment } from "../src/game/race-line-driver";
import type { RacingLine } from "../src/game/racing-line";

describe("Inspector pilot: turn and crest anticipation", () => {
  it("does not limit straight jumps or gentle slopes", () => {
    expect(crestSpeedLimit("DH",-.05,0)).toBe(Infinity);
    expect(crestSpeedLimit("GS",-.005,.35)).toBe(Infinity);
    expect(crestSpeedLimit("GS",.05,.35)).toBe(Infinity);
  });
  it("anticipates a turning crest using the snow-contact acceleration budget", () => {
    expect(crestSpeedLimit("GS",-.04,.25)).toBeCloseTo(Math.sqrt(6/.04));
    expect(crestSpeedLimit("GS",-.08,.25)).toBeLessThan(crestSpeedLimit("GS",-.04,.25));
    expect(crestSpeedLimit("DH",-.04,.25)).toBe(22);
  });
  it("selects the current combination segment even when another leg is closer", () => {
    const samples=[
      {x:0,z:0,s:0},{x:0,z:5,s:5},{x:4,z:5,s:9},
      {x:4,z:8,s:12},{x:0,z:6,s:17},{x:0,z:12,s:23}
    ].map(p=>({...p,heading:0,curvature:0}));
    const line:RacingLine={samples,knots:[0,1,3,5],length:23,zmax:[0,5,5,8,8,12]};
    expect(nearestGateSegment(line,{x:0,z:6},1,3,0)).toBe(1);
    expect(nearestGateSegment(line,{x:0,z:6},3,5,0)).toBe(4);
  });
});
