import {readFileSync,statSync} from "node:fs";
import {describe,expect,it} from "vitest";
import {MOTIONS_URL,PEOPLE_URL} from "../src/render/people/people";
import {readMotions} from "../src/render/people/motion";
import {HUMAN_START_ASSETS,physioPass,START_STAFF,staffTVClip} from "../src/render/start-human-actors";

describe("real Rocketbox staff performance and owner AssetSmith provenance",()=>{
  it("choreographs real mocap to the TV coach cut and actual GO countdown",()=>{
    expect(staffTVClip("coach",1,-10)).toBe("Idle");
    expect(staffTVClip("coach",1,-4.1)).toBe("Cheer");
    expect(staffTVClip("coach",1,-.43)).toBe("Wave");
    expect(staffTVClip("coach",1,.8)).toBe("Idle");
  });
  it("keeps the second coach and race official independent of the lead",()=>{
    expect(staffTVClip("coach",2,-4.1)).toBe("Think");
    expect(staffTVClip("referee",0,-.2)).toBe("Phone");
    expect(staffTVClip("camera",3,-.2)).toBe("Idle");
  });
  it("does not emit erratic states with undefined or non-finite timer",()=>{
    for(const phase of [NaN,Infinity,-Infinity,undefined,1e10,-1e10]){
      expect(["Idle","Cheer","Wave","Think","Phone"])
        .toContain(staffTVClip("coach",1,phase));
    }
  });
  it("asks only for gestures that each one knows, from files served with the game",()=>{
    const bin=readFileSync("public/"+MOTIONS_URL);
    const {people}=readMotions(bin.buffer.slice(bin.byteOffset,bin.byteOffset+bin.length) as ArrayBuffer);
    for(const {who,role,performer,clips} of START_STAFF){
      for(let phase=-12;phase<5;phase+=.05){
        const gesture=clips[staffTVClip(role,performer,phase)];
        expect(gesture&&people[who].moves[gesture],`${who} at ${phase.toFixed(2)} s`).toBeDefined();
      }
    }
    expect(PEOPLE_URL).toBe("assets/people/people.glb");
    expect(statSync("public/"+PEOPLE_URL).size).toBeGreaterThan(5e6);
    expect(HUMAN_START_ASSETS.skier).toBe("artwork/references/waiting-skier-assetsmith.glb");
    expect(HUMAN_START_ASSETS.skierSha256).toMatch(/^[a-f0-9]{64}$/);
  });
  it("sends the physiotherapist across the aisle, at a walk, before the coaches are filmed",()=>{
    expect(physioPass(undefined)).toBeNull();
    expect(physioPass(-9.5)).toBeNull();
    expect(physioPass(-4.6)).toBeNull();
    const walk=[-9.4,-8,-6.5,-4.7].map(phase=>physioPass(phase)!);
    for(let k=1;k<walk.length;k++)expect(walk[k].x).toBeGreaterThan(walk[k-1].x+1);
    // Metres walked over the ground and in the recorded steps are the same.
    for(const p of walk)expect(p.x-walk[0].x).toBeCloseTo(p.walked-walk[0].walked,6);
    expect((walk[3].x-walk[0].x)/4.7).toBeGreaterThan(.8);
    expect((walk[3].x-walk[0].x)/4.7).toBeLessThan(1.6);
  });
});
