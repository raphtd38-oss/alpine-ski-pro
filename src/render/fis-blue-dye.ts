import type { Course } from "../game/types";
import { raceSpline } from "../game/race-spline";

export type DyePoint={x:number;z:number;width:number};
export type DyeStroke={kind:"left"|"right"|"terrain";points:DyePoint[]};
type Ground=(x:number,z:number)=>number;
type Center=(z:number)=>number;

const clamp=(v:number,a:number,b:number)=>Math.max(a,Math.min(b,v));
/** FIS ICR 614.1.2.4 inspired, not an official surveyed marking plan.
 * The two painted edges surround a racing corridor, not an obligatory ski line.
 * Pure visual geometry: no edits to gates, race driver, collision or DEM.
 */
export function speedCourseDye(course:Course,ground:Ground,center:Center):DyeStroke[]{
  if(course.length<25||!course.gates.length)return [];
  const strokes:DyeStroke[]=[];
  const first=Math.max(5,course.gates[0].z-22),last=Math.min(course.length-7,course.gates.at(-1)!.z+14);
  if(last<=first)return [];
  const halfWidth=clamp(course.width*.12,3,7.5);
  const position=(z:number,side:number)=>{
    const line=raceSpline(course.gates,course.length,z);
    const normal=1/Math.hypot(1,line.slope);
    const variation=.40*Math.sin(z*.035+side*.8)+.22*Math.sin(z*.087);
    const offset=side*(halfWidth+variation);
    const zz=clamp(z-offset*line.slope*normal,2,course.length-2);
    const margin=Math.max(1,course.width/2-1.6);
    const x=clamp(line.x+offset*normal,center(zz)-margin,center(zz)+margin);
    return {x,z:zz,width:.29+.09*Math.sin(z*.19+side)+.035*Math.sin(z*.83)};
  };
  // Long joined strips with occasional short gaps and faded spray ends.
  // Never draw the central racing trajectory as compulsory competition dye.
  for(const side of [-1,1]){
    let start=first,section=0;
    while(start<last){
      const span=45+18*(.5+.5*Math.sin(section*1.73+side));
      const end=Math.min(last,start+span),count=Math.ceil((end-start)/.45);
      if(count>1){
        const points=Array.from({length:count+1},(_,i)=>position(start+(end-start)*i/count,side));
        strokes.push({kind:side<0?"left":"right",points});
      }
      start=end+1.1+1.8*(.5+.5*Math.cos(section*2.7+side));section++;
    }
  }
  // Estimate substantial changes of pitch along the racing corridor. Select
  // separated local maxima; these are visibility marks, not asserted jumps.
  const profile=(z:number)=>ground(raceSpline(course.gates,course.length,z).x,z);
  const candidates:{z:number;score:number}[]=[];
  for(let z=first+20;z<last-15;z+=4){
    const y0=profile(z-12),y1=profile(z),y2=profile(z+12);
    const score=Math.abs(Math.atan2(y2-y1,12)-Math.atan2(y1-y0,12));
    if(score>.17)candidates.push({z,score});
  }
  const picked:number[]=[];
  for(const candidate of candidates.sort((a,b)=>b.score-a.score)){
    if(picked.some(z=>Math.abs(z-candidate.z)<85))continue;
    picked.push(candidate.z);
    if(picked.length>=Math.ceil(course.length/220))break;
  }
  for(const z of picked.sort((a,b)=>a-b)){
    const line=raceSpline(course.gates,course.length,z),normal=1/Math.hypot(1,line.slope);
    for(const delta of [-7,0]){
      const zz=z+delta,l=raceSpline(course.gates,course.length,zz);
      const points:DyePoint[]=[];
      const span=Math.min(course.width*.27,halfWidth+2);
      const count=Math.ceil(span*2/.4);
      for(let j=0;j<=count;j++){
        const a=-span+2*span*j/count;
        const pz=zz-a*line.slope*normal,margin=Math.max(1,course.width/2-1.6);
        points.push({x:clamp(l.x+a*normal,center(pz)-margin,center(pz)+margin),z:pz,width:.22+.035*Math.cos(j*.8)});
      }
      strokes.push({kind:"terrain",points});
    }
  }
  return strokes;
}

/** Seamless pigment mask in texture space. Soft edge, grain and thin overspray. */
export function blueDyeAlpha(u:number,v:number,grain:number):number{
  const edge=Math.abs(u-.5)*2;
  const irregular=edge+.075*Math.sin(v*Math.PI*4)+.04*Math.cos(v*Math.PI*10);
  const fade=clamp((1-irregular)/.55,0,1);
  return fade*fade*(.40+.60*clamp(grain,0,1))*(grain<.07?.25:1);
}
