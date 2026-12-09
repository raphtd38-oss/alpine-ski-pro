import type { Course, Equipment } from "../types";
export type SpeedMode = "GS" | "DH";
export type Heat = 1 | 2;
export const SPEED_EQUIPMENT: Record<SpeedMode,Equipment<SpeedMode>> = {
  GS:{id:"GS",name:"Giant 193",length:1.93,radius:30,stiffness:.88,grip:1.09,response:5.5,stability:.90},
  DH:{id:"DH",name:"Downhill 218",length:2.18,radius:50,stiffness:.96,grip:1.05,response:3.3,stability:.96}
};
export const SPEED_PROFILES = {
 GS:{title:"Adelboden",venue:"Chuenisbärgli",length:1200,referenceLength:1290,drop:420,width:44,heats:2,finishHalf:8,count:53,
   sectors:[{z:0,name:"Cannon barrel"},{z:260,name:"Schnittenmedli"},{z:530,name:"Wintertal"},{z:810,name:"Giisbrunni"},{z:990,name:"Zielhang"}]},
 DH:{title:"Wengen",venue:"Lauberhorn",length:4340,referenceLength:4480,drop:1028,width:66,heats:1,finishHalf:14,count:38,
   sectors:[{z:0,name:"Start"},{z:530,name:"Russisprung"},{z:1040,name:"Hundschopf"},{z:1580,name:"Minschkante"},{z:2070,name:"Kernen-S"},{z:2600,name:"Wasserstation"},{z:3260,name:"Hanneggschuss"},{z:3940,name:"Ziel-S"}]}
} as const;
const clamp=(v:number,a:number,b:number)=>Math.max(a,Math.min(b,v));
const sin=Math.sin,PI=Math.PI;
export function speedCenter(mode:SpeedMode,z:number){
 const p=SPEED_PROFILES[mode],t=clamp(z/p.length,0,1);
 return (mode==="GS"?5:22)*sin(2*PI*t)*sin(PI*t)+(mode==="DH"?9:2)*sin(6*PI*t)*sin(PI*t);
}
const smooth=(t:number)=>t*t*(3-2*t);
function profileValue(mode:SpeedMode,t:number){
 // Integrated monotone height curve with distinct gradient sectors. All
 // heights, stations and local landmarks are authored approximations.
 const v=mode==="GS"?[0,.13,.25,.32,.40,.48,.56,.63,.74,.91,1]:[0,.09,.19,.30,.40,.46,.53,.60,.73,.88,1];
 const q=clamp(t,0,1)*10,i=Math.min(9,Math.floor(q)),u=q-i;
 const a=v[i],b=v[i+1],m0=i===0?b-a:(b-v[i-1])/2,m1=i===9?b-a:(v[i+2]-a)/2;
 return (2*u*u*u-3*u*u+1)*a+(u*u*u-2*u*u+u)*m0+(-2*u*u*u+3*u*u)*b+(u*u*u-u*u)*m1;
}
export function speedHeight(mode:SpeedMode,x:number,z:number){
 const p=SPEED_PROFILES[mode],t=clamp(z/p.length,0,1),local=x-speedCenter(mode,z);
 const shoulder=Math.pow(Math.max(0,Math.abs(local)-p.width/2),1.25)*.24;
 const taper=smooth(clamp(z/60,0,1))*smooth(clamp((p.length-z)/100,0,1));
 const cross=local*.035*sin(PI*t)*sin(7*PI*t);
 const rollers=mode==="DH"?[530,1040,1580,3260].reduce((h,c)=>h+2.6*Math.exp(-Math.pow((z-c)/13,2)),0):.45*sin(z*.028);
 return -p.drop*profileValue(mode,t)+shoulder+taper*(cross+rollers)-(z>p.length?3*(1-Math.exp(-(z-p.length)/30)):0);
}
export function makeSpeedCourse(mode:SpeedMode,heat:Heat=1):Course<SpeedMode>{
 const p=SPEED_PROFILES[mode],first=mode==="GS"?22:82,last=p.length-(mode==="GS"?38:105);
 // Spread DH gates outside the takeoff/landing zones of the four rollers.
 const safeStations=mode==="DH"?Array.from({length:Math.floor((last-first)/4)+1},(_,i)=>first+4*i).filter(z=>[530,1040,1580,3260].every(c=>z<c-24||z>c+85)):[];
 const gates=Array.from({length:p.count},(_,i)=>{
   const q=i/(p.count-1),z=mode==="DH"?safeStations[Math.round(q*(safeStations.length-1))]:first+(last-first)*q+(i===0||i===p.count-1?0:2*sin(i*1.67+heat));
   const a=mode==="GS"?3.2+.65*sin(i*.57+heat):4.5+2.5*sin(i*.37);
   const side=(i+heat)%2?1:-1;
   return {id:i,z,x:speedCenter(mode,z)+side*a,width:mode==="GS"?6:14,gateKind:"speed" as const,heading:0};
 });
 // Gate plane follows the local racing direction, not the finish point.
 for(let i=0;i<gates.length;i++){
   const a=gates[Math.max(0,i-1)],b=gates[Math.min(gates.length-1,i+1)];
   gates[i].heading=clamp(Math.atan2(b.x-a.x,b.z-a.z),-.35,.35);
 }
 return {id:mode,name:p.title+" — "+p.venue,subtitle:mode==="GS"?"Géant · manche "+heat:"Descente · une manche",length:p.length,width:p.width,grade:p.drop/p.length,gates};
}
export function speedSector(mode:SpeedMode,z:number){
 const sectors=SPEED_PROFILES[mode].sectors;let name:string=sectors[0].name;
 for(const sector of sectors)if(z>=sector.z)name=sector.name;
 return name;
}
