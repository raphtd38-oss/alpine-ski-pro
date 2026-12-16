import { assistStrength, type AssistLevel } from "./assist-level";
import { raceLineControls, plannedSpeed } from "./race-line-driver";
import { gateLocal } from "./gate-frame";
import { courseNet } from "./course";
import { clamp, type Controls, type Course, type Gate, type SkierState } from "./types";

/** Shared-control layer. No direct writes to position, velocity, joints,
 * collision, scoring or timing. All assistance enters through Controls. */
export interface AssistAdvice {
  steer:number;
  brake:boolean;
  tuck:boolean;
  risk:number;
  airborne:boolean;
  overspeed:boolean;
  /** Raw planner intent, retained while steering is smoothed. */
  pivot?:boolean;
  push?:boolean;
}
const finite=(v:number,fallback=0)=>Number.isFinite(v)?v:fallback;
const neutralControls:Controls={steer:0,brake:false,tuck:false,jump:false};
export function combinePilotControls(input:Controls, advice:AssistAdvice, level:AssistLevel):Controls {
  const strength=assistStrength(level);
  if(strength===0)return input;
  if(advice.airborne)return strength===1?{...neutralControls}:input;
  const target=clamp(finite(advice.steer),-1,1);
  if(strength===1)return {steer:target,brake:advice.brake,tuck:advice.tuck&&!advice.brake,jump:false,push:advice.push};
  const manual=clamp(finite(input.steer),-1,1);
  // Below 100%, never take over a deliberate manual maneuver.
  if(input.brake)return {...input,steer:manual,tuck:false};
  const manualActive=Math.abs(manual)>=.12;
  if(manualActive && (manual*target<=0 || Math.abs(manual)>=Math.abs(target)))return input;
  const steer=clamp(manual+(target-manual)*strength,-1,1);
  // Assistance is steering-only. No AI brake, pivot, schuss or jump
  // until the player explicitly selects the full automatic driver.
  return {...input,steer};
}

/** Predict the current gate-plane crossing from travel velocity. Single
 * pole slalom is one-sided: the unmarked outside is not a forbidden area. */
export function gatePredictionRisk(gate:Gate|undefined,s:Pick<SkierState,"x"|"z"|"vx"|"vz">):number {
  if(!gate || !Number.isFinite(gate.width) || gate.width<=0)return 0;
  const p=gateLocal(gate,s),q=gateLocal(gate,{x:s.x+s.vx,z:s.z+s.vz});
  const normal=q.z-p.z;
  if(p.z>=0||normal<=.5)return 0;
  const t=-p.z/normal;
  if(t>2.2)return 0;
  const x=p.x+(q.x-p.x)*t;
  const reach=gate.singlePole?(gate.turnSide??(gate.id%2===0?1:-1))*x:Math.abs(x);
  return clamp((reach-gate.width*.28)/(gate.width*.40),0,1)*clamp((2.2-t)/.8,0,1);
}

/** Speed alone can be hazardous even with a perfect predicted gate crossing. */
export function overspeedRisk(speed:number,cap:number):number {
  if(!Number.isFinite(speed)||!Number.isFinite(cap)||cap<=0||speed<=cap+1.5)return 0;
  return clamp(.81+(speed-cap-1.5)/Math.max(3,cap*.2),0,1);
}

/** Recalculate path advice at 20 Hz; interpolate steering at 120 Hz.
 * This bounds CPU use without changing the existing physics timestep.
 * The player can still miss a gate, crash or deliberately leave the line. */
export class PilotAssist {
  private remaining=0;
  private gate=-1;
  private course?:Course;
  private advice?:AssistAdvice;
  private smoothed=0;
  private lastLevel=-1;
  reset() {this.remaining=0;this.gate=-1;this.course=undefined;this.advice=undefined;this.smoothed=0;this.lastLevel=-1;}
  apply(input:Controls,s:SkierState,course:Course,nextGate:number,dt:number,level:AssistLevel,grip=1):Controls {
    const strength=assistStrength(level);
    if(strength===0 || s.crashCause || s.fallen>.25 || !course.gates.length ||
      !Number.isFinite(dt) || dt<=0 || ![s.x,s.z,s.vx,s.vz,s.heading,s.height,s.normalForceLeft,s.normalForceRight].every(Number.isFinite)) {
      this.reset();return strength===1?{...neutralControls}:input;
    }
    if(this.lastLevel!==level){this.reset();this.lastLevel=level;}
    const airborne=s.height>.025 || s.normalForceLeft+s.normalForceRight<15;
    if(airborne){this.reset();return strength===1?{...neutralControls}:input;}
    // 100% is the existing full race-line driver, not a blended human input.
    if(strength===1)return raceLineControls(s,course,nextGate,{competitive:true,grip});
    this.remaining-=dt;
    if(!this.advice || this.remaining<=1e-8 || this.gate!==nextGate || this.course!==course) {
      this.remaining=.05;this.gate=nextGate;this.course=course;
      const recommended=raceLineControls(s,course,nextGate,{competitive:true,grip});
      const speed=Math.hypot(s.vx,s.vz);
      const net=courseNet(s.x+s.vx*.6,s.z+s.vz*.6,course);
      const gateRisk=gatePredictionRisk(course.gates[nextGate],s);
      const edgeRisk=clamp((finite(s.skid)-.45)/.45,0,1);
      const balanceRisk=clamp((.7-finite(s.balance,1))/.55,0,1);
      const boundaryRisk=clamp((net.edge+4)/4,0,1);
      const cap=course.gates[0]?.heading!==undefined ? plannedSpeed(course,s,{competitive:true,grip}) : Infinity;
      const speedRisk=overspeedRisk(speed,cap);
      const overspeed=speedRisk>0;
      const risk=Math.max(gateRisk,edgeRisk,balanceRisk,boundaryRisk,speedRisk);
      const brake=recommended.brake;
      this.advice={steer:finite(recommended.steer),brake,tuck:recommended.tuck&&!overspeed,risk,airborne:false,overspeed,
        pivot:recommended.brake && Math.abs(recommended.steer)>=.8};
      if(boundaryRisk>.8 && speed>3) {
        // Bias toward the piste interior if the projected velocity reaches
        // a safety net. This is a steering request, never a collision override.
        const psi=Math.atan2(s.vx,s.vz);
        const inward=-(net.nx*Math.cos(psi)-net.nz*Math.sin(psi));
        this.advice.steer=clamp(this.advice.steer*(1-boundaryRisk)+inward*boundaryRisk,-1,1);
      }
    }
    const a=this.advice!;
    this.smoothed+=(a.steer-this.smoothed)*(1-Math.exp(-Math.max(0,dt)/.075));
    return combinePilotControls(input,{...a,steer:this.smoothed},level);
  }
}
