/** SI tuning presets, not FIS measurements or new playable courses.
 * SG remains the default. Other branches can opt in without changing Course.id,
 * equipment geometry, replay format, collision logic or the terrain API. */
export type PhysicsDiscipline = "SL" | "GS" | "SG" | "DH";
export interface DisciplinePhysics {
  maxEdgeRad: number;
  edgeResponse: number;
  maxOutsideBias: number;
  loadResponse: number;
  gripScale: number;
  dragUprightM2: number;
  dragTuckM2: number;
  suspensionOmega: number;
  flexScale: number;
}
export const DISCIPLINE_PHYSICS: Readonly<Record<PhysicsDiscipline, Readonly<DisciplinePhysics>>> = {
  SL: {maxEdgeRad:1.16,edgeResponse:1.65,maxOutsideBias:.43,loadResponse:13,gripScale:1.10,dragUprightM2:.81,dragTuckM2:.57,suspensionOmega:24,flexScale:1.15},
  GS: {maxEdgeRad:1.13,edgeResponse:1.25,maxOutsideBias:.42,loadResponse:10,gripScale:1.07,dragUprightM2:.79,dragTuckM2:.48,suspensionOmega:21,flexScale:1.08},
  SG: {maxEdgeRad:1.10,edgeResponse:1,maxOutsideBias:.40,loadResponse:8,gripScale:1,dragUprightM2:.79,dragTuckM2:.40,suspensionOmega:18,flexScale:1},
  DH: {maxEdgeRad:1.02,edgeResponse:.80,maxOutsideBias:.36,loadResponse:6,gripScale:.96,dragUprightM2:.76,dragTuckM2:.36,suspensionOmega:16,flexScale:.94},
};
const clamp = (x:number,a:number,b:number) => Math.max(a,Math.min(b,x));
/** Signed load is the fraction on world -X ski. +edge turns to +X.
 * During edge reversal, do not load the new outside ski before the force
 * changes sign. Unloading the skis removes the bias, not total body mass. */
export function outsideLoadTarget(edge:number,lateralMps2:number,normalMps2:number,skid:number,p:Readonly<DisciplinePhysics>):number {
  if (normalMps2 <= .05 || Math.abs(edge) < .035 || edge*lateralMps2 <= 0) return .5;
  const engagement=clamp(Math.abs(edge)/.26,0,1);
  const bias=clamp(Math.abs(lateralMps2)/Math.max(4.9,normalMps2)*.22,0,p.maxOutsideBias)
    * engagement * (1-.32*clamp(skid,0,1));
  return .5+Math.sign(edge)*bias;
}
/** Continuously varying frontal area; full tuck is less achievable at
 * high edge demand. The same coefficient is used on snow and in flight. */
export function dragArea(p:Readonly<DisciplinePhysics>,tuck:boolean,edge:number,brake:boolean):number {
  const compact=tuck && !brake ? 1-.22*clamp(Math.abs(edge)/p.maxEdgeRad,0,1) : 0;
  return p.dragUprightM2+(p.dragTuckM2-p.dragUprightM2)*compact;
}
