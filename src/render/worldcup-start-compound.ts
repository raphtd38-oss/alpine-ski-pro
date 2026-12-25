/**
 * Original 3D broadcast start house, inspired by FIS alpine start area guidance.
 * Only visual scenery: does NOT touch the real 120Hz timing wand or ski physics.
 * No official sponsor artwork or real FIS-homologation claims.
 */
import * as pc from "playcanvas";
import type {Course,Quality} from "../game/types";
import {terrainHeight,EQUIPMENT} from "../game/course";
import {material,shape,meshEntity,beam} from "./geometry";
import {ALPINE_START_GATE,fromStartFrame,startHeading} from "../game/start-gate";
import {warmUp,FILM_BEFORE_START} from "./start-warm-up";
import {physioPass,staffTVClip,START_STAFF,type HumanTVClip} from "./start-human-actors";
import type {People,Person} from "./people/people";
import {Racer, bibPlace} from "./racer/racer";
import {stageOf} from "./racer/body";
import type {Frame} from "../game/types";
import {buildStartHouse,type StartHouse} from "./start-house";
import {StartObjects} from "./start-objects";


const CAMERA_OCCLUDER=/sidewall|facade panel|doorway vertical jamb|entrance lintel|interior lip of competition doorway|flat navy roof|roof fascia|roof green perimeter|outer corner pipe|event plaque|start lane header|Queue accreditation panel|protective case|compact LED|Roof-mounted television camera|Roof camera|remote television camera|Waiting athlete/i;
export const START_HOUSE_DIMENSIONS=Object.freeze({
  halfWidth:4.05,backZ:-1.12,frontZ:3.33,eaveHeight:3.18,ridgeHeight:3.26,
});
const FURNITURE_RANGE=70;
/** Holes of the poles of the racer who waits: aside, ahead of his boots, and in the snow (m). */
const WAITING_POLE={aside:.40,ahead:.42,deep:.04} as const;
interface Board {canvas:HTMLCanvasElement;texture:pc.Texture}
/** Somebody of the staff, and the cue they follow. */
interface Worker {person:Person;job:typeof START_STAFF[number];clip:HumanTVClip}
export class WorldCupStartCompound {
  readonly root=new pc.Entity("Cortina-style compact start-box · 8.10m × 4.45m");
  readonly materials:pc.StandardMaterial[]=[];
  readonly textures:pc.Texture[]=[];
  readonly wand:pc.Entity;
  readonly boards:Board[];
  /** Building and people outside (start-house.ts), and what is modelled in it (start-objects.ts). */
  private readonly house:StartHouse;
  private readonly objects:StartObjects|null;
  private readonly workers:Worker[]=[];
  private physio?:Person;
  readonly staticSkierModels:pc.Entity[]=[];
  private anim=0;
  private waiting?: {athlete:Racer; frame:Frame; tips:[number,number,number][]; course:number};
  waitingSkiClearances() { return this.waiting?.athlete.skiClearances(this.course)??[]; }
  private lastClock="";
  readonly stats={widthM:8.1,depthM:4.45,waitingRacers:0,
    coaches:0,officials:0,liveClocks:0,animatedRacers:0,
    animatedCoaches:0,waitingBeat:"stand",coachCue:"observe",
    realCoaches:0,realOfficials:0,staticSkierModels:0,
    staffMocapClips:0,coachClip:"Idle",winterOutfits:0};
  constructor(
    readonly app:pc.Application,parent:pc.Entity,
    readonly course:Course,readonly quality:Quality,
    readonly racerAsset:pc.Asset|null,
    private readonly folk:People|null=null,
    readonly userSkierAsset:pc.Asset|null=null,
    objects:pc.Asset|null=null,
  ){
    parent.addChild(this.root);
    // Authored in the start frame: the house faces down the start axis.
    this.root.setLocalEulerAngles(0,startHeading(course.id)*pc.math.RAD_TO_DEG,0);
    this.objects=objects&&new StartObjects(app,objects,racerAsset);
    this.house=buildStartHouse(app,this.root,course,quality,START_HOUSE_DIMENSIONS,
      (x,z)=>this.h(x,z),folk,this.objects);
    this.materials.push(...this.house.materials);
    this.textures.push(...this.house.textures);
    this.boards=this.house.boards;
    this.stats.liveClocks=this.boards.length;
    this.staff();
    this.wand=this.makeWand();
    this.materials.push(...this.objects?.materials??[]);this.objects?.close();
    this.cameraOccluders=this.root.children.filter(c=>CAMERA_OCCLUDER.test(c.name)) as pc.Entity[];
  }
  /** Parts of the cabin between a chase camera inside it and the piste:
   * front facade, doorway frame, roof, sidewalls, what hangs on them and
   * the racer waiting next to the lens. */
  readonly cameraOccluders:pc.Entity[];
  private cameraInside=false;
  /** Hides those parts while the player's chase camera stands inside the
   * cabin, so the start shows the racer and the piste instead of two
   * navy panels filling the screen (docs/JOUABILITE_V1.md). */
  setCameraInside(inside:boolean){
    if(inside===this.cameraInside) return;
    this.cameraInside=inside;
    for(const e of this.cameraOccluders) e.enabled=!inside;
  }
  /** Nobody sees what stands in the house from further than this (m). */
  setCameraDistance(metres:number){
    const inside=this.house.furniture;
    if(inside) inside.enabled=metres<FURNITURE_RANGE;
  }
  /** For a camera near the cabin: whether a point is under its roof. */
  roof(eye:pc.Vec3){
    if(Math.hypot(eye.x,eye.z)>30) return undefined;
    const h=startHeading(this.course.id),cos=Math.cos(h),sin=Math.sin(h),{halfWidth:w,backZ:a,frontZ:b,ridgeHeight}=START_HOUSE_DIMENSIONS;
    const top=ridgeHeight+Math.max(...[-w,0,w].flatMap(x=>[a,0,b].map(z=>this.h(x,z))));
    return (x:number,y:number,z:number)=>{
      const along=x*sin+z*cos;
      return y<top&&along>a&&along<b&&Math.abs(x*cos-z*sin)<w;
    };
  }
  /** Snow height under a point of the start frame (lateral x, along z). */
  private h(x:number,z:number){
    return terrainHeight(...fromStartFrame(this.course.id,x,z),this.course);
  }
  private mat(name:string,hex:string,metal=0,gloss=.3){
    const m=material(name,hex,metal,gloss);this.materials.push(m);return m;
  }
  private box(name:string,x:number,y:number,z:number,
    w:number,h:number,d:number,mat:pc.Material,parent=this.root){
    return shape(parent,"box",name,[x,y,z],[w,h,d],mat);
  }
  private rod(name:string,a:pc.Vec3,b:pc.Vec3,r:number,mat:pc.Material){
    return beam(this.root,a,b,r,mat,name);
  }

  /** The racer who waits, and the people who work around the portillon. */
  private staff(){
    this.racer(.38,.47,41,12);
    if (import.meta.env.DEV && this.userSkierAsset)
      this.userSuppliedSkier(-1.25,-.56);
    const folk=this.folk;
    if(!folk)return;
    const place=(x:number,z:number,facing:number)=>{
      const [wx,wz]=fromStartFrame(this.course.id,x,z);
      return {x:wx,y:this.h(x,z),z:wz,yaw:facing*pc.math.DEG_TO_RAD+startHeading(this.course.id)};
    };
    START_STAFF.forEach((job,k)=>{
      const person=folk.add(job.who,place(job.x,job.z,job.facing),{watch:.6},.13+k*.21);
      if(!person)return;
      this.workers.push({person,job,clip:"Idle"});
      this.stats.staffMocapClips+=person.gestures;this.stats.winterOutfits++;
      if(job.role==="coach")this.stats.coaches++,this.stats.realCoaches++;
      else this.stats.officials++,this.stats.realOfficials++;
    });
    this.physio=folk.add("physio",place(0,0,90),{watch:0},0)??undefined;
    if(this.physio)this.physio.shown=false,this.stats.staffMocapClips+=this.physio.gestures,this.stats.winterOutfits++;
  }
  /** Where somebody of the staff is now, for the checks of the television shots. */
  worker(who:string){
    const person=who==="physio"?this.physio:this.workers.find(w=>w.job.who===who)?.person;
    return person&&this.folk?{who,visible:person.shown,place:new pc.Vec3(person.x,person.y,person.z),head:this.folk.headOf(person),gesture:person.gesture}:null;
  }

  /** The actual owner-supplied AssetSmith statue is a phototextured,
   * UNSKINNED GLB. Do not invent a skeleton or promise human bending.
   * The separate existing 25-bone queue skier does the moving warm-up. */
  private userSuppliedSkier(x:number,z:number){
    if(!this.userSkierAsset)return;
    const parent=new pc.Entity("OWNER AssetSmith static human skier (no skeleton)");
    parent.setPosition(x,this.h(x,z),z);
    parent.setLocalEulerAngles(0,22,0);
    this.root.addChild(parent);
    const model=(this.userSkierAsset.resource as pc.ContainerResource)
      .instantiateRenderEntity();
    parent.addChild(model);
    for(const c of model.findComponents("render"))
      (c as pc.RenderComponent).castShadows=this.quality!=="low";
    this.staticSkierModels.push(parent);
    this.stats.staticSkierModels++;
    this.stats.waitingRacers++;
  }

  private racer(x:number,z:number,num:number,yaw:number){
    if(!this.racerAsset)return;
    const athlete=new Racer(this.app,this.racerAsset,EQUIPMENT[this.course.id],{bib:num,place:bibPlace(this.course),other:true});
    athlete.root.reparent(this.root);
    athlete.root.name="Waiting athlete number "+num;
    // Racer.update places its root in world space.
    const [wx,wz]=fromStartFrame(this.course.id,x,z);
    const frame:Frame={x:wx,z:wz,t:0,heading:yaw*Math.PI/180+startHeading(this.course.id),
      height:0,edge:0,tuck:0,fallen:0};
    // His poles stand in the snow on either side of him, a little ahead.
    const stage=stageOf(frame,this.course),tips=[-1,1].map(s=>{
      const [px,,pz]=stage.toWorld([s*WAITING_POLE.aside,0,WAITING_POLE.ahead]);
      return [px,terrainHeight(px,pz,this.course)-WAITING_POLE.deep,pz] as [number,number,number];
    });
    // He looks through the open front, over the racer in the gate.
    this.waiting={athlete,frame,tips,course:Math.atan2(-x,ALPINE_START_GATE.z-z)-yaw*Math.PI/180};
    this.warm(undefined,0);
    this.root.once("destroy",()=>athlete.destroy());
    this.stats.waitingRacers++;
  }

  /** The next racer warms up: at the same moment of the film, the same gesture. */
  private warm(startPhase:number|undefined,dt:number){
    if(!this.waiting)return;
    const {athlete,frame,tips,course}=this.waiting;
    const seconds=startPhase!==undefined&&startPhase>=-FILM_BEFORE_START?startPhase+FILM_BEFORE_START:this.anim;
    const {beat,athlete:sample,yaw}=warmUp(seconds,EQUIPMENT[this.course.id],tips,course);
    frame.t=seconds;frame.athlete=sample;
    frame.skiYawLeft=frame.heading+yaw[0];frame.skiYawRight=frame.heading+yaw[1];
    athlete.update(frame,this.course,dt);
    this.stats.waitingBeat=beat;
  }
  /** The gate, and the hinge that carries its wand: the measures are those of the physics. */
  private makeWand(){
    const g=ALPINE_START_GATE,snow=this.h(g.postX,g.z),shadows=this.quality!=="low";
    const hinge=new pc.Entity("FIS single start wand hinge");
    hinge.setLocalPosition(g.postX,snow+g.height,g.z);this.root.addChild(hinge);
    if(this.objects){
      this.objects.put(this.root,"gate","Start gate and its timing contacts",[g.postX,snow,g.z],shadows);
      this.objects.put(hinge,"wand","Start wand",[0,0,0],shadows);
    }else{
      // Without the file of the start house, the wand the racer opens is still shown.
      const steel=this.mat("Start gate steel","#8da5b1",.75,.62);
      this.rod("Start gate post",new pc.Vec3(g.postX+.09,snow,g.z),new pc.Vec3(g.postX+.09,snow+g.height+.06,g.z),.02,steel);
      beam(hinge,new pc.Vec3(.09,0,0),new pc.Vec3(-g.wandLength,0,0),.008,steel,"Start wand");
    }
    return hinge;
  }
  update(startPhase:number|undefined,elapsed:number,dt:number){
    const phase=startPhase??-4;
    const clock=phase< -10?"READY":phase<0?
      "T - "+Math.max(0,Math.ceil(-phase)):
      "+ "+Math.max(0,elapsed).toFixed(2);
    const state=phase<0?"START READY":phase<1.5?"GO  /  COURSE":"RACING";
    const id=clock+"|"+state;
    if(id!==this.lastClock){
      this.lastClock=id;
      for(const board of this.boards){
        const ctx=board.canvas.getContext("2d")!;
        ctx.fillStyle="#051b2d";ctx.fillRect(0,0,1024,256);
        ctx.textAlign="center";
        ctx.fillStyle="#86dff3";ctx.font="bold 28px Arial";
        ctx.fillText("ALPINE SKI PRO  /  TIMING SYSTEM A+B",512,37);
        ctx.fillStyle="#ed6745";ctx.fillRect(80,53,864,6);
        ctx.fillStyle=phase<0?"#ffda82":"#f1fcff";
        ctx.font="bold 119px monospace";
        ctx.fillText(clock,512,177);
        ctx.fillStyle="#c3d8e0";ctx.font="bold 25px Arial";
        ctx.fillText(state+"      NEXT BIB: 41",512,225);
        board.texture.upload();
      }
    }
    this.anim+=Math.max(0,Math.min(.07,dt));
    this.house.update(Math.max(0,Math.min(.07,dt)));
    this.stats.coachCue="observe";
    let animatedRacers=0,animatedCoaches=0;
    if(this.waiting){this.warm(startPhase,dt);animatedRacers++;}
    this.direct(startPhase);
    animatedCoaches=this.workers.filter(w=>w.job.role==="coach").length;
    this.stats.animatedRacers=animatedRacers;
    this.stats.animatedCoaches=animatedCoaches;
  }
  /** Each one plays the gesture of the moment, recorded from a person. */
  private direct(startPhase:number|undefined){
    const folk=this.folk;
    if(!folk)return;
    for(const w of this.workers){
      const clip=staffTVClip(w.job.role,w.job.performer,startPhase),gesture=w.job.clips[clip];
      if(gesture&&w.person.play(gesture,folk.now))w.clip=clip,folk.touch();
      if(w.job.who!=="coach")continue;
      this.stats.coachClip=w.clip;
      this.stats.coachCue=w.clip==="Cheer"?"encourage":w.clip==="Wave"?"signal":"observe";
    }
    const pass=physioPass(startPhase),walk=folk.walk("physio"),physio=this.physio;
    if(!physio||!walk)return;
    if(pass){
      const [x,z]=fromStartFrame(this.course.id,pass.x,pass.z);
      physio.move({x,y:this.h(pass.x,pass.z),z,yaw:Math.PI/2+startHeading(this.course.id)});
      physio.lead("walk",pass.walked/walk.stride*walk.rows,folk.now);
    }
    if(pass||physio.shown)folk.touch();
    physio.shown=!!pass;
  }
}
