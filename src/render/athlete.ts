import * as pc from "playcanvas";
import { gradient, terrainHeight } from "../game/course";
import { angleDiff, clamp, type Frame, type Course } from "../game/types";
import type { PhysicsDiscipline } from "../game/discipline-physics";
import { RAD, STANCE_HALF, type AthleteSample, type LimbSample } from "../game/athlete/anatomy";
import { ANKLE_ABOVE_BASE, type RaceEquipment } from "../game/athlete/ski";
import { RaceSki } from "./race-ski";

const V=pc.Vec3,Q=pc.Quat;
type Track = Course<PhysicsDiscipline>;
const radians = (x:number,y:number,z:number) => new Q().setFromEulerAngles(x/RAD,y/RAD,z/RAD);
const diff=(a:pc.Vec3,b:pc.Vec3)=>new V().sub2(a,b);
function align(joint:pc.GraphNode,end:pc.GraphNode,wanted:pc.Vec3) {
  const pos=joint.getPosition();
  const rotate=new Q().setFromDirections(diff(end.getPosition(),pos).normalize(),diff(wanted,pos).normalize());
  joint.setRotation(rotate.mul(joint.getRotation()));
}
function solveLeg(hip:pc.GraphNode,knee:pc.GraphNode,ankle:pc.GraphNode,target:pc.Vec3,
  forward:pc.Vec3,a:number,b:number) {
  const origin=hip.getPosition().clone();
  const line=diff(target,origin);
  const distance=clamp(line.length(),Math.abs(a-b)+.0001,a+b-.0001);
  line.normalize();
  const pole=forward.clone().sub(line.clone().mulScalar(line.dot(forward))).normalize();
  const along=(a*a-b*b+distance*distance)/(2*distance);
  const k=origin.clone().add(line.mulScalar(along)).add(pole.mulScalar(Math.sqrt(Math.max(0,a*a-along*along))));
  align(hip,knee,k);align(knee,ankle,target);
  return Math.acos(clamp((distance*distance-a*a-b*b)/(2*a*b),-1,1));
}
/** Missing biomechanical samples are possible at the start and in old replays.
 * Reconstruct a static constrained stance for those frames only. */
export function archivedStance(f:Frame,c:Track):AthleteSample {
  const [gx,gz]=gradient(f.x,f.z,c);
  const pitch=Math.atan(gx*Math.sin(f.heading)+gz*Math.cos(f.heading));
  const cross=gx*Math.cos(f.heading)-gz*Math.sin(f.heading);
  const limb=(side:number):LimbSample=>({heave:f.height+side*STANCE_HALF*cross,pitch,roll:Math.atan(-cross*Math.cos(pitch))+(side<0?f.edgeLeft??f.edge:f.edgeRight??f.edge),bend:.005,twist:0,
    cuff:.04,shoulder:.57,elbow:1.05,pronation:.40,pole:1.0});
  return {hip:.83+f.height-.10*f.tuck,bank:clamp(f.edge,-.65,.65),trunk:.44+.62*f.tuck,
    counter:-f.edge*.18,legs:[limb(-1),limb(1)]};
}

export const RACER_URL="assets/racer/competitor.glb";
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
      femurM:this.lengths[0][0],tibiaM:this.lengths[0][1]};
  }
  resetCompetitionPose() {this.lengthError=0;}
  update(f:Frame,c:Track,_dt:number) {
    const sample=f.athlete??archivedStance(f,c);
    const floor=terrainHeight(f.x,f.z,c);
    this.root.setPosition(f.x,floor,f.z);this.root.setEulerAngles(0,f.heading/RAD,0);
    const root=this.bones.root;
    const compact=clamp((sample.trunk-.39)/.70,0,1);
    this.visualTuck=compact;
    root.setLocalPosition(sample.fallShift??.50*Math.sin(sample.bank), sample.hip-.01,-.165-.12*compact);
    root.setLocalRotation(radians(0,0,-sample.bank*(sample.fallShift===undefined?.71:1)));
    for(let i=1;i<=5;i++) this.bones["spine0"+i].setLocalRotation(radians(sample.trunk/5,
      (sample.axial??0)/5,-sample.counter/5));
    for(let i=1;i<=3;i++) this.bones["neck0"+i].setLocalRotation(radians(-sample.trunk*.65/3,0,sample.bank*.09/3));
    this.bones.head.setLocalRotation(radians(-.08,0,sample.bank*.1));
    this.lengthError=0;
    for(const [i,suffix] of ["R","L"].entries()) {
      const side=i===0?-1:1, leg=sample.legs[i];
      const n=(name:string)=>this.bones[name+"."+suffix];
      const mount=this.mounts[i];
      const roll=leg.roll??(i===0?f.edgeLeft:f.edgeRight)??f.edge;
      const yaw=(i===0?f.skiYawLeft:f.skiYawRight)??f.heading;
      const attitude=radians(0,angleDiff(yaw,f.heading),0).mul(radians(-leg.pitch,0,0)).mul(radians(0,0,-roll));
      mount.setLocalPosition(side*STANCE_HALF,leg.heave,0);mount.setLocalRotation(attitude);
      const cuff=mount.findByName("Cuff "+(i===0?"minus":"plus"))!;
      this.blades[i].deform(leg.bend,leg.twist);
      const target=mount.getWorldTransform().transformPoint(new V(0,ANKLE_ABOVE_BASE,-.048));
      const hip=n("upperleg01"),knee=n("lowerleg01"),foot=n("foot");
      hip.setLocalRotation(Q.IDENTITY);knee.setLocalRotation(Q.IDENTITY);
      const front=mount.getRotation().transformVector(new V(side*.11,.05,1));
      const [a,b]=this.lengths[i];
      const flex=solveLeg(hip,knee,foot,target,front,a,b);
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
      this.lengthError=Math.max(this.lengthError,Math.abs(a-hip.getPosition().distance(knee.getPosition())),
        Math.abs(b-knee.getPosition().distance(foot.getPosition())));
      this.arm(i,suffix,leg,compact,sample.bank);
    }
  }
  private arm(i:number,suffix:string,limb:LimbSample,tuck:number,bank:number) {
    const side=i===0?-1:1;
    const n=(name:string)=>this.bones[name+"."+suffix];
    n("clavicle").setLocalRotation(radians(.03,side*limb.shoulder*.14,side*limb.shoulder*.11));
    n("shoulder01").setLocalRotation(radians(.04,side*limb.shoulder*.16,side*.08));
    const arm=n("upperarm01"),elbow=n("lowerarm01"),wrist=n("wrist");
    arm.setLocalRotation(Q.IDENTITY);elbow.setLocalRotation(Q.IDENTITY);
    n("lowerarm02").setLocalRotation(Q.IDENTITY);
    const world=this.root.getRotation(),[a,b]=this.armLengths[i];
    const down=new V(side*(.37-.05*tuck),-Math.cos(limb.shoulder),Math.sin(limb.shoulder)).normalize();
    align(arm,elbow,world.transformVector(down).mulScalar(a).add(arm.getPosition()));
    const fore=new V(-side*(.43+.23*tuck),-Math.cos(limb.shoulder+limb.elbow),Math.sin(limb.shoulder+limb.elbow)).normalize();
    const foreWorld=world.transformVector(fore).normalize();
    align(elbow,wrist,foreWorld.clone().mulScalar(b).add(elbow.getPosition()));
    const twistAxis=diff(wrist.getPosition(),n("lowerarm02").getPosition()).normalize();
    const twist=new Q().setFromAxisAngle(twistAxis,side*limb.pronation/RAD);
    n("lowerarm02").setRotation(twist.mul(n("lowerarm02").getRotation()));
    const gripAxis=this.handAxes[i];
    const up=world.transformVector(new V(-side*.055,Math.cos(limb.pole),Math.sin(limb.pole))).normalize();
    const handRotation=new Q().setFromDirections(world.transformVector(gripAxis),up).mul(world);
    const across=(axis:pc.Vec3)=>axis.sub(up.clone().mulScalar(axis.dot(up))).normalize();
    const palm=across(handRotation.transformVector(this.palmAxes[i]));
    const direction=across(world.transformVector(new V(-side*.65,-.10,.92)));
    const swivel=Math.atan2(up.dot(new V().cross(palm,direction)),palm.dot(direction));
    const roll=new Q().setFromAxisAngle(up,(swivel+side*(limb.pronation-.4)*.50)/RAD);
    wrist.setRotation(roll.mul(handRotation));
    const grip=wrist.getWorldTransform().transformPoint(this.gripCenters[i]);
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
