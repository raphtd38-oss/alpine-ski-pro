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
/** Where segment a→b crosses the gate line. Valid between the two inner
 * poles (plus a ski half-width). Single Pole Slalom (ICR 804.3): there is no
 * outside pole, so any crossing on the outside of the turning pole is valid;
 * only passing on its inside is a miss. */
export function gateCrossing(g:Gate,a:PointXZ,b:PointXZ) {
  const p=gateLocal(g,a),q=gateLocal(g,b);
  if(q.z<0||q.z<=p.z||p.z>0)return null;
  const fraction=-p.z/(q.z-p.z);
  const lateral=p.x+(q.x-p.x)*fraction;
  // Same rule as turnSide() in gate-geometry.ts (not imported: that module
  // imports this one).
  const ts=g.turnSide??(g.id%2===0?1:-1);
  const reach=g.singlePole?ts*lateral:Math.abs(lateral);
  return {fraction,lateral,valid:reach<=g.width/2+.12};
}
