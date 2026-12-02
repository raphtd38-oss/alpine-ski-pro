/** Run against this repository's Vite development server with the equipped GLBs present. */
import { chromium } from "@playwright/test";
import { readFileSync, writeFileSync } from "node:fs";
import { gzipSync } from "node:zlib";

const source = readFileSync("public/assets/racer/athlete-mobile.glb");
const doc = JSON.parse(source.toString("utf8", 20, 20 + source.readUInt32LE(12)));
const joints = doc.skins[0].joints.map(i => doc.nodes[i].name).concat("Left cuff hinge", "Right cuff hinge");
const browser = await chromium.launch({executablePath: process.env.CHROMIUM_PATH,
  args:["--enable-unsafe-swiftshader","--disable-dev-shm-usage"]});
try {
  const page = await browser.newPage();
  await page.goto((process.env.SKI_DEV_URL ?? "http://127.0.0.1:5173") + "/?anatomie=1&quality=low&racer=mobile&renderer=webgl2");
  await page.locator("#loading").waitFor({state:"detached",timeout:120000});
  await page.locator('[name="driver"]').check();
  const clips = await page.evaluate(joints => {
    const api=window.__ski, neutral={steer:0,brake:false,tuck:true,jump:false};
    api.start(); api.freezeSimulation(true); api.step(36000,neutral);
    const frames=api.getRaceFrames();
    if (api.getState().missed || api.getState().gate!==42) throw Error("Incomplete course recording");
    const first=frames[0];
    const pre=Array.from({length:301},(_,i)=>({...first,t:0,startPhase:(i-300)/30, x:0,z:3,heading:0,edge:0,speed:0,vx:0,vz:0}));
    const clips=[];
    const add=(name,section)=>{
      if(section.length<8)return;
      const samples=section.map((f,i)=>api.sampleRigForExport(f,joints,i===0));
      clips.push({name,times:section.map((f,i)=>name.startsWith("Cabine")?i/30:f.t-section[0].t),samples});
    };
    add("Cabine - respiration et observation",pre.slice(0,91));
    add("Cabine - flexions et epaules",pre.slice(90,210));
    add("Cabine - preparation des appuis",pre.slice(209,301));
    add("Poussee au portillon",frames.slice(0,67));
    const racing=frames.filter(f=>f.t>4 && f.t<frames.at(-1).t-4);
    const best=score=>{let at=0;for(let i=45;i<racing.length-55;i++)if(score(racing[i])>score(racing[at]))at=i;return at;};
    const shot=(name,idx,before=23,after=35)=>add(name,racing.slice(Math.max(0,idx-before),idx+after));
    shot("Appui gauche",best(f=>-f.edge*(f.pressure??1)));
    shot("Appui droit",best(f=>f.edge*(f.pressure??1)));
    const switchAt=racing.findIndex((f,i)=>i>30 && f.edge*racing[i-4].edge<0);
    shot("Changement de carres",Math.max(35,switchAt));
    shot("Recherche de vitesse",best(f=>f.vz*(1-Math.min(1,Math.abs(f.edge)))*f.tuck));
    shot("Compression du terrain",best(f=>f.suspension??0));
    const landing=best(f=>f.landingShock??0);
    if((racing[landing].landingShock??0)>.02)shot("Reception et reprise",landing,30,35);
    const airborne=best(f=>f.height);
    if(racing[airborne].height>.04)shot("Sortie de bosse et vol",airborne,28,30);
    add("Franchissement de la cellule",frames.slice(-52));
    return clips;
  },joints);
  writeFileSync("artwork/athlete/mouvements.json.gz",gzipSync(JSON.stringify({joints,clips},
    (_,v)=>typeof v==="number"?Number(v.toFixed(6)):v),{level:9}));
  for(const clip of clips)console.log(clip.name,clip.times.length,"poses");
} finally {await browser.close();}
