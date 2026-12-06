import type { Gate } from "./types";
type Point={x:number;z:number};
/** A single C1 racing line used by gates, dye and test skier. */
export function raceSpline(gates:readonly Gate[],end:number,z:number) {
  const points:Point[]=[{x:0,z:0},...gates,{x:0,z:end}];
  let i=1;
  while(i<points.length-1&&points[i].z<z)i++;
  const a=points[i-1],b=points[i],p=points[Math.max(0,i-2)],q=points[Math.min(points.length-1,i+1)];
  const h=Math.max(.001,b.z-a.z),t=Math.max(0,Math.min(1,(z-a.z)/h));
  const slope=(a:Point,b:Point)=> (b.x-a.x)/Math.max(.001,b.z-a.z);
  const m0=(i===1?slope(a,b):.35*slope(p,a)+.65*slope(a,b))*h;
  const m1=(i===points.length-1?slope(a,b):.35*slope(a,b)+.65*slope(b,q))*h;
  const u=2*a.x-2*b.x+m0+m1,v=-3*a.x+3*b.x-2*m0-m1;
  return {x:((u*t+v)*t+m0)*t+a.x,slope:((3*u*t+2*v)*t+m0)/h,curvature:(6*u*t+2*v)/(h*h)};
}
