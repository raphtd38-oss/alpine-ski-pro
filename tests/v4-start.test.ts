import {describe,it,expect} from "vitest";
import {Race} from "../src/game/race";
import type {Course} from "../src/game/types";
import {planStartBroadcast} from "../src/render/worldcup-start-broadcast";
import {prestartWarmup} from "../src/render/prestart-warmup";
const course:Course={id:"SG",name:"Cortina",subtitle:"SG",length:2105,grade:.3,width:18,gates:[]};
describe("V4 start director",()=>{
  it("keeps the quick restart at exactly three seconds with no timed race before the wand",()=>{
    const r=new Race(course,"SG");r.start(true);
    expect(r.countdown).toBe(3);
    for(let i=0;i<359;i++)r.tickCountdown(1/120);
    expect(r.phase).toBe("countdown");
    r.tickCountdown(1/120);
    expect(r.phase).toBe("racing");expect(r.time).toBe(0);
    expect(r.startGateOpened).toBe(false);expect(r.startGateImpulseTime).toBeNull();
    r.openStartGate(.5,1/120);expect(r.startGateOpened).toBe(true);
    const full=new Race(course,"SG");full.start();expect(full.countdown).toBe(10);
  });
  it("offers distinct wide, helmet and glove compositions",()=>{
    const frames=[-9.7,-9,-8.3].map(p=>planStartBroadcast(p,3)!);
    expect(frames.map(f=>f.id)).toEqual([0,6,7]);
    expect(frames[1].fovDeg).toBeLessThan(frames[0].fovDeg);
    expect(frames[2].focusAboveSnowM).toBeLessThan(frames[1].focusAboveSnowM);
    expect(planStartBroadcast(2.1,3)).toBeNull();
  });
  it("keeps procedural preparation continuous and bounded",()=>{
    let prev=prestartWarmup(-10);
    for(let i=1;i<1200;i++){
      const now=prestartWarmup(-10+i/120);
      expect(Math.abs(now.armOffsetY[0]-prev.armOffsetY[0])).toBeLessThan(.02);
      expect(Math.abs(now.armOffsetY[1]-prev.armOffsetY[1])).toBeLessThan(.02);
      prev=now;
    }
  });
});