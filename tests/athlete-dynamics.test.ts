import { describe,expect,it } from "vitest";
import { COURSES,EQUIPMENT } from "../src/game/course";
import { initialState,FIXED_DT,stepPhysics } from "../src/game/physics";
import { beginMajorCrash } from "../src/game/crash";
import { THIGH,SHANK,JOINT,RAD,motor,drive,kneeFromLength,kneeMomentArm } from "../src/game/athlete/anatomy";
import { ANKLE_ABOVE_BASE,BOOT_LENGTH,BOOT_SOLE_Y,STATIONS,sectionHeight,skiWidth,skiFootprint } from "../src/game/athlete/ski";
import type { SkierState } from "../src/game/types";

const c=COURSES.SG,e=EQUIPMENT.SG;
function advance(s:SkierState,ticks:number,steer=0,tuck=false,jump=false){
  for(let i=0;i<ticks;i++)stepPhysics(s,{steer,tuck,jump,brake:false},e,c,FIXED_DT);
  return s.mechanics!;
}
describe("body, equipment and snow in SI units",()=>{
  it("uses the knee moment arm corresponding to the change of chain length",()=>{
    for(const angle of [15,45,95,130].map(v=>v*RAD)){
      const length=(a:number)=>Math.sqrt(THIGH**2+SHANK**2+2*THIGH*SHANK*Math.cos(a));
      const l=length(angle);
      expect(kneeFromLength(l)).toBeCloseTo(angle,6);
      expect(kneeMomentArm(angle,l)).toBeCloseTo((length(angle-.0001)-length(angle+.0001))/.0002,5);
    }
  });
  it("damps the joints and respects the equipped cuff and elbow end stops",()=>{
    for(const joint of [JOINT.cuff,JOINT.elbow,JOINT.forearm,JOINT.pole]){
      const m=motor();
      for(const target of [10,-10]){
        for(let i=0;i<1200;i++)drive(m,joint,target,0,FIXED_DT/3);
        expect(m.angle).toBeGreaterThanOrEqual(joint.min);expect(m.angle).toBeLessThanOrEqual(joint.max);
        expect(Math.abs(m.torque)).toBeLessThanOrEqual(joint.maxTorque);
      }
    }
  });
  it("has a continuous SG sidecut, camber and raised shovel",()=>{
    expect(e.length).toBe(2.12);expect(e.radius).toBeGreaterThanOrEqual(45);
    expect(skiWidth(0,e)).toBeLessThanOrEqual(.065);
    expect(skiWidth(.43*e.length,e)).toBeLessThanOrEqual(.095);
    expect(sectionHeight(.5*e.length,e.length,0)).toBeGreaterThan(.03);
    expect(sectionHeight(.43*e.length,e.length,0)).toBeLessThan(sectionHeight(0,e.length,0));
    expect(BOOT_SOLE_Y).toBeLessThan(.05);expect(ANKLE_ABOVE_BASE).toBeGreaterThan(BOOT_SOLE_Y);expect(BOOT_LENGTH).toBe(.312);
  });
  it("sweeps the two manufactured tips independently when judging a gate",()=>{
    const s=initialState();
    const a=skiFootprint(s,e.length);
    expect(a.right.x-a.left.x).toBeCloseTo(.384,7);
    expect(a.left.z-s.z).toBeCloseTo(e.length/2,7);
    s.skiYawLeft=.3;
    const b=skiFootprint(s,e.length);
    expect(b.right).toEqual(a.right);
    expect(b.left.x-a.left.x).toBeCloseTo(.5*e.length*Math.sin(.3),7);
  });
  it("transmits a starting push only through a planted shaft",()=>{
    const active=initialState(),passive=initialState();
    let impulse=0;
    for(let i=0;i<220;i++){
      for(const [s,push] of [[active,true],[passive,false]] as const){
        stepPhysics(s,{steer:0,tuck:false,brake:false,jump:false,push},e,c,FIXED_DT);
        for(const ski of s.mechanics!.skis){
          if(!ski.anchor || !push)expect(ski.poleForce).toBe(0);
          if(push)impulse+=ski.poleForce*FIXED_DT;
        }
      }
    }
    expect(impulse).toBeGreaterThan(1);
    expect(active.vz).toBeGreaterThan(passive.vz);
  });
  for(const sign of [-1,1]) for(const speed of [15,24]){
    it("loads the outside ski and changes course with signed contact at "+speed+" m/s, sign "+sign,()=>{
      const s={...initialState(),vz:speed};
      // Compare impulses over the loaded phase. The centre of the first
      // terrain crest can unload both skis at the faster approach speed.
      let outsideImpulse=0,insideImpulse=0,kneeDifference=0;
      for(let tick=0;tick<95;tick++) {
        const {skis}=advance(s,1,.78*sign);
        const outer=skis[sign===1?0:1],inner=skis[sign===1?1:0];
        outsideImpulse+=outer.load*FIXED_DT;insideImpulse+=inner.load*FIXED_DT;
        if(outer.load+inner.load>150)kneeDifference+=inner.knee-outer.knee;
      }
      const m=s.mechanics!;
      expect(outsideImpulse).toBeGreaterThan(insideImpulse);
      expect(kneeDifference).toBeGreaterThan(0);
      expect(s.vx*sign).toBeGreaterThan(0);
      for(const ski of m.skis){
        expect(ski.contacts).toHaveLength(STATIONS.length);
        expect(ski.contacts.reduce((sum,p)=>sum+p.normal,0)).toBeCloseTo(ski.load,6);
        for(const p of ski.contacts){expect(p.normal).toBeGreaterThanOrEqual(0);expect(p.penetration).toBeLessThan(.035);}
      }
    });
  }
  it("responds continuously to a release and to aerodynamic flexion",()=>{
    const s={...initialState(),vz:20};
    const m=advance(s,75,.8);const before=m.bank.angle,elbow=m.skis[0].elbow.angle;
    advance(s,1,-.8,true);expect(m.bank.angle).toBeGreaterThan(0);
    advance(s,115,-.8,true);expect(m.bank.angle).toBeLessThan(before);
    expect(m.trunk.angle).toBeGreaterThan(.68);
    expect(m.skis[0].elbow.angle).toBeGreaterThan(elbow);
    expect(m.skis[0].roll.angle).toBeLessThan(0);
  });
  it("unloads ten contacts in flight and rebuilds support on landing",()=>{
    const s={...initialState(),height:.75,vz:18};
    const m=advance(s,3);
    expect(m.skis.every(k=>k.contacts.every(p=>p.normal===0))).toBe(true);
    let impact=0,pressure=0;
    for(let i=0;i<240;i++){advance(s,1);impact=Math.max(impact,s.landingShock);pressure=Math.max(pressure,s.pressure);}
    expect(pressure).toBeGreaterThan(1.2);expect(impact).toBeGreaterThan(0);
  });
  it("carries a fall impulse through a bounded side roll on either side",()=>{
    for(const side of [-1,1]){
      const s={...initialState(),vz:12};
      advance(s,18);beginMajorCrash(s,"boundary",side,.7);advance(s,1);
      const first=s.athlete!.bank;advance(s,140);
      expect(side*(s.athlete!.bank-first)).toBeGreaterThan(.65);
      expect(Math.abs(s.athlete!.bank)).toBeLessThan(1.8);
      expect(s.crashCause).toBe("boundary");
    }
  });
});
