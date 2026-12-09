import { initialState, FIXED_DT, stepPhysics } from "../physics";
import type { Controls, SkierState } from "../types";
import { buildPlanai, makeSlalomCourse, SL_EQUIPMENT, PLANAI_LENGTH, type Run, type Point } from "./planai";
import { SlalomGateJudge, newSlalomPole, poleImpulse, stepSlalomPole, crossing, type SkiTips, type GateVerdict } from "./gates";
const clamp = (n:number,a:number,b:number)=>Math.max(a,Math.min(b,n));
/** Kinematic contact proxies: not yet sampled from the animated rig.
 * Feet and both leading ski tips are swept through each gate line. */
export function skiTips(s:SkierState): SkiTips {
  const offset=(side:number,forward:number,yaw:number)=>({
    x:s.x+side*Math.cos(s.heading)+forward*Math.sin(yaw),
    z:s.z-side*Math.sin(s.heading)+forward*Math.cos(yaw),
  });
  return {feet:offset(0,0,s.heading),left:offset(-.15,.78,s.skiYawLeft),
    right:offset(.15,.78,s.skiYawRight)};
}
function distanceToSegment(p:Point,a:Point,b:Point) {
  const dx=b.x-a.x,dz=b.z-a.z;
  const f=clamp(((p.x-a.x)*dx+(p.z-a.z)*dz)/Math.max(1e-9,dx*dx+dz*dz),0,1);
  return Math.hypot(p.x-a.x-f*dx,p.z-a.z-f*dz);
}
export class SlalomRun {
  readonly course;
  readonly gates;
  readonly judges;
  readonly poles;
  readonly states: GateVerdict[];
  state = initialState();
  time=0;
  elapsed=0;
  startTime:number|null=null;
  readonly splits:number[]=[];
  private feetTimes:(number|null)[];
  private sealed:boolean[];
  countdown=3;
  phase:"ready"|"countdown"|"racing"|"finished"="ready";
  result: {time:number;passed:number;status:"OK"|"DNF"|"DSQ"}|null=null;
  constructor(readonly run:Run) {
    this.course=makeSlalomCourse(run);this.gates=buildPlanai(run);
    this.judges=this.gates.map(g=>new SlalomGateJudge(g,{x:0,z:1}));
    this.states=this.gates.map(()=>"pending");
    this.feetTimes=this.gates.map(()=>null);
    this.sealed=this.gates.map(()=>false);
    this.poles=this.gates.flatMap(g=>[g.turning,g.outside].map(point=>({point,hinge:newSlalomPole(),contact:false})));
  }
  start(){if(this.phase==="ready")this.phase="countdown";}
  get passed(){return this.states.filter(x=>x==="passed").length;}
  get missed(){return this.states.filter(x=>x==="missed"||x==="straddle").length;}
  tick(input:Controls) {
    if(this.phase==="countdown"){
      this.countdown=Math.max(0,this.countdown-FIXED_DT);
      if(this.countdown<=1e-9)this.phase="racing";
      return;
    }
    if(this.phase!=="racing")return;
    const before={...this.state};
    // Ice is a separate surface from SG. Inputs never move the skier directly.
    stepPhysics(this.state,{...input,jump:false},SL_EQUIPMENT,this.course,FIXED_DT,.92,.72,0,"SL");
    const s=this.state;
    const stepStart=this.elapsed;this.elapsed+=FIXED_DT;
    if(this.startTime===null&&before.z<4&&s.z>=4){
      const f=clamp((4-before.z)/Math.max(1e-9,s.z-before.z),0,1);
      this.startTime=stepStart+f*FIXED_DT;
    }
    this.time=this.startTime===null?0:this.elapsed-this.startTime;
    const a=skiTips(before),b=skiTips(s);
    for(let i=0;i<this.gates.length;i++){
      const g=this.gates[i];
      if(this.sealed[i])continue;
      if(Math.abs(s.z-g.turning.z)<12 || Math.abs(before.z-g.turning.z)<12){
        this.states[i]=this.judges[i].update(a,b);
        const hit=crossing(g,a.feet,b.feet,{x:0,z:1});
        if(hit)this.feetTimes[i]=hit.forward&&hit.inside?stepStart+hit.fraction*FIXED_DT:null;
      }
      if(s.z>Math.max(g.turning.z,g.outside.z)+2){
        this.sealed[i]=true;
        if(this.states[i]==="pending")this.states[i]="missed";
      }
    }
    for(const pole of this.poles){
      if(Math.abs(pole.point.z-s.z)<4){
        const d=distanceToSegment(pole.point,before,s);
        const hit=d<.48&&s.height<.8;
        if(hit&&!pole.contact){
          const speed=Math.hypot(s.vx,s.vz);
          poleImpulse(pole.hinge,{x:s.vx*.12,z:s.vz*.12},.85);
          s.poleImpact=Math.min(1,speed/20);s.poleImpactSide=Math.sign(pole.point.x-s.x);
        }
        pole.contact=hit;
      }else pole.contact=false;
      stepSlalomPole(pole.hinge);
    }
    if(s.crashCause||this.elapsed>180){
      this.result={time:this.time,passed:this.passed,status:"DNF"};this.phase="finished";
    }else if(s.z>=PLANAI_LENGTH){
      const f=clamp((PLANAI_LENGTH-before.z)/Math.max(1e-9,s.z-before.z),0,1);
      const time=Math.max(0,this.time-FIXED_DT*(1-f));
      let last=-Infinity;
      for(let i=0;i<this.states.length;i++){
        const stamp=this.feetTimes[i];
        if(this.states[i]==="pending"||this.states[i]==="passed"&&(stamp===null||stamp<=last))this.states[i]="missed";
        if(this.states[i]==="passed"&&stamp!==null){
          last=stamp;
          if((i+1)%16===0&&this.startTime!==null)this.splits.push(stamp-this.startTime);
        }
      }
      const finishX=before.x+(s.x-before.x)*f;
      this.result={time,passed:this.passed,status:this.passed===this.gates.length&&Math.abs(finishX)<=7&&this.startTime!==null?"OK":"DSQ"};
      this.phase="finished";
    }
  }
}
