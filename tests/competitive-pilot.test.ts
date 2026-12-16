import { describe,it,expect } from "vitest";
import { competitionPoleClearance, measuredRacingTargets, measuredRacingLine } from "../src/game/race-spline";
import { raceTurnMargin } from "../src/game/race-line-driver";
import { guardGateSteer } from "../src/game/gate-steer-guard";
import { gateLocal } from "../src/game/gate-frame";
import type { Gate } from "../src/game/types";

describe("Competition pilot profile",()=>{
  const sl:Gate={id:1,x:0,z:30,width:5,heading:0,turnSide:1,gateKind:"slalom",singlePole:true,estimated:true};
  const gs:Gate={...sl,gateKind:"speed",singlePole:false,width:8};
  it("permits shoulder/arm proximity without targeting the boots at a pole",()=>{
    expect(competitionPoleClearance(sl)).toBeGreaterThan(.192);
    expect(competitionPoleClearance(gs)).toBeGreaterThan(.43);
    for(const g of [sl,gs])expect(competitionPoleClearance(g)).toBeLessThan(.86);
    const s={x:gs.width/2-.75,z:gs.z-8,vx:0,vz:12,height:0,heading:0};
    expect(guardGateSteer(.8,gs,s,true)).toBe(.8);
    expect(guardGateSteer(.8,gs,{...s,x:gs.width/2+1},true)).toBeLessThan(.8);
  });
  it("keeps the normal and competitive line caches independent and gates immutable",()=>{
    const gates=[{...sl,x:-3,z:25},{...sl,id:2,x:3,z:50,turnSide:-1 as const},{...sl,id:3,x:-3,z:75}];
    const original=structuredClone(gates);
    const normal=measuredRacingLine(gates,100),competitive=measuredRacingLine(gates,100,true);
    expect(competitive).not.toBe(normal);
    expect(measuredRacingLine(gates,100)).toBe(normal);
    expect(measuredRacingLine(gates,100,true)).toBe(competitive);
    const targets=measuredRacingTargets(gates,100,true);
    for(const [i,g] of gates.entries()){
      const local=gateLocal(g,targets[i+1]);
      expect(Math.abs(local.z)).toBeLessThan(1e-8);
      expect(local.x*(g.turnSide??1)).toBeLessThanOrEqual(g.width/2-competitionPoleClearance(g)+1e-8);
    }
    expect(gates).toEqual(original);
  });
  it("adapts the competition speed margin to grip",()=>{
    expect(raceTurnMargin()).toBe(.5);
    expect(raceTurnMargin({competitive:true,grip:1})).toBeGreaterThan(.5);
    expect(raceTurnMargin({competitive:true,grip:.55})).toBeLessThan(.5);
  });
});
