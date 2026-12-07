import {describe,it,expect} from "vitest";
import {horizontalPathRadius} from "../src/game/carving";
import {DISCIPLINE_PHYSICS, outsideLoadTarget, dragArea} from "../src/game/discipline-physics";
import {FIXED_DT, initialState, stepPhysics, SKIER_MASS_KG} from "../src/game/physics";
import {COURSES,EQUIPMENT} from "../src/game/course";
import {raceLineControls} from "../src/game/race-line-driver";
import {SuperGCompetitionPose} from "../src/render/superg-carve-kinematics";
import {SuperGHumanReconstruction} from "../src/render/superg-human-reconstruction";
import type {Frame} from "../src/game/types";
const sg=DISCIPLINE_PHYSICS.SG;
describe("V4 force-driven athlete",()=>{
  it("uses mirrored load, unloads during reversal and in flight",()=>{
    const a=outsideLoadTarget(.9,15,10,0,sg);
    const b=outsideLoadTarget(-.9,-15,10,0,sg);
    expect(a).toBeGreaterThan(.75);expect(a+b).toBeCloseTo(1);
    expect(outsideLoadTarget(-.2,15,10,0,sg)).toBe(.5);
    expect(outsideLoadTarget(.9,15,0,0,sg)).toBe(.5);
    expect(outsideLoadTarget(.9,15,10,.9,sg)).toBeLessThan(a);
  });
  it("has differentiated discipline profiles and continuous aero area",()=>{
    expect(DISCIPLINE_PHYSICS.SL.edgeResponse).toBeGreaterThan(sg.edgeResponse);
    expect(DISCIPLINE_PHYSICS.DH.dragTuckM2).toBeLessThan(sg.dragTuckM2);
    expect(dragArea(sg,true,.9,false)).toBeGreaterThan(dragArea(sg,true,0,false));
    expect(dragArea(sg,true,.9,false)).toBeLessThan(dragArea(sg,false,.9,false));
  });
  it("uses actual load per foot and reinforces rather than cancels inward bank",()=>{
    const model=new SuperGCompetitionPose(), human=new SuperGHumanReconstruction();
    let result;
    for(let i=0;i<180;i++){
      const f:Frame={t:i/60,x:0,z:i*.45,heading:.25,edge:.9,vx:5,vz:27,height:0,tuck:.5,fallen:0,
        startPhase:12,pressure:1.2,lateralAcceleration:15,load:.85,normalForceLeft:850,normalForceRight:150};
      const raw=model.sample(f,1/60);
      result=human.sample(raw,f,1/60,true);
    }
    expect(result!.rightFoot.visualLoad).toBeCloseTo(.85);
    expect(result!.leftFoot.visualLoad).toBeCloseTo(.15);
    expect(result!.bankDeg).toBeLessThan(-25);
    expect(result!.spineRollDeg).toBeGreaterThan(0);
  });
  it("runs the complete schematic Cortina course at 120 Hz and reports the measured simulation",()=>{
    const c=COURSES.SG,e=EQUIPMENT.SG,s=initialState();
    let gate=0,ticks=0,flightTicks=0,falls=0,peakSpeed=0,peakLateral=0,peakNormal=0,minRadius=1e6;
    let peakLoad=.5, maxLoadError=0,peakAcceleration=0,minimumPathRadius=1e6; let lastFallen=0;
    for(;ticks<120*240 && s.z<c.length;ticks++){
      while(gate<c.gates.length && s.z>c.gates[gate].z)gate++;
      const u=raceLineControls(s,c,gate), vx=s.vx,vz=s.vz;
      stepPhysics(s,u,e,c,FIXED_DT);
      const speed=Math.hypot(s.vx,s.vz);
      peakSpeed=Math.max(peakSpeed,speed);
      peakAcceleration=Math.max(peakAcceleration,Math.hypot(s.vx-vx,s.vz-vz)/FIXED_DT);
      if(speed>10&&Math.hypot(vx,vz)>10&&!s.fallen&&s.height===0)minimumPathRadius=Math.min(minimumPathRadius,horizontalPathRadius(vx,vz,(s.vx-vx)/FIXED_DT,(s.vz-vz)/FIXED_DT));
      peakLateral=Math.max(peakLateral,Math.abs(s.lateralAcceleration));
      peakNormal=Math.max(peakNormal,s.normalAcceleration);
      if(s.height>0)flightTicks++;
      if(s.fallen>0 && lastFallen<=0)falls++;
      lastFallen=s.fallen;
      if(Math.abs(s.lateralAcceleration)>2 && speed>10)minRadius=Math.min(minRadius,s.turnRadius);
      peakLoad=Math.max(peakLoad,s.load,1-s.load);
      maxLoadError=Math.max(maxLoadError,Math.abs(s.normalForceLeft+s.normalForceRight-(s.height>0?0:SKIER_MASS_KG*s.normalAcceleration)));
      if(!Number.isFinite(s.x+s.z+s.vx+s.vz+s.load+s.height))throw Error("non-finite simulation");
      if(s.height>0 && s.normalForceLeft+s.normalForceRight!==0)throw Error("airborne snow load");
    }
    console.info("V4 Cortina diagnostic",JSON.stringify({seconds:ticks*FIXED_DT,finishZ:s.z,courseLength:c.length,
      peakSpeedKmh:peakSpeed*3.6,peakLateralMps2:peakLateral,peakNormalMps2:peakNormal,
      peakHorizontalAccelerationMps2:peakAcceleration,minimumContactRadiusM:minRadius,minimumPathRadiusM:minimumPathRadius,
      peakOutsideFraction:peakLoad,flightSeconds:flightTicks*FIXED_DT,fallEpisodes:falls,forceSplitErrorN:maxLoadError}));
    expect(s.z).toBeGreaterThanOrEqual(c.length);
    expect(peakSpeed).toBeGreaterThan(15);expect(peakSpeed).toBeLessThan(60);
    expect(peakLoad).toBeGreaterThan(.55);expect(maxLoadError).toBeLessThan(1e-8);
    expect(minimumPathRadius).toBeGreaterThan(1);expect(minimumPathRadius).toBeLessThan(200);
  });
});
