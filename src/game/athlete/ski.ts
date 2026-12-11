import type { Equipment } from "../types";
import type { PhysicsDiscipline } from "../discipline-physics";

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
export function sectionRoll(z:number,length:number,roll:number,twist:number) {
  return roll + twist * Math.min(1,Math.abs(2*z/length));
}
