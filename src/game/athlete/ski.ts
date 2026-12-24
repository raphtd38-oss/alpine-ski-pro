import type { Equipment, SkierState } from "../types";
import type { PhysicsDiscipline } from "../discipline-physics";
import { STANCE_HALF } from "./anatomy";

export type RaceEquipment = Equipment<PhysicsDiscipline>;
export const RUNNING_FRACTION = .86;
export const STATIONS = [-1, -.53, 0, .53, 1] as const;
export const SKI_SYSTEM_MASS = 4; // equivalent unsprung mass per leg, kg
export const CAMBER = .006;
export const BOOT_SOLE_Y = .044;
export const ANKLE_ABOVE_BASE = .119;
export const BOOT_LENGTH = .312;
export function waist(e: RaceEquipment) { return e.id === "SL" ? .066 : .064; }
/** z measured from waist in metres. Circular sidecut sampled to the shovel;
 * contact tangent and the manufactured planform use the same nominal radius. */
export function skiWidth(z:number,e:RaceEquipment) {
  const half = e.length / 2;
  const r = Math.min(Math.abs(z),half*RUNNING_FRACTION);
  const width = waist(e) + 2*r*r/(e.radius+Math.sqrt(e.radius*e.radius-r*r));
  const tip = Math.max(0,(Math.abs(z)/half-.94)/.06);
  return width * (1 - tip*tip*(z > 0 ? .50 : .22));
}
export function sectionHeight(z:number,length:number,bend:number) {
  const u = z / (.5*length*RUNNING_FRACTION);
  const shovel = Math.max(0,(Math.abs(z)/(.5*length)-RUNNING_FRACTION)/(1-RUNNING_FRACTION));
  return (bend - CAMBER)*Math.min(u*u,1.35) + shovel*shovel*(z>0 ? .068 : .023);
}
/** From the base to the top sheet (m), at a share of the ski (-1 tail, 1 tip). */
export const skiThickness = (t: number) => .005 + .010 * Math.cos(t * Math.PI / 2) ** 2;
export function sectionRoll(z:number,length:number,roll:number,twist:number) {
  return roll + twist * Math.min(1,Math.abs(2*z/length));
}

/** Project the centres of the two manufactured shovels into a gate plane.
 * Read the immutable tick sample so a sweep keeps both of its endpoints. */
export function skiFootprint(s:SkierState,length:number) {
  function tip(index:0|1) {
    const side=index===0?-STANCE_HALF:STANCE_HALF;
    const yaw=index===0?s.skiYawLeft:s.skiYawRight;
    const sample=s.athlete?.legs[index];
    const pitch=sample?.pitch??0;
    const z=length/2;
    const roll=sectionRoll(z,length,sample?.roll??(index===0?s.edgeLeft:s.edgeRight),sample?.twist??0);
    const height=sectionHeight(z,length,sample?.bend??0);
    const lateral=height*Math.sin(roll);
    const forward=z*Math.cos(pitch)-height*Math.cos(roll)*Math.sin(pitch);
    return {
      x:s.x+side*Math.cos(s.heading)+lateral*Math.cos(yaw)+forward*Math.sin(yaw),
      z:s.z-side*Math.sin(s.heading)-lateral*Math.sin(yaw)+forward*Math.cos(yaw),
    };
  }
  return {feet:{x:s.x,z:s.z},left:tip(0),right:tip(1)};
}
