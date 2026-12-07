import type {SGPose,SGSourceFrame} from "../superg-carve-kinematics";

const clamp=(v:number,a:number,b:number)=>Math.min(b,Math.max(a,Number.isFinite(v)?v:a));
const sat=(v:number)=>clamp(v,0,1);
type Body={bank:number;hip:number;inside:number;fore:number;hipRoll:number;pitch:number;rib:number;chest:number;head:number;gaze:number};
type Axis={value:number;velocity:number};
const spring=(s:Axis,target:number,dt:number,hz:number,maxSpeed:number)=>{
  // Exact critically damped spring, bounded velocity. No frame-dependent Euler drift.
  const omega=2*Math.PI*hz, e=Math.exp(-omega*dt), delta=s.value-target;
  const j=s.velocity+omega*delta;
  const ideal=target+(delta+j*dt)*e;
  const value=s.value+clamp(ideal-s.value,-maxSpeed*dt,maxSpeed*dt);
  const velocity=clamp((s.velocity-omega*j*dt)*e,-maxSpeed,maxSpeed);
  return {value,velocity};
};
/** New body controller. Only the two ski contact targets and race phase are
 * inherited from the proven contact solver. No old upper-body pose is blended in.
 * Distances are metres, angles degrees; design values, not measured FIS data. */
export class AthleteV2Motion {
  private state:Record<keyof Body,Axis>|null=null;
  private time=NaN; private z=NaN;
  reset(){this.state=null;this.time=NaN;this.z=NaN;}
  sample(raw:SGPose,frame:SGSourceFrame,dt:number):SGPose{
    const airborne=raw.airborne>.05 || frame.height>.005;
    const starting=raw.startPhase<2.1;
    const pressure=clamp(frame.pressure??1,0,2.8);
    const measured=frame.lateralAcceleration;
    const force=Number.isFinite(measured)?Math.abs(measured!)/9.81:raw.lateralG;
    const side=Math.sign(raw.edge);
    const grip=starting||airborne?0:sat(raw.engagement)*(1-.55*sat(raw.skid));
    const cross=raw.phase==="release"||raw.phase==="transition"?
      sat(Math.abs(raw.edgeRate)/1.4):0;
    const support=grip*(1-.65*cross);
    const lean=Math.atan2(force,Math.max(.4,pressure))*180/Math.PI;
    const tuck=starting?0:sat(raw.tuck)*(1-.30*support);
    const landing=sat(raw.landing);
    const suspension=clamp(frame.suspension??0,-.04,.2);
    const brace=sat(raw.startBrace),push=sat(raw.startPoleImpulse),extend=sat(raw.startExtension);
    const finish=sat(raw.finishReach);
    const target:Body={
      bank:clamp(-side*lean*support*.98,-42,42),
      hip:clamp(.992-.092*tuck-.105*support-.065*landing-.42*suspension
        +.055*cross+.05*extend-.05*brace-.04*push-.035*(airborne?1:0),.805,1.045),
      inside:clamp(-side*support*(.22+.12*sat(force/1.7)),-.34,.34),
      fore:clamp(-.025-.052*tuck-.030*support-.018*finish,-.115,.02),
      hipRoll:-side*support*9,
      pitch:clamp(15+19*tuck+6*support+5*brace+4*push+5*finish,10,35),
      rib:-side*support*15,
      chest:3+5*tuck+2*support,
      head:-6-9*tuck,
      gaze:side*support*4,
    };
    const seek=dt<0||dt>.25||frame.t<this.time-.1||Math.abs(frame.z-this.z)>42;
    this.time=frame.t;this.z=frame.z;
    if(!this.state||seek){
      this.state=Object.fromEntries(Object.entries(target).map(([k,value])=>[k,{value,velocity:0}])) as Record<keyof Body,Axis>;
    }else{
      const seconds=clamp(dt,0,.1);
      for(const key of Object.keys(target) as (keyof Body)[]){
        const hz=key==="hip"&&landing>.1?4: key==="bank"?2.7:3;
        const max=key==="bank"?220:key==="hip"||key==="inside"||key==="fore"?2.2:180;
        this.state[key]=spring(this.state[key],target[key],seconds,hz,max);
      }
    }
    const s=this.state;
    return {...raw,bankDeg:clamp(s.bank.value,-42,42),pelvisHeightM:clamp(s.hip.value,.805,1.045),
      pelvisShiftM:s.inside.value,pelvisForeAftM:s.fore.value,pelvisRollDeg:s.hipRoll.value,
      pelvisYawDeg:0,spinePitchDeg:s.pitch.value,spineRollDeg:s.rib.value,
      chestPitchDeg:s.chest.value,chestRollDeg:s.rib.value*.42,chestYawDeg:-s.gaze.value,
      headPitchDeg:s.head.value,headRollDeg:s.rib.value*.22,headYawDeg:s.gaze.value,tuck};
  }
}
