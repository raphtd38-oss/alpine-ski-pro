import { createServer } from "vite";
import { readFileSync,writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
const root=fileURLToPath(new URL("../",import.meta.url));
const vite=await createServer({root,server:{middlewareMode:true,hmr:false},cacheDir:"node_modules/.vite-athlete-course"});
try {
  const {COURSES,EQUIPMENT,configureVenetoCourse}=await vite.ssrLoadModule("/src/game/course.ts");
  const {initialState,stepPhysics,FIXED_DT}=await vite.ssrLoadModule("/src/game/physics.ts");
  const {Race}=await vite.ssrLoadModule("/src/game/race.ts");
  const {PoleSimulation}=await vite.ssrLoadModule("/src/game/poles.ts");
  const {raceLineControls}=await vite.ssrLoadModule("/src/game/race-line-driver.ts");
  const {sampleSnowSurface}=await vite.ssrLoadModule("/src/game/surface.ts");
  const {startGateImpulseFraction}=await vite.ssrLoadModule("/src/game/start-gate.ts");
  const mode=process.argv[2]||"veneto";
  if(!["veneto","profile","impact"].includes(mode)) throw Error("Choisir veneto, profile ou impact.");
  if(mode!=="profile") {
    const fetchHttp=globalThis.fetch;
    globalThis.fetch=async (url,...options)=>url instanceof URL&&url.protocol==="file:"?
      new Response(readFileSync(url)):fetchHttp(url,...options);
    try {await configureVenetoCourse(new URL("../public/terrain/",import.meta.url));}finally{globalThis.fetch=fetchHttp;}
  }
  const course=COURSES.SG;
  if(mode==="impact"){
    const trial=JSON.parse(readFileSync(new URL("../docs/athlete/evidence/impact-inputs.json",import.meta.url)));
    const values=[120,240,720].map(hz=>{
      const state=structuredClone(trial.initial),window=new Float64Array(Math.round(hz/10));
      let peak=0,average=0,rolling=0,penetration=0,minK=Infinity,maxK=0,tick=0;
      for(const [steer,tuck,brake,jump,push,grip,ice,depth] of trial.inputs) {
        for(let i=0;i<Math.round(hz*trial.stepSeconds);i++){
          stepPhysics(state,{steer,tuck,brake,jump,push},EQUIPMENT.SG,course,1/hz,grip,ice,depth);
          peak=Math.max(peak,state.pressure);
          const slot=tick++%window.length;
          rolling+=state.pressure-window[slot];window[slot]=state.pressure;
          average=Math.max(average,rolling/window.length);
          for(const k of state.mechanics.skis){
            penetration=Math.max(penetration,...k.contacts.map(p=>p.penetration));
            maxK=Math.max(maxK,k.knee);minK=Math.min(minK,k.knee);
          }
        }
      }
      return {hz,peak,average,penetration,minK,maxK,x:state.x,z:state.z,cause:state.crashCause??null};
    });
    writeFileSync("docs/athlete/evidence/impact-after.json",JSON.stringify(values,null,2)+"\n");
    console.log("Réception Veneto",values);
  }else{
  const race=new Race(course,"SG"),poles=new PoleSimulation(course),s=initialState();
  race.start();while(race.phase==="countdown")race.tickCountdown(FIXED_DT);
  const gates=[];let maxHeight=0,maxPenetration=0,maxPressure=0,flightTicks=0;
  let peakSpeed=0,ticks=0,peakAveraged=0,windowSum=0,peakStation=0;
  const recent=new Float64Array(12);
  while(ticks<50000 && race.phase==="racing"){
    const before={...s},index=race.nextGate,control=raceLineControls(s,course,index);
    const snow=sampleSnowSurface(s.x,s.z,course,"clear");
    stepPhysics(s,{...control,push:control.push||race.launchTime<2.6},EQUIPMENT.SG,course,FIXED_DT,snow.grip,snow.ice,snow.depth);
    race.launchTime+=FIXED_DT;
    const wand=startGateImpulseFraction("SG",before.z,s.z,before.x,s.x);
    if(wand!==null&&!race.startGateOpened)race.openStartGate(wand,FIXED_DT);
    poles.update(before,s,FIXED_DT);
    if(poles.lastBannerCrash)race.registerBannerCrash(poles.lastBannerGate);
    race.update(before,s,FIXED_DT,control.tuck);
    if(index!==race.nextGate)gates.push({id:index+1,status:race.gateStatus[index],z:s.z});
    maxHeight=Math.max(maxHeight,s.height);
    if(s.height>.02)flightTicks++;
    if(s.pressure>maxPressure){maxPressure=s.pressure;peakStation=s.z;}
    const slot=ticks%recent.length;windowSum+=s.pressure-recent[slot];recent[slot]=s.pressure;
    peakAveraged=Math.max(peakAveraged,windowSum/recent.length);
    peakSpeed=Math.max(peakSpeed,Math.hypot(s.vx,s.vz));
    for(const ski of s.mechanics.skis)for(const p of ski.contacts)maxPenetration=Math.max(maxPenetration,p.penetration);
    ticks++;
  }
  const result={mode,ticks,phase:race.phase,passed:race.gateStatus.filter(g=>g==="passed").length,
    gates:course.gates.length,missed:race.missed,crash:s.crashCause??null,finalX:s.x,finalZ:s.z,
    peakSpeedKmh:3.6*peakSpeed,peakClearanceM:maxHeight,peakPressureBodyWeights:maxPressure,
    peakAtZ:peakStation,peak100msBodyWeights:peakAveraged,peakPenetrationM:maxPenetration,flightSeconds:flightTicks*FIXED_DT,result:race.result,crossings:gates};
  writeFileSync("docs/athlete/evidence/course-"+mode+".json",JSON.stringify(result,null,2)+"\n");
  console.log(mode,result.passed,"/",result.gates,result.crash,result.phase);
  }
} finally {await vite.close();}
