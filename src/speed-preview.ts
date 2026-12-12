import * as pc from "playcanvas";
import { Athlete, RACER_URL } from "./render/athlete";
import { color, material, meshEntity, shape, rng } from "./render/geometry";
import { FixedClock } from "./game/physics";
import { Input } from "./game/input";
import { skiTelemetry } from "./game/ski-telemetry";
import { SpeedRun,saveSpeedRecord } from "./game/speed/session";
import { SlalomCompetition } from "./game/slalom/competition";
import { SPEED_EQUIPMENT,SPEED_PROFILES,speedCenter,speedHeight,speedSector,type SpeedMode,type Heat } from "./game/speed/courses";
import type { Frame } from "./game/types";

export async function bootSpeed(mode:SpeedMode) {
  const profile=SPEED_PROFILES[mode],length=profile.length,width=profile.width;
  const equipment=SPEED_EQUIPMENT[mode];
  const center=(z:number)=>speedCenter(mode,z),height=(x:number,z:number)=>speedHeight(mode,x,z);
  const gs=mode==="GS";
  const canvas=document.querySelector<HTMLCanvasElement>("#game")!;
  const ui=document.querySelector<HTMLElement>("#app")!;
  ui.innerHTML=`<section id="sl-hud" style="position:fixed;inset:0;pointer-events:none;color:white;font:16px Barlow,Arial,sans-serif">
  <header style="position:absolute;top:18px;left:20px;background:#071320e8;padding:14px 20px;border-left:4px solid #e34f4d">
  <b style="font-size:23px">ALPINE SKI PRO · ${mode}</b><div>${profile.title.toUpperCase()} · ${profile.venue.toUpperCase()} · BÊTA</div><small id="sl-run"></small></header>
  <div style="position:absolute;top:20px;right:20px;text-align:right;background:#071320e8;padding:14px 20px"><strong id="sl-time" style="font-size:34px">0.00</strong><div id="sl-gates"></div><div id="sl-speed"></div><small id="speed-sector"></small><div id="speed-record"></div></div>
  <div id="sl-center" style="position:absolute;top:45%;left:50%;transform:translate(-50%,-50%);font-size:48px;font-weight:bold;text-shadow:0 2px 6px black;text-align:center"></div>
  <div style="position:absolute;bottom:18px;left:20px;right:20px;display:flex;gap:8px;align-items:center;flex-wrap:wrap;pointer-events:auto;background:#071320e8;padding:12px">
  <button id="sl-start" class="primary">DÉPART</button><button id="sl-restart" class="secondary">Recommencer</button><button id="sl-next" class="secondary" disabled>Manche 2</button><button id="sl-pause" class="secondary">Pause</button><button id="sl-camera" class="secondary">Caméra</button><a href="./" style="color:white;margin-left:10px">Retour menu</a>
  <span style="margin-left:auto">A/D ou ←/→ · S frein · W vitesse · manette</span></div></section>`;
  const el=<T extends HTMLElement=HTMLElement>(id:string)=>document.getElementById(id) as T;
  const quality=new URLSearchParams(location.search).get("quality");
  const low=quality==="low";
  const device=await pc.createGraphicsDevice(canvas,{deviceTypes:[pc.DEVICETYPE_WEBGL2],antialias:!low,alpha:false});
  const app=new pc.Application(canvas,{graphicsDevice:device});
  app.maxDeltaTime=.25; // match the fixed-step accumulator and SG renderer
  device.maxPixelRatio=low?.65:Math.min(window.devicePixelRatio,1);
  app.setCanvasFillMode(pc.FILLMODE_FILL_WINDOW);app.setCanvasResolution(pc.RESOLUTION_AUTO);
  app.scene.ambientLight=color("#acbed4");
  app.scene.fog.type=pc.FOG_LINEAR;app.scene.fog.color=color("#a5c3de");app.scene.fog.start=340;app.scene.fog.end=1100;
  const camera=new pc.Entity("Alpine chase camera");
  camera.addComponent("camera",{clearColor:color("#a5c3de"),nearClip:.08,farClip:1500,fov:66});
  app.root.addChild(camera);
  const moon=new pc.Entity("Mountain sunlight");
  moon.addComponent("light",{type:"directional",color:color("#fff0cf"),intensity:1.7,castShadows:!low,shadowDistance:40,shadowResolution:1024});
  moon.setEulerAngles(48,25,0);app.root.addChild(moon);
  window.addEventListener("resize",()=>app.resizeCanvas());app.resizeCanvas();

  // The classic rig supports independent ski lengths. The embedded SG
  // ski meshes are not suitable for either of these disciplines.
  const asset=new pc.Asset("Speed development athlete","container",{url:import.meta.env.BASE_URL+RACER_URL});
  await new Promise<void>((resolve,reject)=>{asset.ready(()=>resolve());asset.once("error",reject);app.assets.add(asset);app.assets.load(asset);});
  const athlete=new Athlete(app,asset,equipment);
  athlete.paint("#c12244");
  const snow=material("Speed packed race snow","#d2e0ef",.05,.62);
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
  const netTexture=new pc.Texture(device,{name:"Woven safety net",mipmaps:true});netTexture.setSource(netCanvas);
  netTexture.addressU=netTexture.addressV=pc.ADDRESS_REPEAT;
  net.diffuseMap=netTexture;net.opacityMap=netTexture;net.opacityMapChannel="a";net.alphaTest=.48;net.cull=pc.CULLFACE_NONE;net.update();
  const lamp=material("Floodlight face","#ffffff");lamp.emissive=color("#d9edff");lamp.emissiveIntensity=2;lamp.update();
  let world:pc.Entity|undefined,lights:pc.Entity[]=[],hinges:pc.Entity[]=[];
  let sectors:{z:number;root:pc.Entity}[]=[];
  let stadium:pc.Entity|undefined;
  let lastSector=-Infinity;
  let smoothedCamera:pc.Vec3|null=null,smoothedLook:pc.Vec3|null=null;
  let run=new SpeedRun(mode,1),clock=new FixedClock(),competition=new SlalomCompetition(),first:number|null=null,paused=false,view=0,recorded=false;
  const build=()=>{
    world?.destroy();world=new pc.Entity("Independent speed race scene");app.root.addChild(world);
    const root=world,random=rng(125),h=height;
    sectors=[];lastSector=-Infinity;
    for(let i=0;i<Math.ceil((length+100)/100);i++){
      const chunk=new pc.Entity("Race scenery sector "+i);root.addChild(chunk);sectors.push({z:i*100+50,root:chunk});
    }
    const cols=49,half=width/2+27;
    for(let i=0;i<sectors.length;i++){
      const p:number[]=[],tri:number[]=[],uv:number[]=[],rows=25;
      for(let row=0;row<=rows;row++){
        const z=i*100+row*4-12;
        for(let col=0;col<cols;col++){
          const x=center(z)+(col/(cols-1)*2-1)*half;
          p.push(x,h(x,z),z);uv.push(x*.35,z*.35);
          if(row<rows&&col<cols-1){const a=row*cols+col;tri.push(a,a+cols,a+1,a+1,a+cols,a+cols+1);}
        }
      }
      meshEntity(device,sectors[i].root,"Continuous terrain sector",p,tri,snow,undefined,uv);
    }
    // Continuous backcountry ridges anchored below the piste shoulder.
    // These are authored silhouettes, not surveyed Swiss mountain meshes.
    const distantSnow=material("Alpine backcountry snow","#dce7ee",.02,.35);
    const distantRock=material("Alpine rock bands","#82939e",.02,.23);
    for(let i=0;i<sectors.length;i++)for(const side of [-1,1]){
      const positions:number[]=[],triangles:number[]=[],rockTriangles:number[]=[];
      const rings=[width/2+27,width/2+90,width/2+190,width/2+340,width/2+540];
      for(let row=0;row<=10;row++){
        const z=i*100+row*10-12,fall=h(center(z),z);
        for(let k=0;k<rings.length;k++){
          const x=center(z)+side*rings[k];
          const ridge=(mode==="DH"?1.25:.85)*(68+40*Math.sin(z*.004+side)+34*Math.cos(z*.009+side*2));
          const heights=[h(x,z)-fall-.12,35+ridge*.24,80+ridge*.75,55+ridge,12+ridge*.2];
          positions.push(x,fall+heights[k]+(k===0?0:8*Math.sin(z*.051+k*2)),z);
          if(row<10&&k<rings.length-1){
            const a=row*rings.length+k,b=a+rings.length;
            const target=k===2?rockTriangles:triangles;
            if(side===1)target.push(a,b,a+1,a+1,b,b+1);else target.push(a,a+1,b,a+1,b+1,b);
          }
        }
      }
      meshEntity(device,sectors[i].root,"Continuous Alpine snowy ridges",positions,triangles,distantSnow);
      meshEntity(device,sectors[i].root,"Exposed Alpine rock ridges",positions,rockTriangles,distantRock);
    }
    const flagRed=material("Red race fabric","#e52c3b"),flagBlue=material("Blue race fabric","#214bd7");
    flagRed.cull=flagBlue.cull=pc.CULLFACE_NONE;flagRed.update();flagBlue.update();
    hinges=[];
    run.course.gates.forEach((g,i)=>[-1,1].forEach(side=>{
      const pole=run.poles[i*2+(side===1?1:0)],a=pole.point,b=pole.partner;
      const pivot=new pc.Entity("Flexible banner assembly "+i);root.addChild(pivot);
      const base=h(a.x,a.z);pivot.setPosition(a.x,base,a.z);
      const tone=run.gates[i].color==="red"?red:blue,flag=run.gates[i].color==="red"?flagRed:flagBlue;
      const dx=b.x-a.x,dz=b.z-a.z,dy=h(b.x,b.z)-base;
      shape(pivot,"cylinder","Inner gate pole",[0,.9,0],[.037,1.8,.037],tone);
      shape(pivot,"cylinder","Outer gate pole",[dx,dy+.9,dz],[.037,1.8,.037],tone);
      meshEntity(device,pivot,"Race flag",[0,.76,0,dx,dy+.76,dz,0,1.46,0,dx,dy+1.46,dz],[0,1,2,2,1,3],flag);
      hinges.push(pivot);
    }));
    for(let z=0;z<length;z+=10){
      const sector=sectors[Math.floor(z/100)].root;
      for(const side of [-1,1]){
        const x=center(z)+side*(width/2+1);
        shape(sector,"cylinder","Fence post",[x,h(x,z)+.65,z],[.09,1.3,.09],net);
        const xx=center(z+10)+side*(width/2+1);
        const y=h(x,z),yy=h(xx,z+10);
        // Light mesh strip follows the slope instead of a wall across the track.
        meshEntity(device,sector,"Safety net segment",[x,y+.2,z,xx,yy+.2,z+10,x,y+1.25,z,xx,yy+1.25,z+10],[0,1,2,2,1,3],net,undefined,[0,0,45,0,0,5,45,5]);
        const tx=x+side*(4+random()*11),tz=z+random()*8,ty=h(tx,tz),height=6+random()*7;
        shape(sector,"cylinder","Spruce trunk",[tx,ty+height*.24,tz],[.23,height*.48,.23],wood);
        shape(sector,"cone","Spruce crown",[tx,ty+height*.65,tz],[height*.42,height*.76,height*.42],pine);
      }
    }
    lights=[];
    // Blue dye on each side of the DH racing corridor, not an automatic guide.
    if(!gs){
      const dye=material("Downhill blue snow dye","#357bc0");dye.cull=pc.CULLFACE_NONE;dye.update();
      for(let i=0;i<sectors.length;i++)for(const side of [-1,1]){
        const v:number[]=[],ix:number[]=[];
        for(let j=0;j<=25;j++){
          const z=i*100+j*4-12,x=center(z)+side*(width/2-3);
          for(const d of [-.12,.12])v.push(x+d,h(x+d,z)+.045,z);
          if(j){const k=(j-1)*2;ix.push(k,k+2,k+1,k+1,k+2,k+3);}
        }
        meshEntity(device,sectors[i].root,"Blue edge dye",v,ix,dye);
      }
    }
    for(const z of [4,length]){
      for(const side of [-1,1]){
        const x=side*(z===4?2:profile.finishHalf);shape(root,"box","Timing post",[x,h(x,z)+1.2,z],[.23,2.4,.23],red);
      }
      const pp:number[]=[];for(const x of (z===4?[-2,2]:[-profile.finishHalf,profile.finishHalf]))for(const dz of [-.14,.14])pp.push(x,h(x,z+dz)+.025,z+dz);
      meshEntity(device,root,"Timing line",pp,[0,1,2,2,1,3],red);
    }
    // Start hut behind the initial boot position; racing corridor stays clear.
    const sy=h(0,0);
    for(const side of [-1,1])shape(root,"box","Start hut side",[side*2.15,sy+1.5,.4],[.18,3,4],stand);
    shape(root,"box","Start hut canopy",[0,sy+3.1,.4],[4.5,.22,4.2],dark);
    // Finish arch and two banks of stepped stands outside the safety envelope.
    const finish=length,fy=h(0,finish);
    stadium=new pc.Entity("Finish stadium");root.addChild(stadium);stadium.enabled=false;
    shape(stadium,"box","Finish arch beam",[0,fy+4,finish],[profile.finishHalf*2+1,.7,.5],red);
    for(const side of [-1,1]){
      shape(stadium,"box","Finish arch support",[side*(profile.finishHalf+.2),fy+2,finish],[.5,4,.5],red);
      for(let row=0;row<4;row++){
        const x=side*(width/2+3+row*1.35),z=finish-2,y=h(x,z)+.45+row*.65;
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
    for(const sector of sectors)sector.root.enabled=sector.z<450;
    for(const pivot of hinges)pivot.enabled=pivot.getPosition().z<450;
    for(const light of lights)light.enabled=light.getPosition().z<95;
    clock.reset();paused=false;recorded=false;smoothedCamera=null;smoothedLook=null;athlete.resetCompetitionPose();
    try{const best=localStorage.getItem("alpine-ski-pro:v6:"+mode+":best");el("speed-record").textContent=best?"Record : "+best+" s":"";}catch{el("speed-record").textContent="";}
    el("sl-run").textContent="MANCHE "+run.run+" / "+profile.heats+" · "+run.gates.length+" portes";
    el<HTMLButtonElement>("sl-next").hidden=!gs;
    el<HTMLButtonElement>("sl-next").disabled=true;
  };
  const reset=(n:Heat)=>{run=new SpeedRun(mode,n);build();};
  const input=new Input();
  const start=()=>{run.start();paused=false;};
  el("sl-start").onclick=start;
  el("sl-restart").onclick=()=>{competition=new SlalomCompetition();if(run.run===1){first=null;}else if(first!==null){competition.record(1,{bib:1,status:"OK",time:first});competition.closeFirst();}reset(run.run);start();};
  el("sl-next").onclick=()=>{if(gs&&run.run===1&&run.result?.status==="OK"){first=run.result.time;competition.closeFirst();reset(2);start();}};
  el("sl-pause").onclick=()=>{paused=!paused;};
  const switchCamera=()=>{view=(view+1)%5;smoothedCamera=null;smoothedLook=null;};
  el("sl-camera").onclick=switchCamera;
  input.onAction=key=>{if(key==="KeyC")switchCamera();if(key==="Escape")paused=!paused;if(key==="Enter")start();};
  build();
  app.on("update",(dt:number)=>{
    const controls=input.sample();
    if(!paused)clock.advance(dt,()=>run.tick(controls));
    const s=run.state;
    const frame:Frame={...skiTelemetry(s),t:run.time,x:s.x,z:s.z,heading:s.heading,edge:s.edge,height:s.height,tuck:controls.tuck?1:0,fallen:s.fallen,
      flex:s.flex,load:s.load,skid:s.skid,pressure:s.pressure,chatter:s.chatter,poleImpact:s.poleImpact,poleImpactSide:s.poleImpactSide,crashCause:s.crashCause,landingShock:s.landingShock,gateCrashElapsed:s.gateCrashElapsed,gateCrashSide:s.gateCrashSide,gateCrashSeverity:s.gateCrashSeverity};
    athlete.update(frame,run.course,dt);
    // Cull distant scenery by station, not by race rules. Physics still ticks
    // all poles at 120 Hz, even when their meshes are outside the view.
    const sectorIndex=Math.floor(s.z/20);
    if(sectorIndex!==lastSector){
      lastSector=sectorIndex;
      for(const sector of sectors)sector.root.enabled=sector.z>s.z-170&&sector.z<s.z+450;
      for(const pivot of hinges){const z=pivot.getPosition().z;pivot.enabled=z>s.z-100&&z<s.z+450;}
      if(stadium)stadium.enabled=s.z>length-220;
      for(const light of lights)light.enabled=Math.abs(light.getPosition().z-s.z)<95;
    }
    for(let i=0;i<hinges.length;i++)if(hinges[i].enabled){const p=run.poles[i].hinge;hinges[i].setLocalEulerAngles(p.az*180/Math.PI,0,-p.ax*180/Math.PI);}
    const y=height(s.x,s.z);
    const station=Math.min(length,s.z+(gs?16:35));
    const ahead=height(center(station),station);
    const pos=view===0?new pc.Vec3(s.x,y+(gs?3.4:3.9),s.z-(gs?7.5:10)):
      view===1?new pc.Vec3(s.x,y+1.62,s.z+.32):
      view===2?new pc.Vec3(s.x+8,y+2.7,s.z-1):
      view===3?new pc.Vec3(s.x+.42,y+.5,s.z-.65):
      new pc.Vec3(center(s.z)+13,y+6,s.z+9);
    pos.y=Math.max(pos.y,height(pos.x,pos.z)+.25);
    const look=view===2||view===4?new pc.Vec3(s.x,y+.85,s.z+1):new pc.Vec3(center(station),ahead+.9,station);
    const alpha=1-Math.exp(-Math.min(.25,dt)*(view===1?22:13));
    smoothedCamera=smoothedCamera?smoothedCamera.lerp(smoothedCamera,pos,alpha):pos.clone();
    smoothedLook=smoothedLook?smoothedLook.lerp(smoothedLook,look,alpha):look.clone();
    smoothedCamera.y=Math.max(smoothedCamera.y,height(smoothedCamera.x,smoothedCamera.z)+.25);
    athlete.root.enabled=view!==1;
    camera.setPosition(smoothedCamera);camera.lookAt(smoothedLook);
    el("sl-time").textContent=(run.result?.time??run.time).toFixed(2)+" s";
    el("sl-gates").textContent=run.passed+" / "+run.gates.length+" portes · "+run.missed+" fautes";
    el("sl-speed").textContent=Math.round(Math.hypot(s.vx,s.vz)*3.6)+" km/h";
    el("speed-sector").textContent=speedSector(mode,s.z)+" · "+Math.max(0,Math.round(length-s.z))+" m";
    const centerLabel=el("sl-center");
    centerLabel.textContent=paused?"PAUSE":run.phase==="ready"?"PRÊT":run.phase==="countdown"?String(Math.ceil(run.countdown)):"";
    if(run.result){
      const res=run.result;
      if(!recorded){recorded=true;if(gs)competition.record(run.run,{bib:1,status:res.status,time:res.time});
        if(res.status==="OK"&&(!gs||run.run===2)){
          const time=gs?competition.standings()[0]?.total:res.time;
          if(time!==undefined&&saveSpeedRecord(mode,time))el("speed-record").textContent="Nouveau record local !";
        }
      }
      centerLabel.textContent=res.status==="OK"?"MANCHE VALIDÉE":res.status==="DNF"?"ABANDON":"DISQUALIFIÉ";
      if(gs&&run.run===1&&res.status==="OK")el<HTMLButtonElement>("sl-next").disabled=false;
      if(gs&&run.run===2&&first!==null&&res.status==="OK")centerLabel.textContent+=" · "+competition.standings()[0]?.total.toFixed(2)+" s";
    }
  });
  document.getElementById("loading")?.remove();
  app.start();
}
