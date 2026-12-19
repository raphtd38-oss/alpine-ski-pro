import * as pc from "playcanvas";
import { gradient, terrainHeight } from "../game/course";
import { angleDiff, clamp, type Frame, type Course } from "../game/types";
import type { PhysicsDiscipline } from "../game/discipline-physics";
import { RAD, STANCE_HALF, type AthleteSample, type LimbSample } from "../game/athlete/anatomy";
import { ANKLE_ABOVE_BASE, type RaceEquipment } from "../game/athlete/ski";
import { pelvisSwing, type Boot } from "../game/athlete/posture";
import { CORTINA_READY } from "../game/start-gate";
import { RaceSki } from "./race-ski";
import { ANATOMICAL_RANGES, SEGMENT_RADIUS, hipAngles, segmentDistance, type AthleteAudit } from "./athlete-audit";
/** Wrist to the middle of the grip (m). */
const HAND_LENGTH=.09;
/** Centre of the cuff mouth in the cuff frame: top of the shell above its
 * pivot, and ahead of it (scripts/athlete/race_hardware.py). */
const CUFF_MOUTH=new pc.Vec3(0,.15,.025);

const V=pc.Vec3,Q=pc.Quat;
type Track = Course<PhysicsDiscipline>;
const radians = (x:number,y:number,z:number) => new Q().setFromEulerAngles(x/RAD,y/RAD,z/RAD);
const diff=(a:pc.Vec3,b:pc.Vec3)=>new V().sub2(a,b);
function align(joint:pc.GraphNode,end:pc.GraphNode,wanted:pc.Vec3) {
  const pos=joint.getPosition();
  const rotate=new Q().setFromDirections(diff(end.getPosition(),pos).normalize(),diff(wanted,pos).normalize());
  joint.setRotation(rotate.mul(joint.getRotation()));
}
/** Deepest knee flexion drawn: within the 135° of the audit (AAOS). */
const KNEE_MAX=134.5*RAD;
function solveLeg(hip:pc.GraphNode,knee:pc.GraphNode,ankle:pc.GraphNode,target:pc.Vec3,
  forward:pc.Vec3,a:number,b:number,plane?:pc.Vec3,share=1) {
  const origin=hip.getPosition().clone();
  const line=diff(target,origin);
  const folded=Math.sqrt(a*a+b*b+2*a*b*Math.cos(KNEE_MAX));
  const distance=clamp(line.length(),Math.max(Math.abs(a-b)+.0001,folded),a+b-.0001);
  line.normalize();
  let pole=forward.clone().sub(line.clone().mulScalar(line.dot(forward))).normalize();
  const along=(a*a-b*b+distance*distance)/(2*distance);
  const reach=origin.clone().add(line.clone().mulScalar(distance));
  const h=Math.sqrt(Math.max(0,a*a-along*along));
  if(plane&&share>0) {
    // The shin stays in the sagittal plane of its boot (normal `plane`
    // through the ankle), as the cuff holds it and as posture.ts assumes:
    // the knee swivels about the hip–ankle line into that plane, on its
    // anterior side, or as close to it as the leg reaches; `share` of that.
    const across=new V().cross(line,pole);
    const u=pole.dot(plane)*h,v=across.dot(plane)*h,r=Math.hypot(u,v);
    if(r>1e-9) {
      const centre=diff(origin.clone().add(line.clone().mulScalar(along)),reach).dot(plane);
      const psi=Math.atan2(v,u),open=Math.acos(clamp(-centre/r,-1,1));
      const bendOf=(phi:number)=>pole.clone().mulScalar(Math.cos(phi)).add(across.clone().mulScalar(Math.sin(phi)));
      const front=Math.sign(new V().cross(diff(origin,reach),forward).dot(plane));
      const ahead=(phi:number)=>front*new V().cross(diff(origin,reach),bendOf(phi)).dot(plane);
      const [p1,p2]=[psi+open,psi-open].map(x=>Math.atan2(Math.sin(x),Math.cos(x)));
      pole=bendOf(share*(ahead(p1)>=ahead(p2)?p1:p2));
    }
  }
  const k=origin.clone().add(line.mulScalar(along)).add(pole.mulScalar(h));
  align(hip,knee,k);align(knee,ankle,reach);
  return Math.acos(clamp((distance*distance-a*a-b*b)/(2*a*b),-1,1));
}
/** Turn a limb segment about its proximal joint, keeping its length and its
 * heading on the slope, until its far end lies on the snow (radius r). */
function onSnow(base:pc.Vec3,dir:pc.Vec3,length:number,r:number,c:Track):pc.Vec3 {
  let d=dir.clone();
  for(let k=0;k<3;k++) {
    const end=base.clone().add(d.clone().mulScalar(length));
    const floor=terrainHeight(end.x,end.z,c)+r+.002;
    if(end.y>=floor-1e-4)break;
    const rise=clamp((floor-base.y)/length,-1,1),flat=Math.hypot(d.x,d.z);
    if(rise>=1||flat<1e-6){d=new V(0,1,0);break;}
    const k2=Math.sqrt(1-rise*rise)/flat;d=new V(d.x*k2,rise,d.z*k2);
  }
  return d;
}
/** Closest point of segment ab to point p. */
function nearest(p:pc.Vec3,a:pc.Vec3,b:pc.Vec3):pc.Vec3 {
  const ab=diff(b,a),t=clamp(diff(p,a).dot(ab)/Math.max(ab.lengthSq(),1e-9),0,1);
  return a.clone().add(ab.mulScalar(t));
}
/** Missing biomechanical samples are possible at the start and in old replays.
 * Reconstruct a static constrained stance for those frames only. */
export function archivedStance(f:Frame,c:Track):AthleteSample {
  const [gx,gz]=gradient(f.x,f.z,c);
  const pitch=Math.atan(gx*Math.sin(f.heading)+gz*Math.cos(f.heading));
  const cross=gx*Math.cos(f.heading)-gz*Math.sin(f.heading);
  const limb=(side:number):LimbSample=>({heave:f.height+side*STANCE_HALF*cross,pitch,roll:Math.atan(-cross*Math.cos(pitch))+(side<0?f.edgeLeft??f.edge:f.edgeRight??f.edge),bend:.005,twist:0,
    cuff:.04,shoulder:.57,elbow:1.05,pronation:.40,pole:1.0});
  if (c.site==="cortina" && f.startPhase!==undefined && f.startPhase<=0 && f.height===0) {
    // Load both shins in the last second. The actor settles into the same
    // joint configuration used to initialise the ski solver at release.
    const t=f.startPhase, raw=clamp((t+1.25)/1.16,0,1);
    const load=raw*raw*(3-2*raw);
    const breath=.012*Math.sin(3*t)*(1-load);
    const hip=CORTINA_READY.hip+.08*(1-load)+breath;
    const prepared=(side:number):LimbSample=>({...limb(side),
      shoulder:CORTINA_READY.shoulder-.32*(1-load)+breath,
      elbow:CORTINA_READY.elbow+.34*(1-load),pole:CORTINA_READY.pole+.18*(1-load),planted:1});
    return {hip,bank:0,trunk:CORTINA_READY.trunk-.27*(1-load),counter:0,
      pose:{hip,shift:0,roll:0,bend:0,incline:0,swing:-.12-.13*load,
        flex:.66+.67*load+breath,compact:.44*load},
      legs:[prepared(-1),prepared(1)]};
  }
  return {hip:.83+f.height-.10*f.tuck,bank:clamp(f.edge,-.65,.65),trunk:.44+.62*f.tuck,
    counter:-f.edge*.18,legs:[limb(-1),limb(1)]};
}

export const RACER_URL="assets/racer/competitor.glb";
/** Slalom hand guard, added to the mechanical arm angles: further shoulder
 * flexion (rad), lateral spread of the upper arm and outward lean of the
 * forearm (direction components in the trunk frame). */
const GUARD={flexion:22*RAD,width:.07,forearm:.06};
export class Athlete {
  readonly root=new pc.Entity("Skier");
  readonly rig:pc.Entity;
  readonly joints:Record<string,pc.GraphNode>={};
  readonly bones:Record<string,pc.GraphNode>={};
  private mounts:pc.Entity[]=[];
  readonly poles:pc.Entity[]=[];
  private blades:RaceSki[]=[];
  private handAxes:pc.Vec3[]=[];
  private palmAxes:pc.Vec3[]=[];
  private armLengths:number[][]=[];
  private gripCenters:pc.Vec3[]=[];
  private poleGripError=[0,0];
  private visualTuck=0;
  private suit:pc.StandardMaterial;
  private skiMaterial:pc.StandardMaterial;
  private numberedFabric?:pc.Texture;
  private ghostMaterials:pc.Material[]=[];
  private kneeAngles=[0,0];
  private cuffAngles=[0,0];
  private ankleErrors=[0,0];
  private shinInCuff=[[0,0,0],[0,0,0]];
  private lengths:number[][]=[];
  private lengthError=0;
  constructor(public app:pc.Application,asset:pc.Asset,public equipment:RaceEquipment,ghost=false,bib=27) {
    this.rig=(asset.resource as pc.ContainerResource).instantiateRenderEntity();
    this.root.addChild(this.rig);app.root.addChild(this.root);
    const bone=(name:string) => {
      const n=this.rig.findByName(name);
      if(!n)throw new Error("Missing competitor joint "+name);
      return this.bones[name]=n;
    };
    for(const n of ["root","spine01","spine02","spine03","spine04","spine05","neck01","neck02","neck03","head","jaw"]) bone(n);
    Object.assign(this.joints,{Pelvis:this.bones.root,Chest:this.bones.spine01,Spine:this.bones.spine04,Neck:this.bones.neck01,Head:this.bones.head});
    this.skiMaterial=new pc.StandardMaterial();
    this.skiMaterial.name="Laminated ski sections";this.skiMaterial.diffuseVertexColor=true;
    this.skiMaterial.useMetalness=true;this.skiMaterial.metalness=.26;this.skiMaterial.gloss=.64;
    this.skiMaterial.cull=pc.CULLFACE_NONE;this.skiMaterial.update();
    for(const [i,suffix] of ["R","L"].entries()) {
      const label=suffix, gear=i===0?"minus":"plus";
      const names=["pelvis","clavicle","shoulder01","upperarm01","upperarm02","lowerarm01","lowerarm02","wrist",
        "upperleg01","upperleg02","lowerleg01","lowerleg02","foot","patella","eye","oculi01","oculi02"];
      for(const name of names)bone(name+"."+suffix);
      for(let d=1;d<=5;d++) {
        if(d<=4)bone("metacarpal"+d+"."+suffix);
        for(let p=1;p<=3;p++)bone("finger"+d+"-"+p+"."+suffix);
      }
      const n=(name:string)=>this.bones[name+"."+suffix];
      for(const [alias,name] of Object.entries({Hip:"upperleg01",Knee:"lowerleg01",Ankle:"foot",Foot:"foot",
        Shoulder:"clavicle",UpperArm:"upperarm01",Elbow:"lowerarm01",Wrist:"wrist"}))this.joints[label+alias]=n(name);
      const distance=(a:string,b:string)=>n(a).getPosition().distance(n(b).getPosition());
      this.lengths.push([distance("upperleg01","lowerleg01"),distance("lowerleg01","foot")]);
      this.armLengths.push([distance("upperarm01","lowerarm01"),distance("lowerarm01","wrist")]);
      this.handAxes.push(diff(n("finger2-1").getPosition(),n("finger5-1").getPosition()).normalize());
      this.palmAxes.push(diff(n("finger3-1").getPosition(),n("wrist").getPosition()).normalize());
      // Set a cylindrical grasp in the bind frame once. The pole lies along the
      // index-to-little-finger row. The thumb opposes the other four fingers.
      const palm=this.palmAxes[i],axis=this.handAxes[i],side=i===0?-1:1;
      const normal=new V().cross(axis,palm).normalize().mulScalar(-side);
      const middle=n("finger3-1").getPosition().clone().lerp(n("finger3-1").getPosition(),n("finger4-1").getPosition(),.45);
      const centre=middle.add(palm.clone().mulScalar(.007)).add(normal.clone().mulScalar(.020));
      this.gripCenters.push(diff(centre,n("wrist").getPosition()));
      for(let d=1;d<=5;d++) {
        const a=n("finger"+d+"-1"),b=n("finger"+d+"-2"),c=n("finger"+d+"-3");
        const tip=d===1 ? centre.clone().add(axis.clone().mulScalar(.023)).add(palm.clone().mulScalar(.012))
          : centre.clone().add(axis.clone().mulScalar(diff(a.getPosition(),centre).dot(axis)));
        const first=d===1?tip.clone().sub(a.getPosition()).normalize()
          :palm.clone().mulScalar(.72).add(normal.clone().mulScalar(.69)).normalize();
        align(a,b,a.getPosition().clone().add(first));
        const second=d===1?tip.clone().sub(b.getPosition()).normalize()
          :normal.clone().mulScalar(.47).sub(palm.clone().mulScalar(.88)).normalize();
        align(b,c,b.getPosition().clone().add(second));
        c.setLocalRotation(new Q().setFromAxisAngle(axis,side*(d===1?18:30)));
      }
      const mount=this.rig.findByName("Ski mount "+gear) as pc.Entity;
      this.mounts.push(mount);
      this.blades.push(new RaceSki(app,mount,this.skiMaterial,equipment));
      this.poles.push(this.rig.findByName("Pole "+gear) as pc.Entity);
      // Slalom only: shin guards and pole guards against the hinged poles.
      for(const name of ["Slalom shin guard "+suffix,"Slalom pole guard "+gear]) {
        const part=this.rig.findByName(name) as pc.Entity|null;
        if(part)part.enabled=equipment.id==="SL";
      }
    }
    const suit=(this.rig.findByName("suit") as pc.Entity).render!.meshInstances[0];
    this.suit=(suit.material as pc.StandardMaterial).clone();suit.material=this.suit;
    if(bib!==27 && this.suit.diffuseMap) {
      const original=this.suit.diffuseMap,source=original.getSource();
      if(source && !Array.isArray(source)){
        const canvas=document.createElement("canvas");
        canvas.width=original.width;canvas.height=original.height;
        const ctx=canvas.getContext("2d")!;
        ctx.drawImage(source as CanvasImageSource,0,0);
        ctx.fillStyle="#dedacc";ctx.font="bold 103px sans-serif";
        ctx.textAlign="center";ctx.textBaseline="middle";
        for(const x of [0,512,1024]) {
          ctx.fillStyle="#dedacc";ctx.fillRect(x-91,221,182,117);
          ctx.fillStyle="#1b2b3b";ctx.fillText(String(bib),x,282);
        }
        const texture=new pc.Texture(app.graphicsDevice,{name:"Race bib "+bib,
          width:canvas.width,height:canvas.height,format:pc.PIXELFORMAT_SRGBA8,flipY:original.flipY});
        texture.setSource(canvas);this.numberedFabric=texture;this.suit.diffuseMap=texture;this.suit.update();
      }
    }
    if(ghost) {
      const cache=new Map<pc.Material,pc.StandardMaterial>();
      for(const r of this.rig.findComponents("render") as pc.RenderComponent[]) for(const mi of r.meshInstances) {
        const original=mi.material!;
        if(!cache.has(original)) {
          const mat=(original as pc.StandardMaterial).clone();mat.diffuse.set(.25,.78,.85);
          mat.blendType=pc.BLEND_NORMAL;mat.opacity=.43;mat.depthWrite=false;mat.update();
          cache.set(original,mat);this.ghostMaterials.push(mat);
        }
        mi.material=cache.get(original)!;r.castShadows=false;
      }
    }
  }
  paint(color:string) {
    // Tint the fabric through the authored albedo, keeping its woven relief.
    const tint=new pc.Color().fromString(color);
    this.suit.diffuse.set(.58+.42*tint.r,.58+.42*tint.g,.58+.42*tint.b);this.suit.update();
  }
  get equipmentCounts() {
    return {skis:this.blades.length,poles:this.poles.length,
      boots:this.mounts.filter(m=>m.children.some(n=>n.name.startsWith("Boot shell "))).length,
      bindings:this.mounts.filter(m=>m.children.some(n=>n.name.startsWith("Binding "))).length};
  }
  skiClearances(course:Track) {
    return this.mounts.map((mount,i)=>({position:mount.getPosition(),
      clearance:this.blades[i].minimumClearance(mount,course)}));
  }
  getSkiContacts() {
    const contacts=this.mounts.map(m=>{
      const a=m.getWorldTransform().transformPoint(new V(-.032,0,0));
      const b=m.getWorldTransform().transformPoint(new V(.032,0,0));
      return a.y<b.y?a:b;
    });
    return {left:contacts[0],right:contacts[1]};
  }
  getCompetitionDiagnostics() {
    // Order expressed in anatomical left/right; the simulator's -X ski is anatomical right.
    return {tuck:this.visualTuck,poleGripError:[...this.poleGripError],leftKneeFlexionDeg:this.kneeAngles[1]/RAD,rightKneeFlexionDeg:this.kneeAngles[0]/RAD,
      cuffFlexDeg:[this.cuffAngles[1]/RAD,this.cuffAngles[0]/RAD],segmentErrorM:this.lengthError,
      leftAnkleTargetErrorM:this.ankleErrors[1],rightAnkleTargetErrorM:this.ankleErrors[0],
      shinInCuff:[1,0].map(i=>{const [pivotM,acrossM,alongM]=this.shinInCuff[i];return {pivotM,acrossM,alongM};}),
      femurM:this.lengths[0][0],tibiaM:this.lengths[0][1]};
  }
  resetCompetitionPose() {this.lengthError=0;}
  /** Joint positions in the skier frame, for diagnostics. */
  dump(c:Track) {
    const inverse=this.root.getWorldTransform().clone().invert(),out:Record<string,number[]>={};
    const put=(name:string,p:pc.Vec3)=>{const l=inverse.transformPoint(p);out[name]=[l.x,l.y,l.z,p.y-terrainHeight(p.x,p.z,c)].map(v=>+v.toFixed(3));};
    for(const b of ["root","neck01","head","upperleg01.L","upperleg01.R","lowerleg01.L","lowerleg01.R","foot.L","foot.R","upperarm01.L","upperarm01.R","lowerarm01.L","lowerarm01.R","wrist.L","wrist.R"])put(b,this.bones[b].getPosition());
    this.mounts.forEach((m,i)=>put("mount"+i,m.getPosition()));
    return out;
  }
  /** Measure the drawn posture (joint ranges, clearances) into an audit. */
  audit(audit:AthleteAudit,c:Track,z:number) {audit.sample(this.bones,this.root,this.mounts,this.equipment,c,z);}
  update(f:Frame,c:Track,_dt:number) {
    const sample=f.athlete??archivedStance(f,c);
    const floor=terrainHeight(f.x,f.z,c);
    this.root.setPosition(f.x,floor,f.z);this.root.setEulerAngles(0,f.heading/RAD,0);
    const root=this.bones.root;
    // On his skis the athlete takes the posture solved from the forces
    // (posture.ts); archived frames and falls keep the mechanical pelvis.
    const pose=sample.fallShift===undefined?sample.pose:undefined;
    // In slalom the drawn tuck share comes from the posture (tuck on nearly
    // flat skis only); elsewhere it is the mechanical one.
    const compact=pose?.compact??clamp((sample.trunk-.39)/.70,0,1);
    this.visualTuck=compact;
    const roll=pose?.roll??sample.bank*(sample.fallShift===undefined?.71:1);
    const bend=pose?.bend??sample.counter;
    root.setLocalPosition(pose?.shift??sample.fallShift??.50*Math.sin(sample.bank),(pose?.hip??sample.hip)-.01,-.165-.12*compact);
    root.setLocalRotation(radians(0,0,-roll));
    // Sagittal posture (posture.ts): the pelvis swings about the ankle line
    // so each shin rests on its boot tongue, and the trunk flexes to put the
    // centre of mass on the sagittal snow reaction.
    const swing=pose?.swing,flex=pose?.flex??sample.trunk;
    if(pose&&swing!==undefined) {
      const boots=sample.legs.map((leg,i)=>({side:i===0?-1:1,heave:leg.heave,pitch:leg.pitch,
        roll:leg.roll??(i===0?f.edgeLeft:f.edgeRight)??f.edge,
        yaw:angleDiff((i===0?f.skiYawLeft:f.skiYawRight)??f.heading,f.heading)})) as [Boot,Boot];
      const {from,to,origin}=pelvisSwing(pose,compact,boots);
      const axis=new V(to[0]-from[0],to[1]-from[1],to[2]-from[2]).normalize();
      root.setLocalPosition(origin[0],origin[1],origin[2]);
      root.setLocalRotation(new Q().setFromAxisAngle(axis,swing/RAD).mul(radians(0,0,-roll)));
    }
    for(let i=1;i<=5;i++) this.bones["spine0"+i].setLocalRotation(radians((flex-(swing??0))/5,
      (sample.axial??0)/5,-bend/5));
    // The neck brings the head back toward the horizon: about a third of the
    // inclination, well inside the 45° of cervical lateral flexion (AAOS 1965).
    const neck=pose?pose.incline*.10:sample.bank*.09/3, head=pose?pose.incline*.12:sample.bank*.1;
    for(let i=1;i<=3;i++) this.bones["neck0"+i].setLocalRotation(radians(-flex*.65/3,0,neck));
    this.bones.head.setLocalRotation(radians(-.08,0,head));
    // A fallen body lies on the snow, never in it: the pelvis rises until the
    // trunk, the shoulders and the head rest on the surface.
    const resting=sample.fallShift!==undefined;
    if(resting) {
      const R=SEGMENT_RADIUS,at=(name:string)=>this.bones[name].getPosition().clone();
      const pelvis=at("root"),neck=at("neck01");
      const points:[pc.Vec3,number][]=[[at("head"),R.head],[at("upperarm01.L"),R.upperArm],[at("upperarm01.R"),R.upperArm],
        [at("upperleg01.L"),R.thigh],[at("upperleg01.R"),R.thigh]];
      for(let k=0;k<=4;k++)points.push([pelvis.clone().lerp(pelvis,neck,k/4),R.trunk]);
      const lift=Math.max(0,...points.map(([p,r])=>terrainHeight(p.x,p.z,c)+r+.002-p.y));
      if(lift>0){const p=root.getLocalPosition();root.setLocalPosition(p.x,p.y+lift,p.z);}
    }
    // Ski attitude and the ankle target it gives (cuff centre).
    const placeMount=(i:number)=>{
      const side=i===0?-1:1,leg=sample.legs[i],mount=this.mounts[i];
      const roll=leg.roll??(i===0?f.edgeLeft:f.edgeRight)??f.edge;
      const yaw=(i===0?f.skiYawLeft:f.skiYawRight)??f.heading;
      const attitude=radians(0,angleDiff(yaw,f.heading),0).mul(radians(-leg.pitch,0,0)).mul(radians(0,0,-roll));
      mount.setLocalPosition(side*STANCE_HALF,leg.heave,0);mount.setLocalRotation(attitude);
      // A fallen ski lies on the snow, not under it.
      if(resting){const w=mount.getPosition(),sink=terrainHeight(w.x,w.z,c)-w.y;if(sink>0)mount.setLocalPosition(side*STANCE_HALF,leg.heave+sink,0);}
      return mount.getWorldTransform().transformPoint(new V(0,ANKLE_ABOVE_BASE,-.048));
    };
    // The boots stay on the skis. A fallen pelvis drawn closer to a boot
    // than the deepest knee bend allows (KNEE_MAX) moves away from it until
    // the ankle reaches its boot; one where a straight leg would leave its
    // adduction range moves back toward that ski.
    if(resting) {
      const heading=new V();this.root.getWorldTransform().getZ(heading);
      const frame=this.root.getWorldTransform().clone().invert();
      const parent=root.parent!.getWorldTransform().clone().invert();
      for(let k=0;k<24;k++) {
        const push=new V();let across=0;
        for(const [i,suffix] of ["R","L"].entries()) {
          const target=placeMount(i);
          const hp=this.bones["upperleg01."+suffix].getPosition().clone(),other=this.bones["upperleg01."+(suffix==="R"?"L":"R")].getPosition().clone();
          const [a,b]=this.lengths[i],d=hp.distance(target);
          const folded=Math.sqrt(a*a+b*b+2*a*b*Math.cos(KNEE_MAX));
          if(d<folded+.002){push.add(diff(hp,target).normalize().mulScalar(folded+.004-d));continue;}
          if(d<.97*(a+b))continue;
          const knee=hp.clone().lerp(hp,target,a/(a+b));
          const h=suffix==="L"?hipAngles(hp,other,"L",knee,target,heading):hipAngles(other,hp,"R",knee,target,heading);
          if(h.abduction<ANATOMICAL_RANGES.hipAbduction[0]+2)across+=Math.sign(frame.transformPoint(target).x-frame.transformPoint(hp).x)||0;
        }
        if(push.lengthSq()<1e-8&&!across)break;
        if(across)push.add(this.root.getWorldTransform().transformVector(new V(.02*Math.sign(across),0,0)).normalize().mulScalar(.02));
        const step=parent.transformVector(push),p=root.getLocalPosition();
        root.setLocalPosition(p.x+step.x,p.y+step.y,p.z+step.z);
      }
    }
    // The arms hang in the frame of the upper trunk.
    const shoulders=pose?-(roll+bend):0;
    // Worst margin left by the knee search of a fallen body (below zero: no
    // bend keeps the leg above the snow and the hip within its ranges).
    let worst=Infinity,toward=0;
    const solveLegs=()=>{
    worst=Infinity;toward=0;
    this.lengthError=0;
    for(const [i,suffix] of ["R","L"].entries()) {
      const side=i===0?-1:1, leg=sample.legs[i];
      const n=(name:string)=>this.bones[name+"."+suffix];
      const mount=this.mounts[i];
      let target=placeMount(i);
      // A fallen body lies on the snow and keeps its leg lengths: a boot
      // beyond the reach of the leg is lifted with its ski toward the hip.
      if(resting) {
        const hp=n("upperleg01").getPosition(),[a,b]=this.lengths[i],d=hp.distance(target);
        if(d>a+b-.002) {
          mount.setPosition(mount.getPosition().clone().add(diff(hp,target).normalize().mulScalar(d-(a+b)+.004)));
          target=mount.getWorldTransform().transformPoint(new V(0,ANKLE_ABOVE_BASE,-.048));
        }
      }
      const cuff=mount.findByName("Cuff "+(i===0?"minus":"plus"))!;
      this.blades[i].deform(leg.bend,leg.twist);
      const hip=n("upperleg01"),knee=n("lowerleg01"),foot=n("foot");
      hip.setLocalRotation(Q.IDENTITY);knee.setLocalRotation(Q.IDENTITY);
      const front=mount.getRotation().transformVector(new V(side*.11,.05,1));
      const [a,b]=this.lengths[i];
      const plane=resting?undefined:mount.getWorldTransform().getX(new V()).normalize();
      let flex=solveLeg(hip,knee,foot,target,front,a,b,plane);
      // The hip keeps its anatomical ranges (AAOS) and the thigh stays clear of
      // the other leg and of the hands: where the knee in the boot plane would break either, it
      // swivels only part of the way, never to a worse margin (degrees, cm)
      // than the unswivelled bend.
      if(plane) {
        const o=suffix==="R"?"L":"R",hp=hip.getPosition().clone(),other=this.bones["upperleg01."+o].getPosition().clone();
        const ok=this.bones["lowerleg01."+o].getPosition().clone(),of=this.bones["foot."+o].getPosition().clone();
        const heading=new V();this.root.getWorldTransform().getZ(heading);
        // The hands as last drawn: the arms are posed after the legs.
        const hands=["R","L"].map(s=>[this.bones["wrist."+s].getPosition().clone(),this.bones["finger3-2."+s].getPosition().clone()]);
        const rg=ANATOMICAL_RANGES,R=SEGMENT_RADIUS,within=(v:number,[lo,hi]:readonly [number,number])=>Math.min(v-lo,hi-v);
        const margin=()=>{
          const kp=knee.getPosition(),fp=foot.getPosition();
          const h=suffix==="L"?hipAngles(hp,other,"L",kp,fp,heading):hipAngles(other,hp,"R",kp,fp,heading);
          const legs=Math.min(segmentDistance(hp,kp,other,ok)-2*R.thigh,segmentDistance(kp,fp,ok,of)-2*R.shank,
            segmentDistance(hp,kp,ok,of)-R.thigh-R.shank,segmentDistance(kp,fp,other,ok)-R.thigh-R.shank,
            ...hands.map(([w,f])=>segmentDistance(hp,kp,w,f)-R.thigh-R.hand));
          return Math.min(within(h.flexion,rg.hipFlexion),within(h.abduction,rg.hipAbduction),within(h.rotation,rg.hipRotation),100*legs+.7);
        };
        const swivel=(share:number)=>{hip.setLocalRotation(Q.IDENTITY);knee.setLocalRotation(Q.IDENTITY);
          return solveLeg(hip,knee,foot,target,front,a,b,plane,share);};
        if(margin()<1) {
          swivel(0);const floor=Math.min(1,margin());
          let lo=0,hi=1;
          for(let k=0;k<7;k++){const mid=.5*(lo+hi);swivel(mid);if(margin()>=floor)lo=mid;else hi=mid;}
          flex=swivel(lo);
        }
      }
      // Lying on the snow, the knee swings about the hip–ankle line to the
      // bend nearest the natural forward one that keeps thigh and shank on
      // the surface and the hip within its abduction range (AAOS).
      if(resting) {
        const hp=hip.getPosition().clone(),axis=diff(target,hp).normalize();
        const other=this.bones["upperleg01."+(suffix==="R"?"L":"R")].getPosition().clone();
        const heading=new V();this.root.getWorldTransform().getZ(heading);
        const rg=ANATOMICAL_RANGES,margin=2;
        const within=(v:number,[lo,hi]:readonly [number,number])=>Math.min(v-lo,hi-v)-margin;
        const score=()=>{
          const kp=knee.getPosition(),fp=foot.getPosition();
          const above=(p:pc.Vec3,r:number)=>p.y-terrainHeight(p.x,p.z,c)-r;
          let snow=Infinity;
          for(let t=.25;t<=1;t+=.25)snow=Math.min(snow,above(hp.clone().lerp(hp,kp,t),SEGMENT_RADIUS.thigh),above(kp.clone().lerp(kp,fp,.6*t),SEGMENT_RADIUS.shank));
          const h=suffix==="L"?hipAngles(hp,other,"L",kp,fp,heading):hipAngles(other,hp,"R",kp,fp,heading);
          return Math.min(snow*100,within(h.flexion,rg.hipFlexion),within(h.abduction,rg.hipAbduction),within(h.rotation,rg.hipRotation));
        };
        let best=score(),bestPole=front;
        for(let step=1;step<=24&&best<0;step++) for(const sign of [1,-1]) {
          const pole=new Q().setFromAxisAngle(axis,sign*step*7.5).transformVector(front);
          hip.setLocalRotation(Q.IDENTITY);knee.setLocalRotation(Q.IDENTITY);
          solveLeg(hip,knee,foot,target,pole,a,b);
          const v=score();
          if(v>best){best=v;bestPole=pole;}
        }
        // Halve the step around the best bend while the margins conflict.
        for(let step=3.75;step>.05&&best<0;step/=2) for(const sign of [1,-1]) {
          const pole=new Q().setFromAxisAngle(axis,sign*step).transformVector(bestPole);
          hip.setLocalRotation(Q.IDENTITY);knee.setLocalRotation(Q.IDENTITY);
          solveLeg(hip,knee,foot,target,pole,a,b);
          const v=score();
          if(v>best){best=v;bestPole=pole;}
        }
        hip.setLocalRotation(Q.IDENTITY);knee.setLocalRotation(Q.IDENTITY);
        flex=solveLeg(hip,knee,foot,target,bestPole,a,b);
        if(best<worst){
          worst=best;
          const frame=this.root.getWorldTransform().clone().invert();
          toward=Math.sign(frame.transformPoint(target).x-frame.transformPoint(hp).x);
        }
      }
      // Coupled screw-home rotation about the tibial shaft as the joint
      // extends. Rotating about knee–ankle preserves both segment lengths.
      const shaft=diff(foot.getPosition(),knee.getPosition()).normalize();
      const screw=side*7*Math.max(0,1-flex/(32*RAD))**2;
      if(screw!==0)knee.setRotation(new Q().setFromAxisAngle(shaft,screw).mul(knee.getRotation()));
      foot.setRotation(mount.getRotation());
      const patella=n("patella");
      patella.setLocalPosition(0,.001+.014*Math.sin(flex),.036+.009*(1-Math.cos(flex)));
      patella.setLocalEulerAngles(-flex*.46/RAD,0,0);
      cuff.setLocalEulerAngles(leg.cuff/RAD,0,0);
      this.kneeAngles[i]=flex;this.cuffAngles[i]=leg.cuff;this.ankleErrors[i]=target.distance(foot.getPosition());
      // The drawn ankle and tibia in the cuff frame: distance of the ankle from
      // the cuff pivot, then the shortest offset from the cuff mouth centre to
      // the tibia, across the boot and along it.
      const inCuff=cuff.getWorldTransform().clone().invert();
      const ankleIn=inCuff.transformPoint(foot.getPosition()),mouth=nearest(CUFF_MOUTH,ankleIn,inCuff.transformPoint(knee.getPosition())).sub(CUFF_MOUTH);
      this.shinInCuff[i]=[ankleIn.length(),mouth.x,mouth.z];
      this.lengthError=Math.max(this.lengthError,Math.abs(a-hip.getPosition().distance(knee.getPosition())),
        Math.abs(b-knee.getPosition().distance(foot.getPosition())));
    }
    };
    solveLegs();
    // No valid bend: the pelvis is drawn too far to the side of that leg's
    // ski. It moves toward that ski by 1 cm steps (at most 6) and both legs
    // are solved again.
    if(resting&&worst<0) {
      const parent=root.parent!.getWorldTransform().clone().invert();
      for(let k=0;k<6&&worst<0&&toward;k++) {
        const step=parent.transformVector(this.root.getWorldTransform().transformVector(new V(toward,0,0)).normalize().mulScalar(.01));
        const p=root.getLocalPosition();root.setLocalPosition(p.x+step.x,p.y+step.y,p.z+step.z);
        solveLegs();
      }
    }
    // Arms after both legs: a hand must not pass through either thigh.
    const thighs=["R","L"].map(s=>[this.bones["upperleg01."+s].getPosition().clone(),this.bones["lowerleg01."+s].getPosition().clone()] as const);
    const launch = c.site==="cortina" && !resting && f.startPhase!==undefined
      ? clamp((3.1-f.startPhase)/.7,0,1)*clamp((7-Math.hypot(f.vx??0,f.vz??0))/1.5,0,1) : 0;
    for(const [i,suffix] of ["R","L"].entries()) this.arm(i,suffix,sample.legs[i],compact,shoulders,thighs,resting?c:undefined,pose?.guard??0,launch,launch>0?c:undefined);
  }
  private arm(i:number,suffix:string,limb:LimbSample,tuck:number,shoulders:number,thighs:(readonly [pc.Vec3,pc.Vec3])[],snow?:Track,guard=0,launch=0,ramp?:Track) {
    const side=i===0?-1:1;
    const n=(name:string)=>this.bones[name+"."+suffix];
    n("clavicle").setLocalRotation(radians(.03,side*limb.shoulder*.14,side*limb.shoulder*.11));
    n("shoulder01").setLocalRotation(radians(.04,side*limb.shoulder*.16,side*.08));
    const arm=n("upperarm01"),elbow=n("lowerarm01"),wrist=n("wrist");
    n("lowerarm02").setLocalRotation(Q.IDENTITY);
    const world=shoulders?this.root.getRotation().clone().mul(radians(0,0,shoulders)):this.root.getRotation(),[a,b]=this.armLengths[i];
    // The arm angles come from the mechanics, aimed in the heading frame. As
    // the trunk folds into a tuck faster than the arms swing forward, a hand
    // would sink into the knee: the shoulder then flexes further, bringing
    // the hands ahead of the knees, until forearm and hand clear the thighs.
    // Slalom guard (posture.ts, share `guard`): the mechanical arm angles,
    // the upper arm further forward and out, the forearm pointing ahead
    // instead of in toward the midline, so the hands stay in front and apart.
    for(let lift=0;lift<=60*RAD;lift+=5*RAD) {
      const shoulder=limb.shoulder+guard*GUARD.flexion+lift;
      arm.setLocalRotation(Q.IDENTITY);elbow.setLocalRotation(Q.IDENTITY);
      const down=new V(side*(.37-.05*tuck+guard*GUARD.width+.15*launch),-Math.cos(shoulder),Math.sin(shoulder)).normalize();
      align(arm,elbow,world.transformVector(down).mulScalar(a).add(arm.getPosition()));
      // Hands held ahead of the body come in toward the midline; a forearm
      // swung down along the body (end of a pole push) passes outside the hip.
      const ahead=clamp(Math.sin(shoulder+limb.elbow)/Math.sin(60*RAD),0,1);
      const fore=new V(side*((1-guard)*(.12-(.55+.23*tuck)*ahead*(1-launch))+guard*GUARD.forearm),-Math.cos(shoulder+limb.elbow),Math.sin(shoulder+limb.elbow)).normalize();
      const foreWorld=world.transformVector(fore).normalize();
      align(elbow,wrist,foreWorld.clone().mulScalar(b).add(elbow.getPosition()));
      const e=elbow.getPosition(),w=wrist.getPosition(),tip=w.clone().add(foreWorld.clone().mulScalar(HAND_LENGTH));
      const gap=Math.min(...thighs.map(([hip,knee])=>segmentDistance(e,tip,hip,knee)))-SEGMENT_RADIUS.thigh-SEGMENT_RADIUS.foreArm-.01;
      if(gap>=0)break;
    }
    // On the ground the arms are passive: each segment turns about its joint
    // to lie on the snow, and the forearm turns away from the trunk, the head
    // and the thighs it would otherwise cross.
    if(snow) {
      const R=SEGMENT_RADIUS;
      const s=arm.getPosition().clone();
      const pelvis=this.bones.root.getPosition().clone(),neck=this.bones.neck01.getPosition().clone(),head=this.bones.head.getPosition().clone();
      let upper=diff(elbow.getPosition(),s).normalize();
      for(let k=0;k<16;k++) {
        upper=onSnow(s,upper,a,R.upperArm,snow);
        const e=s.clone().add(upper.clone().mulScalar(a));
        const t=nearest(e,pelvis,neck);
        if(e.distance(t)>=R.trunk+R.foreArm+.02)break;
        upper=upper.add(diff(e,t).normalize().mulScalar(.3)).normalize();
      }
      align(arm,elbow,s.clone().add(upper.mulScalar(a)));
      const e=elbow.getPosition().clone(),reach=b+HAND_LENGTH;
      const obstacles:[pc.Vec3,pc.Vec3,number][]=[[pelvis,neck,R.trunk],[head,head,R.head],...thighs.map(([h,k])=>[h,k,R.thigh] as [pc.Vec3,pc.Vec3,number])];
      let fore=diff(wrist.getPosition(),e).normalize();
      for(let k=0;k<16;k++) {
        fore=onSnow(e,fore,reach,R.foreArm,snow);
        const tip=e.clone().add(fore.clone().mulScalar(reach));
        let worst=Infinity,away=new V();
        for(const [p,q,r] of obstacles) {
          const gap=segmentDistance(e,tip,p,q)-r-R.foreArm-.01;
          if(gap<worst){worst=gap;const c0=nearest(tip,p,q);away=diff(tip,c0);}
        }
        if(worst>=0)break;
        fore=fore.add(away.normalize().mulScalar(.3)).normalize();
      }
      align(elbow,wrist,e.clone().add(fore.mulScalar(b)));
    }
    const twistAxis=diff(wrist.getPosition(),n("lowerarm02").getPosition()).normalize();
    const twist=new Q().setFromAxisAngle(twistAxis,side*limb.pronation/RAD);
    n("lowerarm02").setRotation(twist.mul(n("lowerarm02").getRotation()));
    const gripAxis=this.handAxes[i];
    const up=world.transformVector(new V(-side*(.055+.065*launch),Math.cos(limb.pole),Math.sin(limb.pole))).normalize();
    const orientGrip=()=>{
      const handRotation=new Q().setFromDirections(world.transformVector(gripAxis),up).mul(world);
      const across=(axis:pc.Vec3)=>axis.sub(up.clone().mulScalar(axis.dot(up))).normalize();
      const palm=across(handRotation.transformVector(this.palmAxes[i]));
      const direction=across(world.transformVector(new V(-side*.65,-.10,.92)));
      const swivel=Math.atan2(up.dot(new V().cross(palm,direction)),palm.dot(direction));
      const roll=new Q().setFromAxisAngle(up,(swivel+side*(limb.pronation-.4)*.50)/RAD);
      wrist.setRotation(roll.mul(handRotation));
      return wrist.getWorldTransform().transformPoint(this.gripCenters[i]);
    };
    let grip=orientGrip();
    if (ramp) {
      // The pole is rigid. Fit the actual curved ferrule to the ramp by
      // turning wrist and grip together. Recovery swings can clear the snow.
      const tip=new V(side*.003,-1.138,-.046);
      const horizontal=new V(up.x,0,up.z).normalize();
      const freeY=up.y;
      for(let pass=0; pass<3; pass++) {
        const end=new Q().setFromDirections(V.UP,up).transformVector(tip).add(grip);
        const error=end.y-terrainHeight(end.x,end.z,ramp)+.012;
        const contact=clamp(up.y+error/1.138,.02,.999);
        const next=Math.min(contact,freeY+(contact-freeY)*(limb.planted??0)*launch);
        if(Math.abs(next-up.y)<.002) break;
        up.copy(horizontal).mulScalar(Math.sqrt(1-next*next));
        up.y=next;
        grip=orientGrip();
      }
    }
    this.poles[i].setPosition(grip);
    const middle=n("finger3-2").getPosition();
    const relative=diff(middle,grip);
    this.poleGripError[i]=Math.abs(relative.sub(up.clone().mulScalar(relative.dot(up))).length()-.021);
    const axis=wrist.getRotation().transformVector(gripAxis);
    this.poles[i].setRotation(new Q().setFromDirections(V.UP,axis));
  }
  destroy(){
    this.root.destroy();this.suit.destroy();this.numberedFabric?.destroy();this.skiMaterial.destroy();
    this.ghostMaterials.forEach(m=>m.destroy());
  }
}
