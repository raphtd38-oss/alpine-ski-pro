import { gradient } from "./course";
import { stepPhysics } from "./physics";
import { finishRunoutControls } from "./finish-timing";
import { angleDiff, clamp, type Course, type Equipment, type Result, type SkierState } from "./types";
export type FinishMood = "leader" | "satisfied" | "disappointed" | "training";
/** Existing local records only; no simulated World Cup rivals. */
export function finishStanding(result:Result, records:readonly Result[], training:boolean){
  if(training) return {rank:0,mood:"training" as FinishMood};
  if(!result.valid) return {rank:0,mood:"disappointed" as FinishMood};
  const rank=1+records.filter(r=>r.valid&&r.time<result.time).length;
  return {rank,mood:(rank===1?"leader":rank<=3?"satisfied":"disappointed") as FinishMood};
}
/** Same race surface solver, followed by static snow friction only at walking
 * pace and on a sufficiently gentle slope. Never zero race-speed momentum. */
export function canHoldFinishSlope(gx:number,gz:number,grip:number,ice:number){
  // Engaged steel edges can hold a larger grade than flat sliding bases.
  // Conservative effective static coefficient, reduced on ice.
  return Math.hypot(gx,gz)<=.48*clamp(grip,.55,1.15)*(1-.35*clamp(ice,0,1));
}
export function stepFinishRunout(s:SkierState,c:Course,e:Equipment,dt:number,elapsed:number,grip=1,ice=0,depth=0){
  if(elapsed>=.18 && s.height<=.005 && Math.hypot(s.vx,s.vz)<1.15 && s.fallen<=0){
    const [gx,gz]=gradient(s.x,s.z,c);
    if(canHoldFinishSlope(gx,gz,grip,ice)){
      s.vx=0;s.vz=0;s.slip=0;s.skid=0;s.chatter=0;s.yawRate=0;s.lateralAcceleration=0;
      return true;
    }
  }
  stepPhysics(s,finishRunoutControls(s,c,elapsed),e,c,dt,grip,ice,depth);
  return false;
}
export function finishReactionAmount(stoppedFor:number){
  const u=clamp(stoppedFor/.65,0,1);
  return u*u*(3-2*u);
}
/** Aim toward the existing timing board in the athlete's heading frame. */
export function finishBoardLook(s:Pick<SkierState,"x"|"z"|"heading">,c:Course){
  return clamp(angleDiff(Math.atan2(c.width/2+7-s.x,c.length+18-s.z),s.heading)*180/Math.PI,-55,55);
}
