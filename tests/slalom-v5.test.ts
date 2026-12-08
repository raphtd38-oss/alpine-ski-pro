import { describe, expect, it } from "vitest";
import { buildPlanai, validatePlanai, planaiHeight, PLANAI_LENGTH, SL_EQUIPMENT } from "../src/game/slalom/planai";
import { SlalomGateJudge, newSlalomPole, poleImpulse, stepSlalomPole, SLALOM_DT } from "../src/game/slalom/gates";
import { SlalomCompetition } from "../src/game/slalom/competition";
import { DISCIPLINE_PHYSICS } from "../src/game/discipline-physics";

describe("V5 Planai course data (not a playability certificate)", () => {
  for (const run of [1,2] as const) {
    it("validates layout structure for run "+run, () => {
      const gates = buildPlanai(run);
      expect(validatePlanai(gates)).toEqual([]);
      expect(gates).toHaveLength(64);
      expect(gates.filter(g=>g.figure==="hairpin")).toHaveLength(4);
      expect(gates.filter(g=>g.figure==="vertical")).toHaveLength(3);
      expect(gates.filter(g=>!g.changesDirection)).toHaveLength(2);
      expect(gates[gates.length-1].turning.z).toBeLessThan(PLANAI_LENGTH);
      expect(planaiHeight(0,0,run)-planaiHeight(0,PLANAI_LENGTH,run)).toBeCloseTo(run===1?214:218,8);
    });
  }
  it("uses independent deterministic layouts and an SL ski profile", () => {
    expect(buildPlanai(1)).toEqual(buildPlanai(1));
    expect(buildPlanai(1)).not.toEqual(buildPlanai(2));
    expect(SL_EQUIPMENT.length).toBe(1.65);
    expect(DISCIPLINE_PHYSICS.SL.edgeResponse).toBeGreaterThan(DISCIPLINE_PHYSICS.SG.edgeResponse);
    expect(SLALOM_DT).toBe(1/120);
  });
});
describe("slalom gate judge", () => {
  const gate=buildPlanai(1)[0];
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
