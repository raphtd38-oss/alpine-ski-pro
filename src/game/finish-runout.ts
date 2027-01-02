import { gradient } from "./course";
import { PODIUM, type Field } from "./rivals";
import { stepPhysics } from "./physics";
import { finishRunoutControls } from "./finish-timing";
import { finishCompound } from "./finish-compound";
import { AIR_DENSITY, TOTAL_MASS } from "./athlete/dynamics";
import { DISCIPLINE_PHYSICS } from "./discipline-physics";
import { steerForAcceleration } from "./steer-response";
import { activeVenetoTerrain } from "./veneto-terrain";
import { angleDiff, clamp, type Controls, type Course, type Equipment, type Result, type SkierState } from "./types";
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
/** How steeply the snow rises in the way a ski points (m per m). */
const gradeAlong=(gx:number,gz:number,heading:number)=>Math.sin(heading)*gx+Math.cos(heading)*gz;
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
  const along=Math.abs(gradeAlong(gx,gz,heading));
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
/** How far he stands up while his skis brake him: his legs still give. */
const BRAKING_UPRIGHT=.45;
/** Time (s) his body takes to come round to his skis once he has stopped. */
const COMES_ROUND_S=.45;
/** Speed kept over one tick against the air he now also holds back. */
function standingDrag(speed:number,c:Course,dt:number,elapsed:number){
  const more=(STANDING_M2-DISCIPLINE_PHYSICS[c.id].dragUprightM2)*clamp(elapsed/RISE_S,0,1);
  return 1/(1+.5*AIR_DENSITY*more*speed*dt/TOTAL_MASS);
}
/** Behind the line the racer brakes in long skidded turns from one side of the
 * arena to the other, and ends the last one with his skis across the piste, as
 * racers do. He turns on as long as he can still come back before the fence:
 * what he asks of his edges (m/s²), the share of it he counts on, the time his
 * change of edge takes (s), the room he keeps from the fence (m), the way he
 * aims at most (rad from the axis), the speed under which he lets the turn end
 * his run (m/s), and how far across his way he sets his skis (rad). */
const STOP_TURN=10, COUNTED=.75, CHANGE_S=.45, FENCE_ROOM_M=9, MOST_ACROSS=1, LAST_TURN_MS=8, SKIS_ACROSS=1;
export function arenaStopControls(s:SkierState,c:Course,elapsed:number):Controls {
  const {line,lane}=finishCompound(c), u=s.x-line.x, v=s.z-line.z, speed=Math.hypot(s.vx,s.vz), way=speed>.5 ? Math.atan2(s.vx,s.vz) : s.heading, rate=Math.min(.6,COUNTED*STOP_TURN/Math.max(5,speed));
  // Where a turn to this side would still take him before he has come back.
  const reach=(side:number)=>{ const out=Math.max(0,side*way); return side*u+speed*(Math.sin(side*way)*CHANGE_S+out*out/(2*rate)); };
  const room=(side:number)=>lane(v,side)-FENCE_ROOM_M-reach(side);
  const turning=Math.abs(s.edge)>.08 ? Math.sign(s.edge) : 0;
  let side=turning||(room(1)>=room(-1) ? 1 : -1);
  if(speed>LAST_TURN_MS && (room(side)<0 || side*way>MOST_ACROSS)) side=-side;
  const most=steerForAcceleration(c.id,Math.max(5,speed),STOP_TURN), steer=speed>LAST_TURN_MS ? side*most : side*clamp((MOST_ACROSS-side*way)*2,0,1);
  return {steer,tuck:false,brake:elapsed>=.18,jump:false,across:SKIS_ACROSS,
    stand:clamp(elapsed/RISE_S,0,1)*(BRAKING_UPRIGHT+(1-BRAKING_UPRIGHT)*clamp((6-speed)/4,0,1))};
}
/** Once he has stopped he stands up where he is, and his body comes round to
 * where his skis point: they stay as he set them to brake. */
function standUp(s:SkierState,c:Course,e:Equipment,dt:number,grip:number,ice:number,depth:number,gx:number,gz:number) {
  const m=s.mechanics!;
  if(Math.abs(gradeAlong(gx,gz,s.heading+(m.attack??0)))>UPRIGHT_GRADE) stepAcross(s,gx,gz,dt);
  const {x,z,distance}=s, across=m.attack??0, turn=across*(1-Math.exp(-dt/COMES_ROUND_S)), heading=s.heading+turn, yaws=m.skis.map(k=>k.yaw+turn);
  stepPhysics(s,{steer:0,tuck:false,brake:true,jump:false,stand:1},e,c,dt,grip,ice,depth);
  Object.assign(s,{x,z,distance,heading,skiYawLeft:yaws[0]+across-turn,skiYawRight:yaws[1]+across-turn});
  m.attack=across-turn; m.skis.forEach((k,i)=>{ k.yaw=yaws[i]; k.yawRate=0; });
}
/** On a bank too steep to stand on with his skis down it, he steps them round
 * across the slope, the short way (rad/s). He does so too where his edges would
 * hold him but only bent double: his boots keep his shins square to his skis, so
 * that on skis that point up or down more than this he cannot stand upright. */
const STEPS_ROUND=1.5, UPRIGHT_GRADE=.1;
function stepAcross(s:SkierState,gx:number,gz:number,dt:number) {
  const m=s.mechanics!, skis=s.heading+(m.attack??0), level=Math.atan2(-gz,gx), off=angleDiff(level,skis);
  const turn=clamp(Math.abs(off)>Math.PI/2 ? off-Math.sign(off)*Math.PI : off,-STEPS_ROUND*dt,STEPS_ROUND*dt);
  s.heading+=turn; m.skis.forEach(k=>{ k.yaw+=turn; });
}
export function stepFinishRunout(s:SkierState,c:Course,e:Equipment,dt:number,elapsed:number,grip=1,ice=0,depth=0){
  if(elapsed>=.18 && s.height<=.005 && Math.hypot(s.vx,s.vz)<1.15 && s.fallen<=0){
    const [gx,gz]=gradient(s.x,s.z,c);
    if(canHoldFinishSlope(gx,gz,grip,ice,s.heading+(s.mechanics?.attack??0))){
      s.vx=0;s.vz=0;
      if(activeVenetoTerrain()&&s.mechanics) standUp(s,c,e,dt,grip,ice,depth,gx,gz);
      s.vx=0;s.vz=0;s.slip=0;s.skid=0;s.chatter=0;s.yawRate=0;s.lateralAcceleration=0;
      return true;
    }
    if(s.mechanics) stepAcross(s,gx,gz,dt);
  }
  stepPhysics(s,activeVenetoTerrain() ? arenaStopControls(s,c,elapsed) : finishRunoutControls(s,c,elapsed),e,c,dt,grip,ice,depth);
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
