import * as pc from "playcanvas";
import { gradient, terrainHeight } from "../game/course";
import { angleDiff, clamp, type Frame, type Course } from "../game/types";
import type { PhysicsDiscipline } from "../game/discipline-physics";
import { RAD, STANCE_HALF, type AthleteSample, type LimbSample } from "../game/athlete/anatomy";
import { ANKLE_ABOVE_BASE, type RaceEquipment } from "../game/athlete/ski";
import { pelvisSwing, type Boot } from "../game/athlete/posture";
import { finishGesture, type ArmGesture } from "../game/athlete/finish-gesture";
import { RaceSki } from "./race-ski";
import { ANATOMICAL_RANGES, SEGMENT_RADIUS, hipAngles, segmentDistance, skiGap, type AthleteAudit } from "./athlete-audit";
import { poleBend, poleClearance, poleHeight, poleObstacles, shaftPoints, straightenPole, underArm } from "./held-pole";
/** Wrist to the middle of the grip (m). */
const HAND_LENGTH=.09;
/** Room (m) kept around the wrist of a fallen skier for the hand on its pole. */
const HAND_ROOM=.07;
/** Centre of the cuff mouth in the cuff frame: top of the shell above its
 * pivot, and ahead of it (scripts/athlete/race_hardware.py). */
const CUFF_MOUTH=new pc.Vec3(0,.15,.025);

/** Largest move of the pelvis for the ranges of the legs: cm, degrees. */
const RELIEF=[16,30,18,12];
/** Rate at which that move fades once it is no longer needed, 1/s. */
const RELIEF_FADE=7;
/** Shoulder flexion (radians) and opening to the side tried for an arm that
 * meets the body. */
const ARM_MOVES=[0,10,20,30,40,50,60].flatMap(lift=>[0,.1,.2,.3,.4,.5,.6,.7,.8].map((wide):[number,number]=>[lift*RAD,wide]));
/** A pole that would cross the body, a ski or the snow is held further back
 * (radians) and turned out or in (share of its length). Positions tried when
 * no small move is enough: those of a racer, then lower ones, then any. */
const POLE_MOVES=[0,.1,.2,.3,.4].flatMap(back=>[0,.08,.16,.24,.32,-.08].map((out):[number,number]=>[back,out]));
const POLE_LOWER=[-.12,-.24,-.36,-.5].flatMap(back=>[0,.08,.16,.24,.32].map((out):[number,number]=>[back,out]));
const POLE_REACHES=[0,.15,.3,.45,.6,.75,-.15,-.3,-.45].flatMap(back=>[.45,.6,.32,.16,0,-.16,-.3].map((out):[number,number]=>[back,out]));
/** Arm moves tried with them: in a deep tuck the arms open a little to let
 * the poles pass between the trunk, the thighs and the elbows. */
const POLE_ARMS=ARM_MOVES.filter(([lift,wide])=>lift<=30.1*RAD&&wide<=.41);
/** Room (m) kept around the pole, and largest angle to the vertical: just
 * above level, as in a tuck on a steep slope. */
const POLE_ROOM=.006, POLE_BACK=1.75;
/** Room (m) under which pole and arm start to move away, so that there is
 * some left when the body comes, and their largest rates: arm flexion (rad/s),
 * arm opening (1/s), pole back (rad/s) and out (1/s). */
const POLE_EASE=.05, HOLD_RATES=[3,3,5,5] as const;
/** Sizes and directions of the smallest move that clears them, looked for
 * before any other position. */
const HOLD_STEPS=[.02,.045,.08,.13,.2] as const;
const HOLD_WAYS=[-1,0,1].flatMap(a=>[-1,0,1].flatMap(b=>[-1,0,1].flatMap(p=>[-1,0,1].map(q=>[a,b,p,q].map(v=>v/(Math.hypot(a,b,p,q)||1))))));
/** Bounds of those moves, in the same order. Below where the mechanics hold
 * it, a pole goes far in slalom only: in a tuck it would hang in the wind. */
const POLE_LOW={slalom:-.5,speed:-.12} as const;
const POLE_IN=-.1, HOLD_MAX=[60*RAD,.8,.45,.34] as const;
/** Pole pitch (rad) up to which its tip may be planted for a push, and pitch
 * from which it must be clear of the snow; how deep it may be until then (m). */
const POLE_PLANTED=[.75,1.05] as const, POLE_DEPTH=.35;
/** A pole held by its tip for a push: how far out the hand holds it (m from
 * the middle of the body), and how fast the hand comes to it and leaves it
 * (1/s). */
const STUCK_HAND=.31, STUCK_RATE=26;
/** Pushing on his poles, the racer swings his forearms straight ahead, hands
 * as wide as his shoulders; how fast he takes and leaves that way (1/s). */
const POLING_RATE=9;
const lifted=(pitch:number)=>clamp((pitch-POLE_PLANTED[0])/(POLE_PLANTED[1]-POLE_PLANTED[0]),0,1);
/** Pole on the ground after a fall: grip to tip (m), heights over the snow
 * tried (rad), and how fast it swings there (rad/s). */
const POLE_LENGTH=1.138, POLE_RISES=[.01,.03,.06,.1,.16,.25,.4,.6,.9,1.3], POLE_SWING=10;
/** Inclination (rad) at which the poles trail fully, and that pitch (rad). */
const POLE_TRAIL=[.8,1.4] as const;
/** Largest pitch in slalom (rad): the hands stay ahead of the body and the
 * poles hang from them, tips beside the boots. */
const POLE_SLALOM=.6;
/** Outward lean (share of the pole's length) they return to, clear of the hips. */
const POLE_SPLAY=.16;
const V=pc.Vec3,Q=pc.Quat;
type Track = Course<PhysicsDiscipline>;
const radians = (x:number,y:number,z:number) => new Q().setFromEulerAngles(x/RAD,y/RAD,z/RAD);
const diff=(a:pc.Vec3,b:pc.Vec3)=>new V().sub2(a,b);
const lerp=(a:number,b:number,t:number)=>a+(b-a)*t;
function align(joint:pc.GraphNode,end:pc.GraphNode,wanted:pc.Vec3) {
  const pos=joint.getPosition();
  const rotate=new Q().setFromDirections(diff(end.getPosition(),pos).normalize(),diff(wanted,pos).normalize());
  joint.setRotation(rotate.mul(joint.getRotation()));
}
/** Deepest knee flexion drawn: within the 135° of the audit (AAOS). */
const KNEE_MAX=134.5*RAD;
/** Largest turn of the shoulders over the pelvis drawn: 30° in the audit,
 * less what the lateral bend of the trunk adds to it. */
const TRUNK_TURN=27*RAD;
/** Knee and ankle of a leg from the hip centre `origin` to `target`. */
function kneeOf(origin:pc.Vec3,target:pc.Vec3,forward:pc.Vec3,a:number,b:number,plane?:pc.Vec3,share=1) {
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
  return {knee:k,ankle:reach,flex:Math.acos(clamp((distance*distance-a*a-b*b)/(2*a*b),-1,1))};
}
function solveLeg(hip:pc.GraphNode,knee:pc.GraphNode,ankle:pc.GraphNode,target:pc.Vec3,
  forward:pc.Vec3,a:number,b:number,plane?:pc.Vec3,share=1) {
  const leg=kneeOf(hip.getPosition().clone(),target,forward,a,b,plane,share);
  align(hip,knee,leg.knee);align(knee,ankle,leg.ankle);
  return leg.flex;
}
const within=(v:number,[lo,hi]:readonly [number,number])=>Math.min(v-lo,hi-v);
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
/** A fall: time (s) to leave the upright posture, rate (1/s) at which the limbs
 * and the pelvis go back to the mechanics where there is room, and distance (m)
 * between two frames past which it is another run. */
const FALL_EASE=.5,FALL_BACK=5,FALL_JUMP=5;
const FALL_BONES=["root","spine01","spine02","spine03","spine04","spine05","neck01","neck02","neck03","head"];
/** Lowest height over the snow of a limb of radius r, from its joint a to b.
 * The joint itself is placed by the limb before it. */
const overSnow=(a:pc.Vec3,b:pc.Vec3,r:number,c:Track)=>Math.min(...[.25,.5,.75,1].map(t=>{
  const p=new V().lerp(a,b,t);return p.y-terrainHeight(p.x,p.z,c)-r-.002;}));
/** Directions at the given angles (degrees) from `dir`, `n` for each. */
function* around(dir:pc.Vec3,tilts:readonly number[],n:number) {
  const side=new V().cross(dir,Math.abs(dir.y)<.9?V.UP:V.RIGHT).normalize(),other=new V().cross(dir,side);
  for(const tilt of tilts)for(let k=0;k<n;k++) {
    const turn=2*Math.PI*k/n,to=side.clone().mulScalar(Math.cos(turn)).add(other.clone().mulScalar(Math.sin(turn)));
    yield dir.clone().mulScalar(Math.cos(tilt*RAD)).add(to.mulScalar(Math.sin(tilt*RAD)));
  }
}
const CLEAR_TILTS=[2,4,...Array.from({length:29},(_,k)=>6*(k+1))];
/** The direction closest to `dir` where `room` is not negative, or the one with
 * the most room, among the first `rings` of CLEAR_TILTS. */
function clearDirection(dir:pc.Vec3,room:(d:pc.Vec3)=>number,rings=CLEAR_TILTS.length):pc.Vec3 {
  let best=dir,left=room(dir);
  if(left>=0)return dir;
  for(const way of around(dir,CLEAR_TILTS.slice(0,rings),24)) {
    const got=room(way);
    if(got<=left)continue;
    best=way;left=got;
    if(got<0)continue;
    // Back toward `dir` as far as there is room, so that it moves smoothly.
    let lo=0,hi=1;
    const at=(t:number)=>new V().lerp(dir,way,t).normalize();
    for(let n=0;n<7;n++){const mid=.5*(lo+hi);if(room(at(mid))>=0)hi=mid;else lo=mid;}
    return at(hi);
  }
  return best;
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
  return {hip:.83+f.height-.10*f.tuck,bank:clamp(f.edge,-.65,.65),trunk:.44+.62*f.tuck,
    counter:-f.edge*.18,legs:[limb(-1),limb(1)]};
}

export const RACER_URL="assets/racer/competitor.glb";
/** Share of the slalom guard kept out of the tuck in the other disciplines. */
const SPEED_GUARD=.6;
/** Slalom hand guard, added to the mechanical arm angles: further shoulder
 * flexion and less elbow flexion (rad), so that the hands stay below the face
 * and ahead, lateral spread of the upper arm and outward lean of the forearm
 * (direction components in the trunk frame). */
const GUARD={flexion:22*RAD,elbow:40*RAD,width:.07,forearm:.06};
/** Give a pole of the rig its own straight meshes (held-pole.ts). */
function straighten(app:pc.AppBase,pole:pc.Entity,side:number) {
  for(const instance of pole.render?.meshInstances??[]) {
    const bent=instance.mesh!,mesh=new pc.Mesh(app.graphicsDevice);
    const positions:number[]=[],normals:number[]=[],uvs:number[]=[],colors:number[]=[],indices:number[]=[];
    bent.getPositions(positions);bent.getNormals(normals);bent.getIndices(indices);
    straightenPole(positions,normals,side);
    mesh.setPositions(positions);mesh.setNormals(normals);mesh.setIndices(indices);
    if(bent.getUvs(0,uvs))mesh.setUvs(0,uvs);
    if(bent.getColors(colors))mesh.setColors(colors,3*colors.length/positions.length);
    mesh.update(pc.PRIMITIVE_TRIANGLES);
    instance.mesh=mesh;
  }
}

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
  private gestureTime=0;
  private swivels:[number,number]=[1,1];
  private relief=[0,0,0,0];
  private armMoves:[number,number][]=[[0,0],[0,0]];
  private poleMoves:[number,number][]=[[0,0],[0,0]];
  /** Direction of a pole on the ground, tip to grip, once the racer has fallen. */
  private poleRests:(pc.Vec3|undefined)[]=[];
  /** Set once a posture is drawn: the next one follows from it in a fall. */
  private drawn=false;
  private fallen=false;
  /** The upright posture a fall starts from, and the time since. */
  private falling?:{age:number;at:pc.Vec3;turns:Map<string,pc.Quat>};
  /** Way (m, heading frame) the pelvis of a fallen body moved for its legs. */
  private fallShift=new V();
  /** How far (m) its boots rose off the snow for the same reason. */
  private bootLift=[0,0];
  private armHolds:{place:(lift:number,wide:number,turn?:pc.Quat)=>number;free:()=>[pc.Vec3,pc.Vec3];
    grasp:(tip:pc.Vec3,out:number,share:number,free:[pc.Vec3,pc.Vec3])=>{arm:number;pole:pc.Vec3[]};finish:()=>void}[]=[];
  /** Poles stuck in the snow for a push: where, and how far (0 to 1) the hand
   * is held by them. */
  private stuck:{tip:pc.Vec3;share:number;out:number}[]=[];
  /** How far (0 to 1) the arms are in the way of a double-pole push. */
  private poling=0;
  private poleHolds:((move:readonly [number,number],aim?:pc.Vec3)=>{hand:pc.Quat;grip:pc.Vec3;turn:pc.Quat;up:pc.Vec3;depth:number})[]=[];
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
      if(equipment.id==="SL")straighten(app,this.poles[i],side);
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
        // Another racer, another team: turn the red cloth blue. The white
        // and black parts have no hue and keep their colour.
        ctx.globalCompositeOperation="hue";ctx.fillStyle="#1f5fd0";
        ctx.fillRect(0,0,canvas.width,canvas.height);
        ctx.globalCompositeOperation="source-over";
        ctx.fillStyle="#dedacc";ctx.font="bold 103px sans-serif";
        ctx.textAlign="center";ctx.textBaseline="middle";
        for(const x of [0,512,1024]) {
          ctx.fillStyle="#dedacc";ctx.fillRect(x-91,221,182,117);
          ctx.fillStyle="#1b2b3b";ctx.fillText(String(bib),x,282);
        }
        const texture=new pc.Texture(app.graphicsDevice,{name:"Race bib "+bib,
          width:canvas.width,height:canvas.height,format:pc.PIXELFORMAT_SRGBA8,flipY:original.flipY});
        texture.setSource(canvas);this.numberedFabric=texture;this.suit.diffuseMap=texture;this.suit.update();
        const helmet=(this.rig.findByName("Race helmet") as pc.Entity|null)?.render?.meshInstances[0];
        if(helmet){
          const shell=(helmet.material as pc.StandardMaterial).clone();
          shell.diffuseVertexColor=false;shell.diffuse.set(.86,.89,.92);shell.update();
          helmet.material=shell;this.ghostMaterials.push(shell);
        }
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
  resetCompetitionPose() {this.lengthError=0;this.relief=[0,0,0,0];this.armMoves=[[0,0],[0,0]];this.poleMoves=[[0,0],[0,0]];this.poleRests=[];this.stuck=[];this.poling=0;this.drawn=this.fallen=false;this.falling=undefined;this.fallShift=new V();this.bootLift=[0,0];}
  /** Joint positions in the skier frame, for diagnostics. */
  dump(c:Track) {
    const inverse=this.root.getWorldTransform().clone().invert(),out:Record<string,number[]>={};
    const put=(name:string,p:pc.Vec3)=>{const l=inverse.transformPoint(p);out[name]=[l.x,l.y,l.z,p.y-terrainHeight(p.x,p.z,c)].map(v=>+v.toFixed(3));};
    for(const b of ["root","neck01","head","upperleg01.L","upperleg01.R","lowerleg01.L","lowerleg01.R","foot.L","foot.R","upperarm01.L","upperarm01.R","lowerarm01.L","lowerarm01.R","wrist.L","wrist.R"])put(b,this.bones[b].getPosition());
    this.mounts.forEach((m,i)=>put("mount"+i,m.getPosition()));
    return out;
  }
  /** Drawn pole tips, right then left, in world coordinates. */
  poleTips() {
    return this.poles.map((pole,i)=>{const p=shaftPoints(this.equipment.id,pole.getPosition(),pole.getRotation(),i===0?-1:1).at(-1)!;return [p.x,p.y,p.z];});
  }
  /** Measure the drawn posture (joint ranges, clearances) into an audit. */
  audit(audit:AthleteAudit,c:Track,z:number) {
    const skis=this.mounts.map(m=>m.getWorldTransform().clone().invert());
    const poles=this.poles.map((pole,i)=>{
      const points=shaftPoints(this.equipment.id,pole.getPosition(),pole.getRotation(),i===0?-1:1);
      // A pole planted for a push has its tip in the snow, then leaves it.
      return {...poleClearance(points,poleObstacles(this.bones,i===0?"R":"L"),skis,this.equipment),
        height:poleHeight(points,c)+this.poleHolds[i]([0,0]).depth};
    });
    audit.sample(this.bones,this.root,this.mounts,this.equipment,c,z,poles);
  }
  update(f:Frame,c:Track,dt:number) {
    const sample=f.athlete??archivedStance(f,c);
    const floor=terrainHeight(f.x,f.z,c);
    // A fall goes on from the posture last drawn, unless the athlete was put
    // somewhere else in between (new run, jump in a replay).
    const resting=sample.fallShift!==undefined;
    const follows=resting&&this.drawn&&this.root.getPosition().distance(new V(f.x,floor,f.z))<FALL_JUMP;
    const last=follows?this.limbs():undefined;
    if(!resting)this.falling=undefined;
    else if(!follows){this.falling=undefined;this.fallShift=new V();this.bootLift=[0,0];}
    else if(!this.falling&&!this.fallen) {
      this.falling={age:0,at:this.bones.root.getLocalPosition().clone(),turns:new Map(FALL_BONES.map(b=>[b,this.bones[b].getLocalRotation().clone()]))};
      this.fallShift=new V();this.bootLift=[0,0];
    }
    this.fallen=resting;this.drawn=true;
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
    // Stopped in the finish area: the mood of the result (finish-gesture.ts)
    // blends over the posture; the head and upper trunk turn to the screen.
    const reacting=sample.fallShift===undefined&&f.finishMood&&(f.finishReaction??0)>0;
    this.gestureTime=reacting?this.gestureTime+dt:0;
    const gesture=reacting?finishGesture(f.finishMood!,f.finishReaction!,f.finishLookYaw??0,this.gestureTime):undefined;
    const by=gesture?.share??0,look=by*(gesture?.look??0),nod=by*(gesture?.nod??0);
    for(let i=1;i<=5;i++) this.bones["spine0"+i].setLocalRotation(radians((flex+by*(gesture?.flex??0)-(swing??0))/5,
      clamp((sample.axial??0)+look*.22,-TRUNK_TURN,TRUNK_TURN)/5,-bend/5));
    // The neck brings the head back toward the horizon: about a third of the
    // inclination, well inside the 45° of cervical lateral flexion (AAOS 1965).
    const neck=pose?pose.incline*.10:sample.bank*.09/3, head=pose?pose.incline*.12:sample.bank*.1;
    for(let i=1;i<=3;i++) this.bones["neck0"+i].setLocalRotation(radians((nod*.5-flex*.65)/3,look*.13,neck));
    this.bones.head.setLocalRotation(radians(-.08+nod*.5,look*.39,head));
    // A fallen body lies on the snow, never in it: the pelvis rises until the
    // trunk, the shoulders and the head rest on the surface.
    if(resting) {
      // The body leaves its upright posture as it falls, not at once.
      if(this.falling) {
        this.falling.age+=dt;
        const t=clamp(this.falling.age/FALL_EASE,0,1),share=t*t*(3-2*t);
        root.setLocalPosition(new V().lerp(this.falling.at,root.getLocalPosition(),share));
        for(const [b,turn] of this.falling.turns)this.bones[b].setLocalRotation(new Q().slerp(turn,this.bones[b].getLocalRotation(),share));
      }
      const lift=-this.bodyRoom(c);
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
      if(resting){const w=mount.getPosition(),sink=terrainHeight(w.x,w.z,c)-w.y;mount.setLocalPosition(side*STANCE_HALF,leg.heave+Math.max(0,sink)+this.bootLift[i],0);}
      return mount.getWorldTransform().transformPoint(new V(0,ANKLE_ABOVE_BASE,-.048));
    };
    // What the legs asked of the pelvis fades as they need it less.
    if(resting) {
      this.fallShift.mulScalar(Math.exp(-dt*FALL_BACK));this.bootLift=this.bootLift.map(v=>v*Math.exp(-dt*FALL_BACK));
      const p=root.getLocalPosition();root.setLocalPosition(p.x+this.fallShift.x,p.y+this.fallShift.y,p.z+this.fallShift.z);
    }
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
    // Outside his ranges by a few degrees, the athlete moves his hips.
    if(!resting) {
      const relief=this.relieve([0,1].map(placeMount),dt);
      if(relief)for(let i=1;i<=5;i++) {
        const spine=this.bones["spine0"+i],e=new Q().setFromEulerAngles(0,0,relief/RAD/5);
        spine.setLocalRotation(e.mul(spine.getLocalRotation()));
      }
    }
    // The arms hang in the frame of the upper trunk, on the snow too.
    const shoulders=pose||resting?-(roll+bend):0;
    // Worst margin left by the knee search of a fallen body (below zero: no
    // bend keeps the leg above the snow and the hip within its ranges).
    let worst=Infinity;
    const ease=1-Math.exp(-dt*FALL_BACK);
    const solveLegs=(again=false)=>{
    worst=Infinity;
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
      let flex=solveLeg(hip,knee,foot,target,front,a,b,plane,this.swivels[i]);
      // Lying on the snow, the knee swings about the hip–ankle line to the
      // bend nearest the natural forward one that keeps thigh and shank on
      // the surface and the hip within its abduction range (AAOS).
      if(resting) {
        const hp=hip.getPosition().clone(),axis=diff(target,hp).normalize();
        const other=this.bones["upperleg01."+(suffix==="R"?"L":"R")].getPosition().clone();
        const heading=new V();this.root.getWorldTransform().getZ(heading);
        const rg=ANATOMICAL_RANGES,margin=2;
        const within=(v:number,[lo,hi]:readonly [number,number])=>Math.min(v-lo,hi-v)-margin;
        // The other leg, once it is in place, and the skis are in the way too.
        const legOf=(k:pc.Vec3,h:pc.Vec3,f:pc.Vec3)=>({thigh:[h,k] as const,shank:[k,k.clone().lerp(k,f,.6)] as const});
        const o=suffix==="R"?"L":"R",beside=i===1||again?legOf(this.bones["lowerleg01."+o].getPosition().clone(),other,this.bones["foot."+o].getPosition().clone()):undefined;
        const skis=this.mounts.map(m=>m.getWorldTransform().clone().invert()),R=SEGMENT_RADIUS;
        const clear=(kp:pc.Vec3,fp:pc.Vec3)=>{
          const leg=legOf(kp,hp,fp);
          const gaps=[...skis.map(q=>skiGap(q,...leg.thigh,R.thigh,this.equipment)),skiGap(skis[1-i],...leg.shank,R.shank,this.equipment)];
          if(beside)gaps.push(segmentDistance(...leg.thigh,...beside.thigh)-2*R.thigh,segmentDistance(...leg.shank,...beside.shank)-2*R.shank,
            segmentDistance(...leg.thigh,...beside.shank)-R.thigh-R.shank,segmentDistance(...leg.shank,...beside.thigh)-R.thigh-R.shank);
          return Math.min(...gaps)-.002;
        };
        const score=()=>{
          const kp=knee.getPosition(),fp=foot.getPosition();
          const above=(p:pc.Vec3,r:number)=>p.y-terrainHeight(p.x,p.z,c)-r;
          let snow=above(hp,SEGMENT_RADIUS.thigh);
          for(let t=.25;t<=1;t+=.25)snow=Math.min(snow,above(hp.clone().lerp(hp,kp,t),SEGMENT_RADIUS.thigh),above(kp.clone().lerp(kp,fp,.6*t),SEGMENT_RADIUS.shank));
          const h=suffix==="L"?hipAngles(hp,other,"L",kp,fp,heading):hipAngles(other,hp,"R",kp,fp,heading);
          return Math.min((snow-.002)*100,clear(kp,fp)*100,within(h.flexion,rg.hipFlexion),within(h.abduction,rg.hipAbduction),within(h.rotation,rg.hipRotation));
        };
        // It starts from the bend last drawn, easing toward the natural one.
        const bend=last?.knees[i],start=bend?new V().lerp(root.getRotation().transformVector(bend),front.clone().sub(axis.clone().mulScalar(axis.dot(front))).normalize(),ease).normalize():front;
        const bent=(turn:number,from=start)=>{
          const pole=new Q().setFromAxisAngle(axis,turn).transformVector(from);
          hip.setLocalRotation(Q.IDENTITY);knee.setLocalRotation(Q.IDENTITY);
          solveLeg(hip,knee,foot,target,pole,a,b);
          return {pole,v:score()};
        };
        let {v:best,pole:bestPole}=bent(0);
        for(let step=1;step<=24&&best<0;step++) for(const sign of [1,-1]) {
          const {pole,v}=bent(sign*step*7.5);
          if(v>best){best=v;bestPole=pole;}
          if(v<0)continue;
          // Back toward the start as far as the margins allow.
          let lo=(step-1)*7.5,hi=step*7.5;
          for(let k=0;k<5;k++){const mid=.5*(lo+hi),got=bent(sign*mid);if(got.v>=0){hi=mid;best=got.v;bestPole=got.pole;}else lo=mid;}
          break;
        }
        // Halve the step around the best bend while the margins conflict.
        for(let step=3.75;step>.05&&best<0;step/=2) for(const sign of [1,-1]) {
          const {pole,v}=bent(sign*step,bestPole);
          if(v>best){best=v;bestPole=pole;}
        }
        hip.setLocalRotation(Q.IDENTITY);knee.setLocalRotation(Q.IDENTITY);
        flex=solveLeg(hip,knee,foot,target,bestPole,a,b);
        worst=Math.min(worst,best);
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
    if(resting) {
      const pelvis=this.bones.root.getPosition(),neck=this.bones.neck01.getPosition();
      worst=Math.min(worst,100*(this.bodyRoom(c)+.001));
      for(const m of this.mounts)worst=Math.min(worst,100*(skiGap(m.getWorldTransform().clone().invert(),pelvis,neck,SEGMENT_RADIUS.trunk,this.equipment)-.002));
    }
    };
    solveLegs();
    // No valid bend: the pelvis is drawn too far to one side of that leg's
    // ski, too low or too close, or the knee has no room between both. The
    // pelvis moves (up, across or along the heading) or a boot rises, by 1 cm
    // steps, whichever helps most, and both legs are solved again, until they
    // fit or four steps in a row have not helped.
    if(resting&&worst<0) {
      const parent=root.parent!.getWorldTransform().clone().invert(),frame=this.root.getWorldTransform();
      const ways=[V.UP,...[[1,0],[-1,0],[0,1],[0,-1]].map(([x,z])=>frame.transformVector(new V(x,0,z)).normalize())]
        .map(way=>({step:parent.transformVector(way.clone().mulScalar(.01)),boots:[0,0]}));
      ways.push({step:new V(),boots:[.01,0]},{step:new V(),boots:[0,.01]});
      type Place={at:pc.Vec3;boots:number[]};
      const here=():Place=>({at:root.getLocalPosition().clone(),boots:[...this.bootLift]});
      const go=({at,boots}:Place)=>{root.setLocalPosition(at);this.bootLift=[...boots];solveLegs(true);return worst;};
      const next=(from:Place,way:typeof ways[number])=>go({at:from.at.clone().add(way.step),boots:from.boots.map((v,k)=>v+way.boots[k])});
      const before=here();
      let kept=before,margin=worst,way=ways[0];
      for(let k=0,idle=0;k<24&&idle<4&&worst<0;k++) {
        // On the same way as long as it helps, else on the best of all.
        const from=here();
        if(k===0||idle>0||next(from,way)<=margin) {
          const got=ways.map(w=>next(from,w));
          way=ways[got.indexOf(Math.max(...got))];next(from,way);
        }
        if(worst>margin){margin=worst;kept=here();idle=0;}else idle++;
      }
      if(worst<margin)go(kept);
      this.fallShift.add(root.getLocalPosition()).sub(before.at);
    }
    // Arms after both legs: a hand must not pass through either thigh.
    const thighs=["R","L"].map(s=>[this.bones["upperleg01."+s].getPosition().clone(),this.bones["lowerleg01."+s].getPosition().clone()] as const);
    // Out of the tuck the hands stay ahead and apart in every discipline, never
    // in front of the zip; less raised at speed than in slalom, for the drag.
    const guard=pose?pose.guard??SPEED_GUARD*(1-compact):0;
    // Leaning into a turn, the poles trail behind the hands instead of
    // hanging toward the snow, which comes up on the inside.
    const trail=pose&&!gesture?clamp(Math.abs(pose.incline)/POLE_TRAIL[0],0,1):0;
    const sides=[...["R","L"].entries()];
    this.poling+=((sample.poling?1:0)-this.poling)*(this.stuck.length||!sample.poling?1-Math.exp(-dt*POLING_RATE):1);
    for(const [i,suffix] of sides)this.arm(i,suffix,sample.legs[i],compact,shoulders,thighs,trail,resting?c:undefined,guard,gesture&&{...gesture.arms[i],share:by},last&&{arm:last.arms[i],ease});
    const skis=this.mounts.map(m=>m.getWorldTransform().clone().invert());
    for(const [i,suffix] of sides as [number,"L"|"R"][]) {
      if(resting)this.layPole(i,suffix,c,skis,dt);
      else{this.poleRests[i]=undefined;this.pushPole(i,suffix,sample.legs[i].tip,c,skis,dt);}
    }
    // The left hand has turned with its pole since the right one was laid.
    if(resting)this.layPole(0,"R",c,skis,0);
  }
  /** Fits the legs between the pelvis and the boots. The hips keep their
   * anatomical ranges (AAOS) and the legs stay clear of one another and of
   * the skis: where a knee in the plane of its boot would break either, it
   * swivels only part of the way (`swivels`). Where no swivel is enough, the
   * pelvis solved from the forces makes the smallest move (cm along the
   * heading axes, degrees of roll) that is, by projection on the worst
   * margin. Returns the roll added to the pelvis, radians. */
  private relieve(feet:pc.Vec3[],dt:number):number {
    const root=this.bones.root,rg=ANATOMICAL_RANGES,R=SEGMENT_RADIUS,frame=this.root.getWorldTransform();
    const axes=[frame.getX(new V()).normalize().clone(),new V(0,1,0),frame.getZ(new V()).normalize().clone()];
    const centre=root.getPosition().clone(),names=["R","L"] as const;
    const offsets=names.map(s=>diff(this.bones["upperleg01."+s].getPosition(),centre));
    const planes=this.mounts.map(m=>m.getWorldTransform().getX(new V()).normalize().clone());
    const fronts=this.mounts.map((m,i)=>m.getRotation().transformVector(new V((i===0?-1:1)*.11,.05,1)));
    const inverse=this.mounts.map(m=>m.getWorldTransform().clone().invert());
    const hipsAt=(q:readonly number[])=>{
      const turn=new Q().setFromAxisAngle(axes[2],q[3]);
      return offsets.map(o=>turn.transformVector(o).add(centre)
        .add(axes[0].clone().mulScalar(q[0]*.01)).add(axes[1].clone().mulScalar(q[1]*.01)).add(axes[2].clone().mulScalar(q[2]*.01)));
    };
    // Margins in degrees, and in cm with a gap of 3 mm worth 1.
    const legAt=(hips:pc.Vec3[],i:number,share:number)=>{
      const {knee,ankle}=kneeOf(hips[i],feet[i],fronts[i],this.lengths[i][0],this.lengths[i][1],planes[i],share);
      const h=hipAngles(hips[1],hips[0],names[i],knee,ankle,axes[2]),cuff=knee.clone().lerp(knee,ankle,.6);
      const ski=Math.min(skiGap(inverse[1-i],knee,cuff,R.shank,this.equipment),skiGap(inverse[1-i],hips[i],knee,R.thigh,this.equipment));
      return {knee,cuff,own:Math.min(within(h.flexion,rg.hipFlexion),within(h.abduction,rg.hipAbduction),within(h.rotation,rg.hipRotation),100*ski+.7)};
    };
    type Leg=ReturnType<typeof legAt>;
    const both=(hips:pc.Vec3[],r:Leg,l:Leg)=>Math.min(r.own,l.own,.7+100*Math.min(
      segmentDistance(hips[0],r.knee,hips[1],l.knee)-2*R.thigh,segmentDistance(r.knee,r.cuff,l.knee,l.cuff)-2*R.shank,
      segmentDistance(hips[0],r.knee,l.knee,l.cuff)-R.thigh-R.shank,segmentDistance(r.knee,r.cuff,hips[1],l.knee)-R.thigh-R.shank));
    const corners=[[1,1],[0,0],[1,0],[0,1]] as const;
    const search=(hips:pc.Vec3[])=>{
      const ends=[0,1].map(i=>[0,1].map(share=>legAt(hips,i,share)));
      const values=corners.map(([r,l])=>both(hips,ends[0][r],ends[1][l]));
      return {values,best:Math.max(...values)};
    };
    // The move of the previous frame fades out unless it is still needed, so
    // the pelvis neither jumps into a correction nor out of one.
    const fade=Math.exp(-dt*RELIEF_FADE);
    let q=this.relief.map(x=>Math.abs(x*fade)<.02?0:x*fade),hips=hipsAt(q),found=search(hips);
    if(found.best<1.2) {
      // From the pelvis of the forces first. In a deep absorption, with a foot
      // near the height of the hips, two margins may oppose there: then from
      // higher hips, brought over the feet.
      let best=q;
      for(const start of [q,[0,0,0,0],[0,10,0,0],[-6,16,0,-6],[6,16,0,6],[-6,16,0,0],[6,16,0,0]]) {
        let p=start,m=search(hipsAt(p)).best;
        for(let k=0;k<28;k++) {
          if(m>found.best){best=p;found={...found,best:m};}
          if(m>=1.2)break;
          const slope=p.map((_,i)=>(search(hipsAt(p.map((x,j)=>i===j?x+.25:x))).best-m)/.25);
          const steep=slope.reduce((sum,x)=>sum+x*x,0);
          if(steep<1e-6)break;
          const step=Math.min((1.3-m)/steep,3/Math.sqrt(steep));
          p=p.map((x,i)=>clamp(x+slope[i]*step,-RELIEF[i],RELIEF[i]));
          m=search(hipsAt(p)).best;
        }
        if(found.best>=.5)break;
      }
      q=best;hips=hipsAt(q);found=search(hips);
    }
    this.relief=q;
    if(q.some(Boolean)) {
      root.setPosition(centre.add(axes[0].clone().mulScalar(q[0]*.01)).add(axes[1].mulScalar(q[1]*.01)).add(axes[2].clone().mulScalar(q[2]*.01)));
      root.setRotation(new Q().setFromAxisAngle(axes[2],q[3]).mul(root.getRotation()));
    }
    // Knees as close to the plane of their boot as the margins allow: both
    // together from the natural bend, then each one alone.
    const floor=Math.min(1,found.best),shares:[number,number]=[1,1];
    if(found.values[0]<floor) {
      const at=(s:readonly number[])=>both(hips,legAt(hips,0,s[0]),legAt(hips,1,s[1]));
      const from=found.values[1]>=floor?[0,0]:corners[found.values.indexOf(found.best)];
      const reach=(to:readonly number[],start:readonly number[])=>{
        let lo=0,hi=1;
        const mix=(t:number)=>start.map((x,k)=>x+(to[k]-x)*t);
        for(let k=0;k<7;k++){const mid=.5*(lo+hi);if(at(mix(mid))>=floor)lo=mid;else hi=mid;}
        return mix(lo);
      };
      let s=reach([1,1],from);
      s=reach([1,s[1]],s);s=reach([s[0],1],s);
      shares[0]=s[0];shares[1]=s[1];
    }
    this.swivels=shares;
    return -q[3]*RAD;
  }
  private arm(i:number,suffix:string,limb:LimbSample,tuck:number,shoulders:number,thighs:(readonly [pc.Vec3,pc.Vec3])[],trail:number,snow?:Track,guard=0,gesture?:ArmGesture&{share:number},last?:{arm:readonly [pc.Vec3,pc.Vec3];ease:number}) {
    const side=i===0?-1:1,by=gesture?.share??0;
    if(gesture)limb={...limb,shoulder:lerp(limb.shoulder,gesture.shoulder,by),elbow:lerp(limb.elbow,gesture.elbow,by),pole:lerp(limb.pole,gesture.pole,by)};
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
    // The attitude of the hand comes from the pole and not from the arm.
    const gripAxis=this.handAxes[i];
    const slalom=this.equipment.id==="SL",rest=slalom?Math.min(limb.pole,POLE_SLALOM):Math.max(limb.pole,POLE_TRAIL[1]);
    const pitch=lerp(limb.pole,rest,(slalom?1:trail)*lifted(limb.pole)*(1-this.poling));
    const back=world.clone().invert(),scale=wrist.getWorldTransform().getScale().clone(),bend=new Q().setFromEulerAngles(0,poleBend(this.equipment.id,side),0);
    // Everything that follows from the direction of the pole: the hand closed
    // on it, the grip, and the turn of the shaft, the same in every heading.
    const hold=([lean,out]:readonly [number,number],aim?:pc.Vec3)=>{
      const angle=Math.min(POLE_BACK,pitch+lean);
      const up=aim??world.transformVector(new V(-side*(.055+out),Math.cos(angle),Math.sin(angle))).normalize();
      const handRotation=new Q().setFromDirections(world.transformVector(gripAxis),up).mul(world);
      const across=(axis:pc.Vec3)=>axis.sub(up.clone().mulScalar(axis.dot(up))).normalize();
      const palm=across(handRotation.transformVector(this.palmAxes[i]));
      const direction=across(world.transformVector(new V(-side*.65,-.10,.92)));
      const swivel=Math.atan2(up.dot(new V().cross(palm,direction)),palm.dot(direction));
      const roll=new Q().setFromAxisAngle(up,(swivel+side*(limb.pronation-.4)*.50)/RAD);
      const hand=roll.mul(handRotation);
      const grip=hand.transformVector(this.gripCenters[i].clone().mul(scale)).add(wrist.getPosition());
      const turn=world.clone().mul(new Q().setFromDirections(V.UP,back.transformVector(up))).mul(bend);
      return {hand,grip,turn,up,depth:snow?0:limb.tip?POLE_DEPTH:POLE_DEPTH*(1-lifted(limb.pole))};
    };
    this.poleHolds[i]=hold;
    const {hand:handTurn,up}=hold(this.poleMoves[i]);
    const knuckles=wrist.getWorldTransform().clone().invert().transformPoint(n("finger3-2").getPosition()).mul(wrist.getWorldTransform().getScale());
    const fingers=handTurn.transformVector(knuckles);
    const pelvis=this.bones.root.getPosition().clone(),neck=this.bones.neck01.getPosition().clone(),head=this.bones.head.getPosition().clone();
    /** Room (m) this arm leaves to the thighs, the head and the trunk. */
    const room=(fore:pc.Vec3,palm=fingers)=>{
      const R=SEGMENT_RADIUS,e=elbow.getPosition(),w=wrist.getPosition(),tip=w.clone().add(fore.clone().mulScalar(HAND_LENGTH)),hand=w.clone().add(palm);
      return Math.min(...thighs.map(([hip,knee])=>Math.min(segmentDistance(e,tip,hip,knee)-R.thigh-R.foreArm-.01,segmentDistance(w,hand,hip,knee)-R.thigh-R.hand-.002)),
        segmentDistance(e,w,head,head)-R.head-R.foreArm-.002,segmentDistance(w,hand,head,head)-R.head-R.hand-.002,
        segmentDistance(e,w,pelvis,neck)-R.trunk-R.foreArm-.002,segmentDistance(w,hand,pelvis,neck)-R.trunk-R.hand-.002);
    };
    const place=(lift:number,wide:number,turn?:pc.Quat)=>{
      const shoulder=limb.shoulder+guard*GUARD.flexion+lift,raised=shoulder+Math.max(0,limb.elbow-guard*GUARD.elbow);
      arm.setLocalRotation(Q.IDENTITY);elbow.setLocalRotation(Q.IDENTITY);
      const apart=Math.max(guard,this.poling);
      const down=new V(side*(lerp(lerp(.37-.05*tuck,.24,this.poling*(1-guard))+guard*GUARD.width,gesture?.out??0,by)+wide),-Math.cos(shoulder),Math.sin(shoulder)).normalize();
      align(arm,elbow,world.transformVector(down).mulScalar(a).add(arm.getPosition()));
      // Hands held ahead of the body come in toward the midline; a forearm
      // swung down along the body (end of a pole push) passes outside the hip.
      const ahead=clamp(Math.sin(raised)/Math.sin(60*RAD),0,1);
      const fore=new V(side*(lerp((1-apart)*(.12-(.55+.23*tuck)*ahead)+apart*GUARD.forearm,gesture?.fore??0,by)+wide),-Math.cos(raised),Math.sin(raised)).normalize();
      const foreWorld=world.transformVector(fore).normalize();
      align(elbow,wrist,foreWorld.clone().mulScalar(b).add(elbow.getPosition()));
      return room(foreWorld,turn?.transformVector(knuckles));
    };
    // How the arm keeps clear of the head, the trunk and the thighs, and the
    // pole of all of them, is solved for both together in holdPole().
    if(snow)this.armMoves[i]=[0,0];
    place(...this.armMoves[i]);
    // On the ground the arms are passive: each segment turns about its joint,
    // from where it was in the trunk and as little as needed, to lie on the snow clear of the trunk, the head
    // and the thighs, without folding the elbow beyond its range.
    if(snow) {
      const R=SEGMENT_RADIUS,s=arm.getPosition().clone();
      const body:[pc.Vec3,pc.Vec3,number][]=[[pelvis,neck,R.trunk],[head,head,R.head],...thighs.map(([h,k])=>[h,k,R.thigh] as [pc.Vec3,pc.Vec3,number])];
      const upperRoom=(d:pc.Vec3)=>{
        const e=s.clone().add(d.clone().mulScalar(a));
        return Math.min(overSnow(s,e,R.upperArm,snow),e.distance(nearest(e,pelvis,neck))-R.trunk-R.foreArm-.02);
      };
      const reach=b+HAND_LENGTH,folded=Math.cos((ANATOMICAL_RANGES.elbowFlexion[1]-1)*RAD),chest=this.bones.spine05.getRotation();
      const [loose,passive]=[diff(elbow.getPosition(),s).normalize(),diff(wrist.getPosition(),elbow.getPosition()).normalize()]
        .map((d,k)=>last?new V().lerp(chest.transformVector(last.arm[k]),d,last.ease).normalize():d);
      const foreRoom=(upper:pc.Vec3)=>{
        const e=s.clone().add(upper.clone().mulScalar(a));
        return (d:pc.Vec3)=>{
          const tip=e.clone().add(d.clone().mulScalar(reach)),w=e.clone().add(d.clone().mulScalar(b));
          // Around the wrist, room for the hand to turn with its pole.
          return Math.min(overSnow(e,tip,R.foreArm,snow),w.y-terrainHeight(w.x,w.z,snow)-HAND_ROOM,b*(d.dot(upper)-folded),
            ...body.map(([p,q,r])=>Math.min(segmentDistance(e,tip,p,q)-r-R.foreArm-.01,w.distance(nearest(w,p,q))-r-HAND_ROOM)));
        };
      };
      let upper=clearDirection(loose,upperRoom),fore=clearDirection(passive,foreRoom(upper));
      // A forearm caught between the body and the snow, or that would have to
      // swing over to another side: the upper arm gives way first.
      let left=foreRoom(upper)(fore),turned=left<0?Infinity:-fore.dot(passive);
      const little=-Math.cos(CLEAR_TILTS[3]*RAD);
      if(turned>little)for(const t of around(upper,[4,8,14,22,32,45],10)) {
        if(upperRoom(t)<0)continue;
        const room=foreRoom(t),f=clearDirection(passive,room,4),got=room(f),turn=got<0?Infinity:-f.dot(passive);
        if(turn<turned||left<0&&got>left){upper=t;fore=f;left=got;turned=turn;}
        if(turned<=little)break;
      }
      align(arm,elbow,s.clone().add(upper.clone().mulScalar(a)));
      align(elbow,wrist,elbow.getPosition().clone().add(fore.mulScalar(b)));
    }
    const finish=()=>{
      const twistAxis=diff(wrist.getPosition(),n("lowerarm02").getPosition()).normalize();
      const twist=new Q().setFromAxisAngle(twistAxis,side*limb.pronation/RAD);
      n("lowerarm02").setLocalRotation(Q.IDENTITY);
      n("lowerarm02").setRotation(twist.mul(n("lowerarm02").getRotation()));
      this.setPole(i,suffix);
    };
    /** Directions of the upper arm and forearm as drawn. */
    const free=():[pc.Vec3,pc.Vec3]=>[diff(elbow.getPosition(),arm.getPosition()).normalize(),diff(wrist.getPosition(),elbow.getPosition()).normalize()];
    // Arm and pole of a push, tip held in place: with the elbow of the
    // mechanics, the hand is where the shaft holds it, ahead of the line from
    // the tip to the shoulder and `outside` metres wider than it needs.
    const grasp=(stuck:pc.Vec3,outside:number,share:number,loose:[pc.Vec3,pc.Vec3])=>{
      const s=arm.getPosition().clone(),w=wrist.getPosition().clone();
      const own=diff(this.poles[i].getPosition(),shaftPoints(this.equipment.id,this.poles[i].getPosition(),this.poles[i].getRotation(),side).at(-1)!).normalize();
      const local=(p:pc.Vec3)=>back.transformVector(diff(p,this.root.getPosition())),t=local(stuck),q=local(s);
      const out=clamp((side*t.x-STUCK_HAND-outside)/POLE_LENGTH,-.6,.5);
      const at=(angle:number)=>{
        const up=world.transformVector(new V(-side*out,Math.cos(angle),Math.sin(angle)).normalize()),{grip,turn}=hold([0,0],up);
        return {up,wrist:stuck.clone().sub(diff(shaftPoints(this.equipment.id,grip,turn,side).at(-1)!,w))};
      };
      const bent=Math.sqrt(a*a+b*b+2*a*b*Math.cos(limb.elbow));
      let lo=Math.atan2(q.z-t.z,q.y-t.y),hi=lo+1.5;
      for(let k=0;k<14;k++){const mid=.5*(lo+hi);if(at(mid).wrist.distance(s)<bent)lo=mid;else hi=mid;}
      const goal=at(lo),line=diff(goal.wrist,s),d=clamp(line.length(),Math.abs(a-b)+.01,a+b-.002);
      line.normalize();
      // The elbow is behind that line and out to the side.
      const along=(a*a-b*b+d*d)/(2*d),aside=world.transformVector(new V(side*.35,-.5,-.75));
      aside.sub(line.clone().mulScalar(aside.dot(line))).normalize();
      const joint=s.clone().add(line.clone().mulScalar(along)).add(aside.mulScalar(Math.sqrt(Math.max(0,a*a-along*along))));
      const hand=s.clone().add(line.mulScalar(d));
      const mix=(from:pc.Vec3,to:pc.Vec3)=>new V().lerp(from,to.normalize(),share).normalize();
      // Where the arm is still free, `outside` spreads it from the body.
      const spread=world.transformVector(new V(side*3*outside*(1-share),0,0)),turned=(from:pc.Vec3,to:pc.Vec3)=>mix(from,to).add(spread).normalize();
      const upper=turned(loose[0],diff(joint,s)),fore=turned(loose[1],diff(hand,joint)),up=mix(own,goal.up);
      align(arm,elbow,s.clone().add(upper.mulScalar(a)));
      align(elbow,wrist,elbow.getPosition().clone().add(fore.clone().mulScalar(b)));
      this.poleRests[i]=up;
      const held=hold([0,0],up);
      return {arm:room(fore,held.hand.transformVector(knuckles)),pole:shaftPoints(this.equipment.id,held.grip,held.turn,side)};
    };
    this.armHolds[i]={place,free,grasp,finish};
    finish();
  }
  /** Lowest height (m) over the snow of the trunk, the head, the shoulders and
   * the hips, less 2 mm. */
  private bodyRoom(c:Track) {
    const R=SEGMENT_RADIUS,at=(name:string)=>this.bones[name].getPosition();
    const pelvis=at("root"),neck=at("neck01");
    const points:[pc.Vec3,number][]=[[at("head"),R.head],[at("upperarm01.L"),R.upperArm],[at("upperarm01.R"),R.upperArm],
      [at("upperleg01.L"),R.thigh],[at("upperleg01.R"),R.thigh]];
    for(let k=0;k<=4;k++)points.push([new V().lerp(pelvis,neck,k/4),R.trunk]);
    return Math.min(...points.map(([p,r])=>p.y-terrainHeight(p.x,p.z,c)-r-.002));
  }
  /** Where the limbs are drawn: the bend of each knee in the pelvis, and both
   * segments of each arm in the upper trunk. */
  private limbs() {
    const at=(name:string)=>this.bones[name].getPosition();
    const pelvis=this.bones.root.getRotation().clone().invert(),chest=this.bones.spine05.getRotation().clone().invert();
    return {
      knees:["R","L"].map(s=>{
        const h=at("upperleg01."+s),k=at("lowerleg01."+s),off=diff(k,nearest(k,h,at("foot."+s)));
        return off.length()>.01?pelvis.transformVector(off.normalize()):undefined;
      }),
      arms:["R","L"].map(s=>{
        const e=at("lowerarm01."+s);
        return [diff(e,at("upperarm01."+s)),diff(at("wrist."+s),e)].map(d=>chest.transformVector(d.normalize())) as [pc.Vec3,pc.Vec3];
      }),
    };
  }
  /** Hand and pole as the current move of the pole holds them. */
  private setPole(i:number,suffix:string) {
    const wrist=this.bones["wrist."+suffix],{hand,grip,turn,up}=this.poleHolds[i](this.poleMoves[i],this.poleRests[i]);
    wrist.setRotation(hand);
    this.poles[i].setPosition(grip);this.poles[i].setRotation(turn);
    const relative=diff(this.bones["finger3-2."+suffix].getPosition(),grip);
    this.poleGripError[i]=Math.abs(relative.sub(up.clone().mulScalar(relative.dot(up))).length()-.021);
  }
  /** Arm and pole at the start: free, or held by a tip that stays in place.
   * The hand then keeps as wide as it must for the arm and the shaft to pass
   * outside the legs. Let go, the tip comes out of its hole and trails over
   * the snow until the pole swings freely. */
  private pushPole(i:number,suffix:"L"|"R",tip:readonly number[]|undefined,c:Track,skis:pc.Mat4[],dt:number) {
    const was=this.stuck[i]??{tip:new V(),share:0,out:0},ease=1-Math.exp(-dt*STUCK_RATE);
    const share=tip?(this.stuck[i]?was.share+(1-was.share)*ease:1):was.share*(1-ease);
    if(tip)was.tip.set(tip[0],tip[1],tip[2]);
    else was.tip.y=Math.max(was.tip.y,terrainHeight(was.tip.x,was.tip.z,c)+POLE_ROOM);
    was.share=share>.98&&tip?1:share<.02?0:share;this.stuck[i]=was;
    if(was.share<1)this.holdPole(i,suffix,c,skis,dt);
    else{this.armMoves[i]=[0,0];this.poleMoves[i]=[0,POLE_SPLAY];}
    if(was.share===0){was.out=0;return;}
    const {free,grasp,finish}=this.armHolds[i],loose=free();
    const body=poleObstacles(this.bones,suffix).filter(o=>o.name!=="upperArm"+suffix&&o.name!=="foreArm"+suffix);
    const room=(out:number)=>{
      const {arm,pole}=grasp(was.tip,out,was.share,loose);
      return Math.min(arm,poleClearance(pole,[...body,...poleObstacles(this.bones,suffix,true)],skis,this.equipment).gap-.002,tip?Infinity:poleHeight(pole,c));
    };
    let out=was.out*(1-ease),left=room(out);
    const from=out;
    for(let k=1;left<0&&k<=24;k++)for(const next of [from+.0125*k,from-.0125*k]) {
      const r=room(next);
      if(r>left){left=r;out=next;}
      if(left>=0)break;
    }
    room(out);was.out=out;finish();
    if(!tip) {
      const [x,y,z]=this.poleTips()[i];
      was.tip.set(x,Math.max(y,terrainHeight(x,z,c)+POLE_ROOM),z);
    }
  }
  /** Keep the arm out of the body, and the pole out of the body, the skis and
   * the snow. Both fade back to the mechanics where there is room, and move
   * away little by little where there is little; where there is none, they take
   * the clear position closest to that of the previous frame. */
  private holdPole(i:number,suffix:"L"|"R",c:Track,skis:pc.Mat4[],dt:number) {
    type Hold=[number,number,number,number];
    const lowest=[0,0,this.equipment.id==="SL"?POLE_LOW.slalom:POLE_LOW.speed,POLE_IN];
    const side=i===0?-1:1,{place,finish}=this.armHolds[i],hold=this.poleHolds[i];
    const own=(name:string)=>name==="upperArm"+suffix||name==="foreArm"+suffix;
    const body=poleObstacles(this.bones,suffix).filter(o=>!own(o.name));
    const armRoom=(x:readonly number[])=>place(x[0],x[1]);
    const shoulder=this.bones["upperarm01."+suffix].getPosition().clone(),ahead=this.root.forward.clone().mulScalar(-1);
    // The poles run under the arms, unless nothing else is left.
    let anyhow=false;
    // Below `floor` the value no longer matters and the rest is not worked out.
    const poleRoom=(x:readonly number[],floor=-Infinity)=>{
      const {grip,turn,depth}=hold([x[2],x[3]]),points=shaftPoints(this.equipment.id,grip,turn,side);
      const around=[...body,...poleObstacles(this.bones,suffix,true)];
      let left=anyhow?Infinity:underArm(points,shoulder,ahead)-POLE_ROOM;
      if(left>floor)left=Math.min(left,poleClearance(points,around,skis,this.equipment).gap-POLE_ROOM);
      return left>floor?Math.min(left,poleHeight(points,c)+depth-POLE_ROOM):left;
    };
    // An arm may come closer to the body than a pole.
    const room=(x:readonly number[],floor=-Infinity)=>{const arm=3*armRoom(x);return arm<0||arm<=floor?arm:Math.min(arm,poleRoom(x,floor));};
    const was:Hold=[...this.armMoves[i],...this.poleMoves[i]],fade=Math.exp(-dt*RELIEF_FADE);
    const home:Hold=[0,0,0,POLE_SPLAY];
    let x=was.map((v,k)=>{const d=(v-home[k])*fade;return Math.abs(d)<.004?home[k]:home[k]+d;}) as Hold,left=room(x);
    if(left<POLE_EASE) {
      const stay=room(was);
      if(stay>=left){x=[...was];left=stay;}
      // The pole first, then the arm if that leaves too little.
      for(const k of [2,3,0,1]) {
        if(k<2&&left>.5*POLE_EASE)break;
        const step=HOLD_RATES[k]*dt*clamp(1-left/POLE_EASE,0,1),from=x[k];
        for(const way of [1,-1]) {
          const t=[...x] as Hold;t[k]=clamp(from+way*step,Math.min(from,lowest[k]),Math.max(from,HOLD_MAX[k]));
          const got=room(t,left);
          if(got>left+1e-4){x=t;left=got;}
        }
      }
    }
    if(left<0) {
      // The smallest move, of arm and pole together, that clears them.
      const from=x;
      for(const size of HOLD_STEPS) {
        for(const way of HOLD_WAYS) {
          const t=from.map((v,k)=>clamp(v+way[k]*size,Math.min(v,lowest[k]),Math.max(v,HOLD_MAX[k]))) as Hold,got=room(t,left);
          if(got>left){x=t;left=got;}
        }
        if(left>=0)break;
      }
    }
    if(left<0) {
      const from=x,near=(a:number,b:number)=>(t:readonly number[])=>Math.hypot(t[0]-a,t[1]-b);
      let best=x,bestRoom=left;
      const search=(arms:readonly (readonly [number,number])[],poles:readonly (readonly [number,number])[])=>{
        const arm=near(from[0],from[1]),pole=near(from[2],from[3]),turns=[...poles].sort((a,b)=>pole(a)-pole(b));
        for(const a of [...arms].sort((p,q)=>arm(p)-arm(q))) {
          if(armRoom(a)<0)continue;
          for(const p of turns) {
            const t:Hold=[a[0],a[1],p[0],p[1]],got=poleRoom(t,bestRoom);
            if(got>bestRoom){best=t;bestRoom=got;}
            if(got>=0)return true;
          }
        }
        return false;
      };
      const here:[number,number][]=[[from[0],from[1]]];
      if(!search(here,POLE_MOVES)&&!search(here,POLE_LOWER)&&!search(POLE_ARMS,POLE_MOVES)&&!search(POLE_ARMS,POLE_LOWER)) {
        // Rather over the shoulder or far out than through the body.
        anyhow=true;bestRoom=room(best);search(ARM_MOVES,[...POLE_MOVES,...POLE_REACHES]);
      }
      x=best;
      if(bestRoom>=0) {
        let lo=0,hi=1;
        const mix=(t:number)=>from.map((v,k)=>lerp(v,best[k],t)) as Hold;
        for(let k=0;k<6;k++){const mid=.5*(lo+hi);if(room(mix(mid))>=0)hi=mid;else lo=mid;}
        x=mix(hi);
      }
    }
    // The hand turns with its pole, which has just moved: a little more room.
    const {hand}=hold([x[2],x[3]]);
    for(let k=0;k<6&&place(x[0],x[1],hand)<0;k++)x=[x[0],x[1]+.015,x[2],x[3]];
    this.armMoves[i]=[x[0],x[1]];this.poleMoves[i]=[x[2],x[3]];
    place(x[0],x[1]);finish();
  }
  /** After a fall the poles stay in the hands and drop to the snow beside the
   * body: the lowest clear direction, near that of the previous frame. */
  private layPole(i:number,suffix:"L"|"R",c:Track,skis:pc.Mat4[],dt:number) {
    const side=i===0?-1:1,hold=this.poleHolds[i],obstacles=poleObstacles(this.bones,suffix);
    // The hand turns with the pole and must not sink in either.
    const wrist=this.bones["wrist."+suffix],w=wrist.getPosition().clone(),r=SEGMENT_RADIUS.hand+.002;
    const fingers=wrist.getRotation().clone().invert().transformVector(diff(this.bones["finger3-2."+suffix].getPosition(),w));
    const near=obstacles.filter(o=>/^(trunk|head|thigh)/.test(o.name));
    const room=(up:pc.Vec3)=>{
      const {hand,grip,turn}=hold([0,0],up),points=shaftPoints(this.equipment.id,grip,turn,side),tip=hand.transformVector(fingers).add(w);
      return Math.min(poleClearance(points,obstacles,skis,this.equipment).gap-POLE_ROOM,poleHeight(points,c)-POLE_ROOM,
        ...[.25,.5,.75,1].map(t=>{const p=new V().lerp(w,tip,t);return p.y-terrainHeight(p.x,p.z,c)-r;}),
        ...near.map(o=>segmentDistance(w,tip,o.a,o.b)-o.r-r));
    };
    const was=this.poleRests[i]??this.poles[i].getRotation().transformVector(new V(0,1,0));
    const {grip}=hold([0,0],was),heading=Math.atan2(-was.z,-was.x),tries:{cost:number;up:pc.Vec3}[]=[];
    for(let k=-12;k<12;k++) {
      const a=heading+k*Math.PI/12,flat=onSnow(grip,new V(.1*Math.cos(a),-.995,.1*Math.sin(a)),POLE_LENGTH,.01,c),low=Math.asin(clamp(flat.y,-1,1));
      for(const rise of POLE_RISES) {
        const pitch=Math.min(1.4,low+rise);
        tries.push({cost:Math.abs(k)*Math.PI/12+2*rise,up:new V(-Math.cos(a)*Math.cos(pitch),-Math.sin(pitch),-Math.sin(a)*Math.cos(pitch))});
      }
    }
    let best=was,bestRoom=room(was);
    for(const {up} of tries.sort((a,b)=>a.cost-b.cost)) {
      const got=room(up);
      if(got>=0||got>bestRoom){best=up;bestRoom=got;}
      if(got>=0)break;
    }
    // It swings there in a few frames, unless something is in the way.
    const angle=Math.acos(clamp(was.dot(best),-1,1)),step=POLE_SWING*dt;
    if(angle>step){const part=new V().lerp(was,best,step/angle).normalize();if(room(part)>=0)best=part;}
    this.poleRests[i]=best;
    this.armHolds[i].finish();
  }
  destroy(){
    this.root.destroy();this.suit.destroy();this.numberedFabric?.destroy();this.skiMaterial.destroy();
    this.ghostMaterials.forEach(m=>m.destroy());
  }
}
