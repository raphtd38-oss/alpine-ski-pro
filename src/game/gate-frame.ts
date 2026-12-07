import type { Gate } from "./types";
export type PointXZ = {x:number;z:number};
/** Local X is across the opening; local Z is the downhill normal. */
export function gateVector(g:Gate,x:number,z:number):PointXZ {
  const c=Math.cos(g.heading??0),s=Math.sin(g.heading??0);
  return {x:c*x+s*z,z:-s*x+c*z};
}
export function gateWorld(g:Gate,x:number,z:number):PointXZ {
  const p=gateVector(g,x,z);return {x:g.x+p.x,z:g.z+p.z};
}
export function gateLocal(g:Gate,p:PointXZ):PointXZ {
  const c=Math.cos(g.heading??0),s=Math.sin(g.heading??0);
  const x=p.x-g.x,z=p.z-g.z;
  return {x:c*x-s*z,z:s*x+c*z};
}
export function gateCrossing(g:Gate,a:PointXZ,b:PointXZ) {
  const p=gateLocal(g,a),q=gateLocal(g,b);
  if(q.z<0||q.z<=p.z||p.z>0)return null;
  const fraction=-p.z/(q.z-p.z);
  const lateral=p.x+(q.x-p.x)*fraction;
  return {fraction,lateral,valid:Math.abs(lateral)<=g.width/2+.12};
}
