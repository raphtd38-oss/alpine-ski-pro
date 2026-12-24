import { gradient } from "./course";
import { PODIUM, type Field } from "./rivals";
import { stepPhysics } from "./physics";
import { finishRunoutControls } from "./finish-timing";
import { finishCompound } from "./finish-compound";
import { AIR_DENSITY, TOTAL_MASS } from "./athlete/dynamics";
import { DISCIPLINE_PHYSICS } from "./discipline-physics";
import { angleDiff, clamp, type Course, type Equipment, type Result, type SkierState } from "./types";
export type FinishMood = "leader" | "satisfied" | "disappointed" | "training";
/** Rank of a run and how the skier takes it: among the racers to beat, where a
 * personal best also satisfies, or among the records kept here on a course
 * they did not race. */
export function finishStanding(result:Result, records:readonly Result[], training:boolean, field?:Field){
  if(training) return {rank:0,mood:"training" as FinishMood};
  if(!result.valid) return {rank:0,mood:"disappointed" as FinishMood};
  const own=1+records.filter(r=>r.valid&&r.time<result.time).length, rank=field?.finish(result.time).rank??own;
  return {rank,mood:(rank===1?"leader":rank<=PODIUM||field&&own===1?"satisfied":"disappointed") as FinishMood};
}
/** Same race surface solver, followed by static snow friction only at walking
 * pace and on a sufficiently gentle slope. Never zero race-speed momentum. */
export function canHoldFinishSlope(gx:number,gz:number,grip:number,ice:number,heading?:number){
  // Engaged steel edges can hold a larger grade than flat sliding bases.
  // Conservative effective static coefficient, reduced on ice.
  const k=clamp(grip,.55,1.15)*(1-.35*clamp(ice,0,1)), grade=Math.hypot(gx,gz);
  if(heading===undefined) return grade<=.48*k;
  // With the ski direction known: the grade along the skis is held by the
  // snowplough edges (same .48), the grade across them by the uphill edges,
  // as a skier standing across a 40 deg piste (tan 40 = .84) on hard snow.
  // Skis down the fall line reduce to the rule above.
  const along=Math.abs(Math.sin(heading)*gx+Math.cos(heading)*gz);
  const across=Math.abs(Math.cos(heading)*gx-Math.sin(heading)*gz);
  return along<=.48*k&&across<=.84*k;
}
/** Additional low-speed snowplough edge resistance (Coulomb-like, not
 * proportional to velocity). A viscous drag alone leaves a terminal crawl
 * on a downhill finish apron. Force is bounded by the local snow support,
 * tapers in from 6 m/s, and never reverses the velocity. */
export function finishLowSpeedBrake(vx:number,vz:number,gx:number,gz:number,dt:number,grip:number,ice:number){
  const speed=Math.hypot(vx,vz);
  if(speed<=1e-8||speed>=6||dt<=0) return {vx,vz};
  const activation=clamp((6-speed)/2,0,1);
  const normal=9.81/Math.sqrt(1+gx*gx+gz*gz);
  const friction=.32*clamp(grip,.55,1.15)*(1-.35*clamp(ice,0,1));
  const reduction=Math.min(speed,normal*friction*activation*dt);
  const scale=1-reduction/speed;
  return {vx:vx*scale,vz:vz*scale};
}
/** Behind the line the racer stands up with his arms apart and lets the air
 * brake him: his front area is then .75 m², measured on the 3D racer standing,
 * against .34 to .45 in his racing stance. Time (s) he takes to rise. */
const STANDING_M2=.75, RISE_S=.5;
/** Speed kept over one tick against the air he now also holds back. */
function standingDrag(speed:number,c:Course,dt:number,elapsed:number){
  const more=(STANDING_M2-DISCIPLINE_PHYSICS[c.id].dragUprightM2)*clamp(elapsed/RISE_S,0,1);
  return 1/(1+.5*AIR_DENSITY*more*speed*dt/TOTAL_MASS);
}
export function stepFinishRunout(s:SkierState,c:Course,e:Equipment,dt:number,elapsed:number,grip=1,ice=0,depth=0){
  if(elapsed>=.18 && s.height<=.005 && Math.hypot(s.vx,s.vz)<1.15 && s.fallen<=0){
    const [gx,gz]=gradient(s.x,s.z,c);
    if(canHoldFinishSlope(gx,gz,grip,ice,s.heading)){
      s.vx=0;s.vz=0;s.slip=0;s.skid=0;s.chatter=0;s.yawRate=0;s.lateralAcceleration=0;
      return true;
    }
  }
  stepPhysics(s,finishRunoutControls(s,c,elapsed),e,c,dt,grip,ice,depth);
  const kept=s.fallen>0 ? 1 : standingDrag(Math.hypot(s.vx,s.vz),c,dt,elapsed);
  s.vx*=kept;s.vz*=kept;
  if(elapsed>=.18 && s.height<=.005 && s.fallen<=0){
    const [gx,gz]=gradient(s.x,s.z,c);
    const v=finishLowSpeedBrake(s.vx,s.vz,gx,gz,dt,grip,ice);
    // Keep the existing stepPhysics position/collision result authoritative.
    // The snowplough impulse only removes momentum for the next fixed tick.
    s.vx=v.vx;s.vz=v.vz;
  }
  return false;
}
export function finishReactionAmount(stoppedFor:number){
  const u=clamp(stoppedFor/.65,0,1);
  return u*u*(3-2*u);
}
/** Aim toward the giant screen of the finish area, in the athlete's heading frame. */
export function finishBoardLook(s:Pick<SkierState,"x"|"z"|"heading">,c:Course){
  const {line,screen}=finishCompound(c);
  return clamp(angleDiff(Math.atan2(line.x+screen.u-s.x,line.z+screen.v-s.z),s.heading)*180/Math.PI,-55,55);
}
