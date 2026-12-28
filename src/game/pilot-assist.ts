import { assistStrength, type AssistLevel } from "./assist-level";
import { raceLineControls, plannedSpeed } from "./race-line-driver";
import { gateLocal } from "./gate-frame";
import { safetyNet } from "./finish-compound";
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
}
const finite=(v:number,fallback=0)=>Number.isFinite(v)?v:fallback;
export function combinePilotControls(input:Controls, advice:AssistAdvice, level:AssistLevel):Controls {
  const strength=assistStrength(level);
  if(!strength || advice.airborne) return input;
  const manual=clamp(finite(input.steer),-1,1);
  const target=clamp(finite(advice.steer),-1,1);
  const risk=clamp(finite(advice.risk),0,1);
  // Expert stays entirely manual outside a developing risk. Other levels
  // guide both released and held keys, but opposing manual input wins.
  if(level==="light" || level==="expert") {
    // At very low assistance a binary brake request would dominate the player.
    if(risk===0)return input;
  }
  let weight=strength<=.25?strength*risk:strength;
  if(Math.abs(manual)>.12 && manual*target<0)
    weight=Math.min(weight,.42,.90*Math.abs(manual)/(Math.abs(manual)+Math.abs(target)));
  if(input.brake)weight=Math.min(weight,.45);
  const steer=clamp(manual+(target-manual)*weight,-1,1);
  // Do not turn a low-amplitude blend into an unintended snowplough
  // during a planned pivot; keep the existing ski solver's brake semantics.
  const pivotRequested=advice.brake && Math.abs(target)>=.8;
  const canBrake=!pivotRequested || Math.abs(steer)>=.8 || advice.overspeed;
  const assistBrake=canBrake && level!=="light" && (strength>=.5||risk>.8)
    && advice.brake && (level!=="expert" || advice.overspeed);
  const brake=input.brake||assistBrake;
  const tuck=!brake && (input.tuck || (level==="beginner" && advice.tuck && Math.abs(manual)<.12 && risk<.35));
  return {...input,steer,brake,tuck};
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

/** Recalculate path advice at 20 Hz; interpolate steering at 120 Hz.
 * This bounds CPU use without changing the existing physics timestep.
 * The player can still miss a gate, crash or deliberately leave the line. */
/** Share of the reference racer's speed margin the assistance plans with
 * (beginner and intermediate). A player answers 0.2 to 0.3 s late: at the
 * racer's own pace the help carried them into the gates too fast, and with
 * the beginner level 2 simulated players in 12 finished the Super-G, against
 * 11 with no help at all (docs/CHANGEMENT_DE_CARRE.md). */
const ASSIST_CALM:Record<Course["id"],number>={SL:.5,GS:.65,SG:.65,DH:1};
export class PilotAssist {
  private remaining=0;
  private gate=-1;
  private course?:Course;
  private advice?:AssistAdvice;
  private smoothed=0;
  reset() {this.remaining=0;this.gate=-1;this.course=undefined;this.advice=undefined;this.smoothed=0;}
  apply(input:Controls,s:SkierState,course:Course,nextGate:number,dt:number,level:AssistLevel,grip=1):Controls {
    if(level==="simulation" || s.crashCause || s.fallen>.25) {this.reset();return input;}
    // Use the physical reference driver directly, including anticipatory
    // load transfer and speed planning. No input filter lag on short SL gates.
    if(level==="automatic") return raceLineControls(s,course,nextGate);
    const airborne=s.height>.025 || s.normalForceLeft+s.normalForceRight<15;
    if(airborne){this.reset();return input;}
    this.remaining-=dt;
    if(!this.advice || this.remaining<=1e-8 || this.gate!==nextGate || this.course!==course) {
      this.remaining=.05;this.gate=nextGate;this.course=course;
      const calm=assistStrength(level)<=.25 ? 1 : ASSIST_CALM[course.id];
      const recommended=raceLineControls(s,course,nextGate,calm);
      const speed=Math.hypot(s.vx,s.vz);
      const net=safetyNet(s.x+s.vx*.6,s.z+s.vz*.6,course);
      const gateRisk=gatePredictionRisk(course.gates[nextGate],s);
      const edgeRisk=clamp((finite(s.skid)-.45)/.45,0,1);
      const balanceRisk=clamp((.7-finite(s.balance,1))/.55,0,1);
      const boundaryRisk=clamp((net.edge+4)/4,0,1);
      const risk=Math.max(gateRisk,edgeRisk,balanceRisk,boundaryRisk);
      const cap=course.gates[0]?.heading!==undefined ? plannedSpeed(course,s,calm)*Math.sqrt(clamp(finite(grip,1)/(s.snowHold??1),.55,1)) : Infinity;
      const overspeed=speed>cap+1.5;
      const brake=recommended.brake || (overspeed && Math.abs(recommended.steer)<.8);
      this.advice={steer:finite(recommended.steer),brake,tuck:recommended.tuck&&!overspeed,risk,airborne:false,overspeed};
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
