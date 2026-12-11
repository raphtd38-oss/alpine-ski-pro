import * as pc from "playcanvas";
import { Athlete, RACER_URL } from "./render/athlete";
import { color, material, meshEntity, shape, rng } from "./render/geometry";
import { FixedClock } from "./game/physics";
import { Input } from "./game/input";
import { skiTelemetry } from "./game/ski-telemetry";
import { SlalomRun } from "./game/slalom/session";
import { SlalomCompetition } from "./game/slalom/competition";
import { SL_EQUIPMENT, planaiHeight, planaiCenter, PLANAI_LENGTH, PLANAI_WIDTH, type Run } from "./game/slalom/planai";
import type { Frame } from "./game/types";

export async function bootSlalom() {
  const canvas=document.querySelector<HTMLCanvasElement>("#game")!;
  const ui=document.querySelector<HTMLElement>("#app")!;
  ui.innerHTML=`<section id="sl-hud" style="position:fixed;inset:0;pointer-events:none;color:white;font:16px Barlow,Arial,sans-serif">
  <header style="position:absolute;top:18px;left:20px;background:#071320e8;padding:14px 20px;border-left:4px solid #e34f4d">
  <b style="font-size:23px">ALPINE SKI PRO · SL</b><div>PLANAI · NIGHTRACE · BÊTA</div><small id="sl-run"></small></header>
  <div style="position:absolute;top:20px;right:20px;text-align:right;background:#071320e8;padding:14px 20px"><strong id="sl-time" style="font-size:34px">0.00</strong><div id="sl-gates"></div><div id="sl-speed"></div></div>
  <div id="sl-center" style="position:absolute;top:45%;left:50%;transform:translate(-50%,-50%);font-size:48px;font-weight:bold;text-shadow:0 2px 6px black;text-align:center"></div>
  <div style="position:absolute;bottom:18px;left:20px;right:20px;display:flex;gap:8px;align-items:center;flex-wrap:wrap;pointer-events:auto;background:#071320e8;padding:12px">
  <button id="sl-start" class="primary">DÉPART</button><button id="sl-restart" class="secondary">Recommencer</button><button id="sl-next" class="secondary" disabled>Manche 2</button><button id="sl-pause" class="secondary">Pause</button><button id="sl-camera" class="secondary">Caméra</button><a href="./" style="color:white;margin-left:10px">Retour Super-G</a>
  <span style="margin-left:auto">A/D ou ←/→ · S frein · W vitesse · manette</span></div></section>`;
  const el=<T extends HTMLElement=HTMLElement>(id:string)=>document.getElementById(id) as T;
  const quality=new URLSearchParams(location.search).get("quality");
  const low=quality==="low";
  const device=await pc.createGraphicsDevice(canvas,{deviceTypes:[pc.DEVICETYPE_WEBGL2],antialias:!low,alpha:false});
  const app=new pc.Application(canvas,{graphicsDevice:device});
  app.maxDeltaTime=.25; // match the fixed-step accumulator and SG renderer
  device.maxPixelRatio=low?.65:Math.min(window.devicePixelRatio,1);
  app.setCanvasFillMode(pc.FILLMODE_FILL_WINDOW);app.setCanvasResolution(pc.RESOLUTION_AUTO);
  app.scene.ambientLight=color("#526783");
  app.scene.fog.type=pc.FOG_LINEAR;app.scene.fog.color=color("#16283f");app.scene.fog.start=160;app.scene.fog.end=650;
  const camera=new pc.Entity("SL chase camera");
  camera.addComponent("camera",{clearColor:color("#101e32"),nearClip:.08,farClip:850,fov:66});
  app.root.addChild(camera);
  const moon=new pc.Entity("Cool night fill");
  moon.addComponent("light",{type:"directional",color:color("#c4d9ff"),intensity:1.35,castShadows:!low,shadowDistance:40,shadowResolution:1024});
  moon.setEulerAngles(48,25,0);app.root.addChild(moon);
  window.addEventListener("resize",()=>app.resizeCanvas());app.resizeCanvas();

  // Original classic skinned rig has independently sized procedural skis
  // and straight poles. The SG seamless GLB embeds 212 cm skis: deliberately
  // do not present that as authentic SL equipment.
  const asset=new pc.Asset("SL development athlete","container",{url:import.meta.env.BASE_URL+RACER_URL});
  await new Promise<void>((resolve,reject)=>{asset.ready(()=>resolve());asset.once("error",reject);app.assets.add(asset);app.assets.load(asset);});
  const athlete=new Athlete(app,asset,SL_EQUIPMENT);
  athlete.paint("#c12244");
  const snow=material("Planai packed race snow","#d2e0ef",.05,.62);
  // Reuse existing licensed snow maps. Missing optional assets cannot prevent
  // the prototype from starting. Texture coordinates are in world metres.
  for(const [key,kind] of [["snow-diffuse","diffuse"],["snow-normal","normal"]] as const){
    if(low&&kind==="normal")continue;
    const map=new pc.Asset("SL "+key,"texture",{url:import.meta.env.BASE_URL+"assets/alpine/"+key+".jpg"});
    map.ready(()=>{
      const tex=map.resource as pc.Texture;tex.addressU=tex.addressV=pc.ADDRESS_REPEAT;tex.anisotropy=4;
      if(kind==="diffuse")snow.diffuseMap=tex;else{snow.normalMap=tex;snow.bumpiness=.24;}
      snow.update();
    });
    map.once("error",()=>{});app.assets.add(map);app.assets.load(map);
  }
  const red=material("SL red","#ed2246",.1,.5),blue=material("SL blue","#195df2",.1,.5);
  const dark=material("Night pylon","#354b62",.3,.35),pine=material("Spruce","#122f30");
  const wood=material("Trunk","#40352b"),net=material("Safety fence","#c83949");
  const stand=material("Stadium steel","#61758c",.35,.4);
  const crowdMaterials=["#d64b38","#415d92","#e6bd4b","#c9d8e6","#316d61"].map((c,i)=>material("Spectator jacket "+i,c));
  const netCanvas=document.createElement("canvas");netCanvas.width=netCanvas.height=64;
  const nc=netCanvas.getContext("2d")!;nc.clearRect(0,0,64,64);nc.strokeStyle="#f0485e";nc.lineWidth=5;
  nc.beginPath();nc.moveTo(0,0);nc.lineTo(64,64);nc.moveTo(64,0);nc.lineTo(0,64);nc.stroke();
  const netTexture=new pc.Texture(device,{name:"SL woven safety net",mipmaps:true});netTexture.setSource(netCanvas);
  netTexture.addressU=netTexture.addressV=pc.ADDRESS_REPEAT;
  net.diffuseMap=netTexture;net.opacityMap=netTexture;net.opacityMapChannel="a";net.alphaTest=.48;net.cull=pc.CULLFACE_NONE;net.update();
  const lamp=material("Floodlight face","#ffffff");lamp.emissive=color("#d9edff");lamp.emissiveIntensity=2;lamp.update();
  let world:pc.Entity|undefined,lights:pc.Entity[]=[],hinges:pc.Entity[]=[];
  let sectors:{z:number;root:pc.Entity}[]=[];
  let stadium:pc.Entity|undefined;
  let lastSector=-Infinity;
  let run=new SlalomRun(1),clock=new FixedClock(),competition=new SlalomCompetition(),first:number|null=null,paused=false,view=0,recorded=false;
  const build=()=>{
    world?.destroy();world=new pc.Entity("Independent Planai scene");app.root.addChild(world);
    const root=world,random=rng(125),h=(x:number,z:number)=>planaiHeight(x,z,run.run);
    sectors=[];lastSector=-Infinity;
    for(let i=0;i<Math.ceil(PLANAI_LENGTH/50);i++){
      const chunk=new pc.Entity("Planai scenery sector "+i);root.addChild(chunk);sectors.push({z:i*50+25,root:chunk});
    }
    const p:number[]=[],tri:number[]=[],uv:number[]=[],cols=49;
    for(let row=0;row<=300;row++){
      const z=-10+row*2;
      for(let col=0;col<cols;col++){
        const x=planaiCenter(z)+(col-(cols-1)/2)*1.5;
        p.push(x,h(x,z),z);uv.push(x*.45,z*.45);
        if(row<300&&col<cols-1){const a=row*cols+col;tri.push(a,a+cols,a+1,a+1,a+cols,a+cols+1);}
      }
    }
    meshEntity(device,root,"Continuous ice course",p,tri,snow,undefined,uv);
    hinges=[];
    run.gates.forEach(g=>[g.turning,g.outside].forEach(point=>{
      const pivot=new pc.Entity("SL hinged pole "+g.id);root.addChild(pivot);
      pivot.setPosition(point.x,h(point.x,point.z),point.z);
      shape(pivot,"cylinder","Flexible shaft",[0,.9,0],[.032,1.8,.032],g.color==="red"?red:blue);
      hinges.push(pivot);
    }));
    for(let z=0;z<PLANAI_LENGTH;z+=10){
      const sector=sectors[Math.floor(z/50)].root;
      for(const side of [-1,1]){
        const x=planaiCenter(z)+side*(PLANAI_WIDTH/2+1);
        shape(sector,"cylinder","Fence post",[x,h(x,z)+.65,z],[.09,1.3,.09],net);
        const xx=planaiCenter(z+10)+side*(PLANAI_WIDTH/2+1);
        const y=h(x,z),yy=h(xx,z+10);
        // Light mesh strip follows the slope instead of a wall across the track.
        meshEntity(device,sector,"Safety net segment",[x,y+.2,z,xx,yy+.2,z+10,x,y+1.25,z,xx,yy+1.25,z+10],[0,1,2,2,1,3],net,undefined,[0,0,45,0,0,5,45,5]);
        const tx=x+side*(4+random()*11),tz=z+random()*8,ty=h(tx,tz),height=6+random()*7;
        shape(sector,"cylinder","Spruce trunk",[tx,ty+height*.24,tz],[.23,height*.48,.23],wood);
        shape(sector,"cone","Spruce crown",[tx,ty+height*.65,tz],[height*.42,height*.76,height*.42],pine);
      }
    }
    lights=[];
    for(let i=0;i<11;i++){
      const z=8+i*49,side=i%2?1:-1,x=planaiCenter(z)+side*19,y=h(x,z);
      shape(root,"cylinder","Floodlight mast",[x,y+6,z],[.24,12,.24],dark);
      shape(root,"box","LED array",[x,y+12,z],[1.8,.65,.42],lamp);
      const light=new pc.Entity("Local race lighting");root.addChild(light);light.setPosition(x,y+11.8,z);
      light.addComponent("light",{type:"spot",color:color("#dbeaff"),intensity:3.2,range:55,innerConeAngle:30,outerConeAngle:57,castShadows:false});
      // PlayCanvas spot light points down its local -Y axis.
      light.setRotation(new pc.Quat().setFromDirections(new pc.Vec3(0,-1,0),new pc.Vec3(-side*19,-12,6).normalize()));
      lights.push(light);
    }
    for(const z of [4,PLANAI_LENGTH]){
      for(const side of [-1,1]){
        const x=side*7;shape(root,"box","Timing post",[x,h(x,z)+1.2,z],[.23,2.4,.23],red);
      }
      const pp:number[]=[];for(const x of [-7,7])for(const dz of [-.14,.14])pp.push(x,h(x,z+dz)+.025,z+dz);
      meshEntity(device,root,"Timing line",pp,[0,1,2,2,1,3],red);
    }
    // Start hut behind the initial boot position; racing corridor stays clear.
    const sy=h(0,0);
    for(const side of [-1,1])shape(root,"box","Start hut side",[side*2.15,sy+1.5,.4],[.18,3,4],stand);
    shape(root,"box","Start hut canopy",[0,sy+3.1,.4],[4.5,.22,4.2],dark);
    // Finish arch and two banks of stepped stands outside the safety envelope.
    const finish=PLANAI_LENGTH,fy=h(0,finish);
    stadium=new pc.Entity("Finish stadium");root.addChild(stadium);stadium.enabled=false;
    shape(stadium,"box","Finish arch beam",[0,fy+4,finish],[15,.7,.5],red);
    for(const side of [-1,1]){
      shape(stadium,"box","Finish arch support",[side*7.2,fy+2,finish],[.5,4,.5],red);
      for(let row=0;row<4;row++){
        const x=side*(20+row*1.35),z=finish-2,y=h(x,z)+.45+row*.65;
        shape(stadium,"box","Stadium seating tier",[x,y-.35,z],[1.3,.7,24],stand);
        for(let seat=0;seat<12;seat+=low?2:1){
          const zz=z-10+seat*1.8;
          const jacket=crowdMaterials[Math.floor(random()*crowdMaterials.length)];
          const body=shape(stadium,"capsule","Spectator jacket",[x,y+.48,zz],[.37,.78,.32],jacket);
          body.setLocalEulerAngles(0,side*90,0);
          shape(stadium,"sphere","Spectator hat",[x,y+.98,zz],[.22,.25,.22],dark);
        }
      }
    }
    for(const sector of sectors)sector.root.enabled=sector.z<150;
    for(const pivot of hinges)pivot.enabled=pivot.getPosition().z<150;
    for(const light of lights)light.enabled=light.getPosition().z<95;
    clock.reset();paused=false;recorded=false;athlete.resetCompetitionPose();
    el("sl-run").textContent="MANCHE "+run.run+" / 2 · "+run.gates.length+" portes";
    el<HTMLButtonElement>("sl-next").disabled=true;
  };
  const reset=(n:Run)=>{run=new SlalomRun(n);build();};
  const input=new Input();
  const start=()=>{run.start();paused=false;};
  el("sl-start").onclick=start;
  el("sl-restart").onclick=()=>{competition=new SlalomCompetition();if(run.run===1){first=null;}else if(first!==null){competition.record(1,{bib:1,status:"OK",time:first});competition.closeFirst();}reset(run.run);start();};
  el("sl-next").onclick=()=>{if(run.run===1&&run.result?.status==="OK"){first=run.result.time;competition.closeFirst();reset(2);start();}};
  el("sl-pause").onclick=()=>{paused=!paused;};
  el("sl-camera").onclick=()=>{view=(view+1)%5;};
  input.onAction=key=>{if(key==="KeyC")view=(view+1)%5;if(key==="Escape")paused=!paused;if(key==="Enter")start();};
  build();
  app.on("update",(dt:number)=>{
    const controls=input.sample();
    if(!paused)clock.advance(dt,()=>run.tick(controls));
    const s=run.state;
    const frame:Frame={...skiTelemetry(s),t:run.time,x:s.x,z:s.z,heading:s.heading,edge:s.edge,height:s.height,tuck:controls.tuck?1:0,fallen:s.fallen,
      flex:s.flex,load:s.load,skid:s.skid,pressure:s.pressure,chatter:s.chatter,poleImpact:s.poleImpact,poleImpactSide:s.poleImpactSide,crashCause:s.crashCause};
    athlete.update(frame,run.course,dt);
    // Cull distant scenery by station, not by race rules. Physics still ticks
    // all poles at 120 Hz, even when their meshes are outside the view.
    const sectorIndex=Math.floor(s.z/20);
    if(sectorIndex!==lastSector){
      lastSector=sectorIndex;
      for(const sector of sectors)sector.root.enabled=sector.z>s.z-70&&sector.z<s.z+150;
      for(const pivot of hinges){const z=pivot.getPosition().z;pivot.enabled=z>s.z-45&&z<s.z+150;}
      if(stadium)stadium.enabled=s.z>PLANAI_LENGTH-145;
      for(const light of lights)light.enabled=Math.abs(light.getPosition().z-s.z)<95;
    }
    for(let i=0;i<hinges.length;i++)if(hinges[i].enabled){const p=run.poles[i].hinge;hinges[i].setLocalEulerAngles(p.az*180/Math.PI,0,-p.ax*180/Math.PI);}
    const y=planaiHeight(s.x,s.z,run.run);
    const station=Math.min(PLANAI_LENGTH,s.z+16);
    const ahead=planaiHeight(planaiCenter(station),station,run.run);
    const pos=view===0?new pc.Vec3(s.x,y+3.4,s.z-7.5):
      view===1?new pc.Vec3(s.x,y+1.62,s.z+.32):
      view===2?new pc.Vec3(s.x+8,y+2.7,s.z-1):
      view===3?new pc.Vec3(s.x+.42,y+.5,s.z-.65):
      new pc.Vec3(planaiCenter(s.z)+13,y+6,s.z+9);
    pos.y=Math.max(pos.y,planaiHeight(pos.x,pos.z,run.run)+.25);
    camera.setPosition(pos);
    if(view===2||view===4)camera.lookAt(s.x,y+.85,s.z+1);
    else camera.lookAt(planaiCenter(station),ahead+.9,station);
    el("sl-time").textContent=(run.result?.time??run.time).toFixed(2)+" s";
    el("sl-gates").textContent=run.passed+" / "+run.gates.length+" portes · "+run.missed+" fautes";
    el("sl-speed").textContent=Math.round(Math.hypot(s.vx,s.vz)*3.6)+" km/h";
    const center=el("sl-center");
    center.textContent=paused?"PAUSE":run.phase==="ready"?"PRÊT":run.phase==="countdown"?String(Math.ceil(run.countdown)):"";
    if(run.result){
      const res=run.result;
      if(!recorded){recorded=true;competition.record(run.run,{bib:1,status:res.status,time:res.time});}
      center.textContent=res.status==="OK"?"MANCHE VALIDÉE":res.status==="DNF"?"ABANDON":"DISQUALIFIÉ";
      if(run.run===1&&res.status==="OK")el<HTMLButtonElement>("sl-next").disabled=false;
      if(run.run===2&&first!==null&&res.status==="OK")center.textContent+=" · "+competition.standings()[0]?.total.toFixed(2)+" s";
    }
  });
  document.getElementById("loading")?.remove();
  app.start();
}
