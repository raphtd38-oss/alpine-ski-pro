import {describe,it,expect} from "vitest";
import {START_HOUSE_DIMENSIONS} from "../src/render/worldcup-start-compound";
import {planStartBroadcast} from "../src/render/worldcup-start-broadcast";
import {START_STANCE_Z} from "../src/game/start-gate";

describe("World Cup television start area — shots and dimensions",()=>{
  it("stages waiting racer, coach, technical, close-up and launch shots",()=>{
    const timeline=[-9.5,-6.7,-4.1,-2.5,-1.0,.4].map(x=>
      planStartBroadcast(x,0)?.name);
    expect(timeline).toEqual([
      "establishing","athlete-queue","coaches",
      "technical-timing","starter-closeup","launch",
    ]);
  });
  it("matches the reference's COMPACT flat-topped start booth, not a 22m chalet",()=>{
    const w=START_HOUSE_DIMENSIONS.halfWidth*2;
    const d=START_HOUSE_DIMENSIONS.frontZ-START_HOUSE_DIMENSIONS.backZ;
    expect(w).toBeGreaterThan(7);
    expect(w).toBeLessThan(9);
    expect(d).toBeGreaterThan(4);
    expect(d).toBeLessThan(5);
    expect(START_HOUSE_DIMENSIONS.eaveHeight).toBeLessThan(3.7);
    expect(START_HOUSE_DIMENSIONS.ridgeHeight-
      START_HOUSE_DIMENSIONS.eaveHeight).toBeLessThan(.2);
    expect(START_HOUSE_DIMENSIONS.frontZ).toBeLessThan(4.05);
  });
  it("returns null after 16m and allows standard broadcast/chase to resume",()=>{
    for(const t of [-10.03,2.1,7])
      expect(planStartBroadcast(t,0)).toBeNull();
    expect(planStartBroadcast(-.5,17)).toBeNull();
    expect(planStartBroadcast(undefined,0)).toBeNull();
    expect(planStartBroadcast(Number.NaN,0)).toBeNull();
  });
  it("tracks the physically simulated exit only during launch, not prestart",()=>{
    const p=planStartBroadcast(-.5,0)!;
    expect(planStartBroadcast(-.5,10)).not.toBeNull();
    const launch0=planStartBroadcast(.5,0)!;
    const launch12=planStartBroadcast(.5,12)!;
    // The racer waits with his boots at START_STANCE_Z (3.83 m). Aimed at
    // z = 3, where he once stood, the camera showed the next racer behind him.
    expect(Math.abs(p.focusZ-START_STANCE_Z)).toBeLessThan(.5);
    expect(p.cameraZ).toBeGreaterThan(START_STANCE_Z+1);
    expect(p.cameraZ-p.focusZ).toBeLessThan(4);
    expect(planStartBroadcast(-2,0)!.focusZ).toBeGreaterThan(-.5);
    // The lens shows the head and poles without cutting off the skinned
    // race bib (framing of each shot: depart-portillon.test.ts).
    expect(p.fovDeg).toBeLessThanOrEqual(45);
    const coach=planStartBroadcast(-4.1,0)!;
    const queue=planStartBroadcast(-6.6,0)!;
    expect(coach.name).toBe("coaches");
    // Lead coach moved to a proven on-screen position, not behind the vinyl.
    expect(coach.focusX).toBeCloseTo(-2.22,2);
    expect(coach.cameraX).not.toBe(queue.cameraX);
    expect(coach.focusZ).not.toBe(queue.focusZ);
    // The backup shoulder-level angle is deliberately wider: the former
    // closeup cut was occluded by an opaque tent panel in actual screenshots.
    expect(planStartBroadcast(-4.1,0)!.fovDeg).toBeLessThan(50);
    expect(launch12.focusZ).toBeGreaterThan(launch0.focusZ);
    expect(launch12.cameraZ).toBeGreaterThan(launch0.cameraZ);
    expect(launch0.fovDeg).toBeGreaterThan(36);
  });
  it("only outputs valid finite camera coordinates, never drives race input",()=>{
    for(let phase=-10;phase<2;phase+=.047){
      const x=planStartBroadcast(phase,0)!;
      for(const key of ["cameraX","cameraZ","heightAboveSnowM",
        "focusX","focusZ","focusAboveSnowM","fovDeg"] as const)
        expect(Number.isFinite(x[key])).toBe(true);
      expect(x).not.toHaveProperty("startGateAngle");
      expect(x).not.toHaveProperty("skiYaw");
      expect(x).not.toHaveProperty("acceleration");
    }
  });
});
