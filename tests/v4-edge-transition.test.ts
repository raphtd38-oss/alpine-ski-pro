import {describe,it,expect} from "vitest";
import {SuperGCompetitionPose} from "../src/render/superg-carve-kinematics";
import {SuperGHumanReconstruction} from "../src/render/superg-human-reconstruction";
import type {Frame} from "../src/game/types";
describe("V4 crossover continuity",()=>{
 it("passes through a moving-flat transition and reverses the stance without a pose snap",()=>{
  const m=new SuperGCompetitionPose(),h=new SuperGHumanReconstruction();
  let time=0,previousBank=0,previousHeight=0,seenFlatTransition=false,peakCrossover=0;
  let leftBank=0,rightBank=0,maxBankStep=0,maxHeightStep=0;
  for(let i=0;i<240;i++){
   const edge=i<90?.9:i<126?.9-1.8*(i-90)/36:-.9;
   const load=.5+edge*.35;
   const f:Frame={t:time,x:0,z:time*28,heading:edge*.15,edge,height:0,tuck:.5,fallen:0,
    vx:0,vz:28,startPhase:14,pressure:1.15,lateralAcceleration:edge*15,load,
    normalForceLeft:load*1000,normalForceRight:(1-load)*1000};
   const raw=m.sample(f,1/60),pose=h.sample(raw,f,1/60,true);time+=1/60;
   if(raw.phase==="transition"&&Math.abs(raw.edge)<.09)seenFlatTransition=true;
   peakCrossover=Math.max(peakCrossover,h.getDiagnostics().crossover);
   if(i===89)leftBank=pose.bankDeg;if(i===239)rightBank=pose.bankDeg;
   if(i>0){maxBankStep=Math.max(maxBankStep,Math.abs(pose.bankDeg-previousBank));maxHeightStep=Math.max(maxHeightStep,Math.abs(pose.pelvisHeightM-previousHeight));}
   previousBank=pose.bankDeg;previousHeight=pose.pelvisHeightM;
  }
  expect(seenFlatTransition).toBe(true);expect(peakCrossover).toBeGreaterThan(.5);
  expect(leftBank).toBeLessThan(-20);expect(rightBank).toBeGreaterThan(20);
  expect(maxBankStep).toBeLessThan(12);expect(maxHeightStep).toBeLessThan(.035);
 });
});
