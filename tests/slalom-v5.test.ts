import { describe, expect, it } from "vitest";
import { EQUIPMENT } from "../src/game/course";
import type { SlGate } from "../src/game/slalom/types";
import { SlalomGateJudge, newSlalomPole, poleImpulse, stepSlalomPole, SLALOM_DT } from "../src/game/slalom/gates";
import { SlalomCompetition } from "../src/game/slalom/competition";
import { DISCIPLINE_PHYSICS } from "../src/game/discipline-physics";

// The analytic Planai layout (buildPlanai) was removed with the beta slalom
// scene; the slalom is now set on the measured Planai terrain and checked in
// tests/measured-courses.test.ts. The ski profile check stays here.
describe("SL ski profile", () => {
  it("uses an SL ski and a more responsive edge than SG", () => {
    expect(EQUIPMENT.SL.length).toBe(1.65);
    expect(DISCIPLINE_PHYSICS.SL.edgeResponse).toBeGreaterThan(DISCIPLINE_PHYSICS.SG.edgeResponse);
    expect(SLALOM_DT).toBe(1/120);
  });
});
describe("slalom gate judge", () => {
  // First gate of the former Planai layout: turning pole at x 0, 5 m gate.
  const gate:SlGate={id:0,color:"red",figure:"open",group:0,turning:{x:0,z:20},outside:{x:5,z:20},width:5,changesDirection:false};
  const x=(gate.turning.x+gate.outside.x)/2,z=gate.turning.z;
  const pose=(dz:number, bad=false)=>({
    left:{x:bad?gate.turning.x-.3:x-.15,z:z+dz},
    right:{x:x+.15,z:z+dz},
    feet:{x,z:z+dz},
  });
  it("requires both tips and the feet in the opening",()=>{
    const j=new SlalomGateJudge(gate,{x:0,z:1});
    expect(j.update(pose(-1),pose(1))).toBe("passed");
  });
  it("distinguishes straddling",()=>{
    const j=new SlalomGateJudge(gate,{x:0,z:1});
    expect(j.update(pose(-1,true),pose(1,true))).toBe("straddle");
  });
  it("clears passage after a reverse crossing",()=>{
    const j=new SlalomGateJudge(gate,{x:0,z:1});
    j.update(pose(-1),pose(1));
    expect(j.update(pose(1),pose(-1))).toBe("pending");
  });
});
describe("single pole hinge",()=>{
  it("bends under contact and returns upright without numerical explosion",()=>{
    const p=newSlalomPole();
    poleImpulse(p,{x:2,z:4},.8);
    let max=0;
    for(let i=0;i<600;i++){
      stepSlalomPole(p);
      const bend=Math.hypot(p.ax,p.az);
      expect(Number.isFinite(bend)).toBe(true);
      max=Math.max(max,bend);
    }
    expect(max).toBeGreaterThan(.1);
    expect(max).toBeLessThanOrEqual(1.480001);
    expect(Math.hypot(p.ax,p.az)).toBeLessThan(.001);
  });
});
describe("two-run competition",()=>{
  it("qualifies 30, reverses order and rejects unqualified entries",()=>{
    const c=new SlalomCompetition();
    for(let bib=1;bib<=32;bib++) c.record(1,{bib,status:"OK",time:50+bib/10});
    c.record(1,{bib:33,status:"DNF",time:0});
    const order=c.closeFirst();
    expect(order).toEqual(Array.from({length:30},(_,i)=>30-i));
    expect(()=>c.record(2,{bib:31,status:"OK",time:50})).toThrow();
    for(const bib of order)c.record(2,{bib,status:bib===1?"DSQ":"OK",time:49+bib/10});
    expect(c.phase).toBe("complete");
    expect(c.standings()[0]).toMatchObject({bib:2,total:99.4,rank:1});
    expect(c.standings()).toHaveLength(29);
  });
  it("preserves equal cumulative ranking and rejects duplicate results",()=>{
    const c=new SlalomCompetition();
    c.record(1,{bib:1,status:"OK",time:50});
    expect(()=>c.record(1,{bib:1,status:"OK",time:51})).toThrow();
    c.record(1,{bib:2,status:"OK",time:51});
    c.closeFirst();
    c.record(2,{bib:2,status:"OK",time:49});
    c.record(2,{bib:1,status:"OK",time:50});
    expect(c.standings().map(r=>r.rank)).toEqual([1,1]);
  });
});
