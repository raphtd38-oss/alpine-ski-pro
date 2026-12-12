import { chromium } from "@playwright/test";
import { mkdirSync,writeFileSync,mkdtempSync,rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";

const dest=process.argv[3]||"docs/athlete/evidence", frames=mkdtempSync(join(tmpdir(),"sg-video-"));
mkdirSync(dest,{recursive:true});
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||"/usr/bin/chromium",
  args:["--no-sandbox","--enable-unsafe-swiftshader","--disable-dev-shm-usage"]});
try {
  const page=await browser.newPage({viewport:{width:864,height:648}});page.setDefaultTimeout(90000);
  const errors=[];page.on("pageerror",e=>errors.push(e.message));
  await page.goto((process.argv[2]||"http://127.0.0.1:3000")+"/?renderer=webgl2&quality=medium&lighting=daylight&terrain=veneto");
  await page.waitForFunction(()=>window.__ski);
  const samples=await page.evaluate(()=>{
    const api=window.__ski;api.start(true,true);api.freezeSimulation(true);
    function frame() {
      const {mechanics:m,...state}=api.getState();
      if(!m || !state.athlete)throw Error("missing fixed-step sample");
      return {t:state.time,x:state.x,z:state.z,heading:state.heading,edge:state.edge,edgeLeft:state.edgeLeft,
        edgeRight:state.edgeRight,skiYawLeft:state.skiYawLeft,skiYawRight:state.skiYawRight,height:state.height,
        fallen:state.fallen,tuck:state.athlete.trunk>.8?1:0,vx:state.vx,vz:state.vz,yawRate:state.yawRate,
        normalForceLeft:state.normalForceLeft,normalForceRight:state.normalForceRight,athlete:state.athlete,
        load:state.load,crashCause:state.crashCause,landingShock:state.landingShock,
        penetration:Math.max(...m.skis.flatMap(s=>s.contacts.map(p=>p.penetration)))};
    }
    function trial(z,speed,steer,tuck,steps) {
      api.prepareAthleteTrial(z,speed);
      api.step(steps,{steer,tuck,brake:false,jump:false});return frame();
    }
    const neutral=trial(540,18,0,false,72),left=trial(540,20,-.81,false,110);
    const right=trial(540,20,.81,false,110),tuck=trial(1020,23,0,true,120);
    api.prepareAthleteTrial(150,16,.65);
    const flight=[];let landed;
    for(let i=0;i<110;i++){
      api.step(1,{steer:0,tuck:false,brake:false,jump:false});
      const f=frame();
      if(f.height>.20)flight.push(f);
      if(f.height===0 && f.normalForceLeft+f.normalForceRight>0 && flight.length){landed=f;break;}
    }
    if(!landed) throw Error("trial never landed");
    api.prepareAthleteTrial(1020,16);
    const motion=[];
    for(let i=0;i<32;i++){
      api.step(10,{steer:i<15?.8:-.8,tuck:false,brake:false,jump:false});
      motion.push(frame());
    }
    api.start(true,true);api.freezeSimulation(true);api.prepareCollisionScenario(.6,21);
    for(let i=0;i<130&&!api.getState().crashCause;i++)api.step(1,{steer:0,tuck:false,jump:false,brake:false});
    if(!api.getState().crashCause)throw Error("Impact de bannière absent");
    api.step(100,{steer:0,tuck:false,jump:false,brake:false});const fall=frame();
    return {fall,neutral,left,right,tuck,air:flight[Math.floor(flight.length/2)],landed,motion};
  });
  await page.addStyleTag({content:"body *:not(canvas):not(:has(canvas)){visibility:hidden!important}"});
  writeFileSync(join(dest,"samples.json"),JSON.stringify(samples,null,2)+"\n");
  const poses={};
  async function shot(file,f,yaw,distance,lift,target="body") {
    const {jpg,pose}=await page.evaluate(async([frame,shot])=>{
      const a=window.__ski;
      a.inspectAthleteModel(frame,shot);
      const jpg=await a.readInspectionCanvas();
      return {jpg,pose:a.getAthletePose()};
    },[f,{yaw,distance,lift,target}]);
    writeFileSync(file,Buffer.from(jpg.split(",")[1],"base64"));
    return pose;
  }
  for(const [name,state,yaw,dist,lift,target] of [
    ["face-avant","neutral",5,3.8,.29],["trois-quarts","right",34,3.6,.24],
    ["dos","left",158,4.0,.38],["profil","tuck",83,4.0,.26],
    ["visage","neutral",2,.70,.04,"head"],["chaussage","right",65,1.08,.22,"boots"],
    ["prise","neutral",44,.68,.10,"glove"],["chute","fall",98,4.0,.38],["vol","air",77,4.0,.20],["reception","landed",68,4.0,.3],
  ]) poses[name]=await shot(join(dest,name+".jpg"),samples[state],yaw,dist,lift,target);
  for(const [i,f] of samples.motion.entries())
    await shot(join(frames,String(i).padStart(3,"0")+".jpg"),f,34,4.2,.35,"body");
  writeFileSync(join(dest,"poses.json"),JSON.stringify({poses,errors},null,2)+"\n");
  execFileSync("ffmpeg",["-hide_banner","-loglevel","error","-y","-framerate","12","-i",join(frames,"%03d.jpg"),
    "-vf","pad=ceil(iw/2)*2:ceil(ih/2)*2","-c:v","libx264","-crf","23","-pix_fmt","yuv420p","-movflags","+faststart",join(dest,"changement-de-carre.mp4")]);
  console.log("10 vues, 32 images vidéo à 12 i/s.",errors);
} finally { await browser.close();rmSync(frames,{recursive:true,force:true}); }
