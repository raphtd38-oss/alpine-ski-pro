import { initialState,FIXED_DT,stepPhysics } from "../physics";
import { clamp,type Controls,type SkierState } from "../types";
import { gateWorld } from "../gate-frame";
import { detectBannerContact } from "../banner-contact";
import { beginMajorCrash,crashSettled,CRASH_MAX_SECONDS } from "../crash";
import { SlalomGateJudge,newSlalomPole,poleImpulse,stepSlalomPole,crossing,type GateVerdict } from "../slalom/gates";
import { makeSpeedCourse,SPEED_PROFILES,SPEED_EQUIPMENT,type SpeedMode,type Heat } from "./courses";
import type { SlGate } from "../slalom/planai";
export type SpeedResult={time:number;passed:number;status:"OK"|"DNF"|"DSQ"};
function contacts(s:SkierState,length:number){
 const offset=(side:number,forward:number,yaw:number)=>({x:s.x+side*Math.cos(s.heading)+forward*Math.sin(yaw),z:s.z-side*Math.sin(s.heading)+forward*Math.cos(yaw)});
 return {feet:offset(0,0,s.heading),left:offset(-.16,length*.46,s.skiYawLeft),right:offset(.16,length*.46,s.skiYawRight)};
}
export class SpeedRun {
 readonly course;
 readonly gates:SlGate[];
 readonly judges;
 readonly poles;
 readonly states:GateVerdict[];
 readonly splits:number[]=[];
 private stamps:(number|null)[];
 private sealed:boolean[];
 state=initialState();
 time=0;elapsed=0;countdown=3;
 startTime:number|null=null;
 phase:"ready"|"countdown"|"racing"|"finished"="ready";
 result:SpeedResult|null=null;
 constructor(readonly mode:SpeedMode,readonly run:Heat=1){
  if(mode==="DH"&&run===2)throw Error("Downhill has one heat");
  this.course=makeSpeedCourse(mode,run);
  this.gates=this.course.gates.map<SlGate>(g=>({id:g.id,color:mode==="DH"||g.id%2===0?"red":"blue",
    figure:"open",group:g.id,turning:gateWorld(g,-g.width/2,0),outside:gateWorld(g,g.width/2,0),width:g.width,changesDirection:true}));
  this.judges=this.gates.map(g=>new SlalomGateJudge(g,{x:0,z:1}));
  this.states=this.gates.map(()=>"pending");this.stamps=this.gates.map(()=>null);this.sealed=this.gates.map(()=>false);
  this.poles=this.course.gates.flatMap(g=>[-1,1].map(side=>({point:gateWorld(g,side*g.width/2,0),partner:gateWorld(g,side*(g.width/2+1.03),0),hinge:newSlalomPole(),contact:false})));
 }
 start(){if(this.phase==="ready")this.phase="countdown";}
 get passed(){return this.states.filter(x=>x==="passed").length;}
 get missed(){return this.states.filter(x=>x==="straddle"||x==="missed").length;}
 tick(input:Controls){
  if(this.phase==="countdown"){this.countdown=Math.max(0,this.countdown-FIXED_DT);if(this.countdown<=1e-9)this.phase="racing";return;}
  if(this.phase==="finished"){
   if(this.state.crashCause&&!crashSettled(this.state)&&this.state.gateCrashElapsed<CRASH_MAX_SECONDS)
    stepPhysics(this.state,{steer:0,brake:false,tuck:false,jump:false},SPEED_EQUIPMENT[this.mode],this.course,FIXED_DT,.98,.65,0,this.mode);
   for(const p of this.poles)stepSlalomPole(p.hinge);
   return;
  }
  if(this.phase!=="racing")return;
  const before={...this.state},stepStart=this.elapsed,s=this.state,p=SPEED_PROFILES[this.mode];
  stepPhysics(s,{...input,jump:false},SPEED_EQUIPMENT[this.mode],this.course,FIXED_DT,this.mode==="GS"?.95:.98,this.mode==="GS"?.75:.55,0,this.mode);
  this.elapsed+=FIXED_DT;
  if(this.startTime===null&&before.z<4&&s.z>=4)this.startTime=stepStart+FIXED_DT*clamp((4-before.z)/(s.z-before.z),0,1);
  this.time=this.startTime===null?0:this.elapsed-this.startTime;
  const a=contacts(before,SPEED_EQUIPMENT[this.mode].length),b=contacts(s,SPEED_EQUIPMENT[this.mode].length);
  for(let i=0;i<this.gates.length;i++){
   const g=this.gates[i],source=this.course.gates[i];
   const nearby=Math.abs(s.z-source.z)<18||Math.abs(before.z-source.z)<18;
   if(nearby&&!this.sealed[i]){
    this.states[i]=this.judges[i].update(a,b);
    const hit=crossing(g,a.feet,b.feet,{x:0,z:1});
    if(hit)this.stamps[i]=hit.forward&&hit.inside?stepStart+hit.fraction*FIXED_DT:null;
   }
   if(s.z>Math.max(g.turning.z,g.outside.z)+3&&!this.sealed[i]){
    this.sealed[i]=true;if(this.states[i]==="pending")this.states[i]="missed";
   }
   const collision=nearby?detectBannerContact(before,s,source):null;
   for(const side of [-1,1]){
    const pole=this.poles[i*2+(side===1?1:0)];
    const contact=collision?.side===side;
    if(contact&&collision&&!pole.contact){
     poleImpulse(pole.hinge,{x:s.vx*.12,z:s.vz*.12},.85);
     const strength=clamp(.15+collision.penetration+collision.normalSpeed/60,0,1);
     s.poleImpact=Math.max(s.poleImpact,strength);s.poleImpactSide=side;
     if(collision.crash)beginMajorCrash(s,"banner",side,strength);
     else{const loss=1-.045*strength;s.vx*=loss;s.vz*=loss;}
    }
    pole.contact=contact;stepSlalomPole(pole.hinge);
   }
  }
  if(s.crashCause||this.elapsed>300){this.result={time:this.time,passed:this.passed,status:"DNF"};this.phase="finished";return;}
  if(s.z>=p.length){
   const f=clamp((p.length-before.z)/Math.max(1e-9,s.z-before.z),0,1);
   let last=-Infinity;const marks=[.25,.5,.75,1].map(q=>Math.ceil(this.gates.length*q)-1);
   for(let i=0;i<this.states.length;i++){
    const stamp=this.stamps[i];
    if(this.states[i]==="pending"||this.states[i]==="passed"&&(stamp===null||stamp<=last))this.states[i]="missed";
    if(this.states[i]==="passed"&&stamp!==null){last=stamp;if(marks.includes(i)&&this.startTime!==null)this.splits.push(stamp-this.startTime);}
   }
   const x=before.x+(s.x-before.x)*f,time=Math.max(0,this.time-FIXED_DT*(1-f));
   this.result={time,passed:this.passed,status:this.passed===this.gates.length&&Math.abs(x)<=p.finishHalf&&this.startTime!==null?"OK":"DSQ"};
   this.phase="finished";
  }
 }
}
/** Independent local timing archives; no existing SG or SL key is touched. */
export function saveSpeedRecord(mode:SpeedMode,time:number,storage:Pick<Storage,"getItem"|"setItem">=localStorage){
 if(!Number.isFinite(time)||time<=0)return false;
 try{
  const key="alpine-ski-pro:v6:"+mode+":best";
  const old=Number(storage.getItem(key));
  if(old>0&&old<=time)return false;
  storage.setItem(key,time.toFixed(2));return true;
 }catch{return false;}
}
