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
  /** Peak angular velocity of the edging joint relative to the SG
   * athlete (its torque ceiling over its damping). Slalom edge changes
   * reach 9-10 rad/s: the old edge is released in about 0.1 s. Giant
   * slalom edge changes take 0.3-0.4 s in racing. */
  edgeRate: number;
  /** Active braking of the edging joint (N·m·s) that ends a fast edge
   * change on the set angle instead of in the joint stop. */
  edgeBrake: number;
  /** Same for the body crossover (inclination joint). Slalom racers
   * cross under: the legs swing beneath a quiet trunk, so the
   * inclination reverses in about 0.35 s instead of 0.7 s. */
  bankRate: number;
  /** 0..1: how much the athlete inclines into the arc the set edge will
   * carve before the snow force builds, instead of waiting for it. */
  bankLead: number;
  /** Least knee flexion (rad) the athlete aims for on the long outside leg.
   * Slalom racers keep it bent (about 25°): a leg driven to its stop by a
   * fast crossover rebounds and drops the new edge at turn entry. */
  kneeFloor: number;
  /** Extra knee flexion (rad) of both legs at the crossover, fading out as
   * the inclination builds (cross-under). The legs retract under the body
   * so the hips stay low between turns instead of rising and falling back
   * onto the new edge. */
  retraction: number;
  /** Peak pole-push reaction at the start relative to the SG athlete. A
   * slalom start on a flat ramp is won by an explosive double-pole push. */
  startPush: number;
}
export const DISCIPLINE_PHYSICS: Readonly<Record<PhysicsDiscipline, Readonly<DisciplinePhysics>>> = {
  SL: {maxEdgeRad:1.16,edgeResponse:1.65,maxOutsideBias:.43,loadResponse:13,gripScale:1.10,dragUprightM2:.81,dragTuckM2:.57,suspensionOmega:24,flexScale:1.15,edgeRate:3,edgeBrake:16,bankRate:2.6,bankLead:1,kneeFloor:.45,retraction:.5,startPush:1.7},
  GS: {maxEdgeRad:1.13,edgeResponse:1.25,maxOutsideBias:.42,loadResponse:10,gripScale:1.07,dragUprightM2:.79,dragTuckM2:.48,suspensionOmega:21,flexScale:1.08,edgeRate:2,edgeBrake:10,bankRate:2,bankLead:1,kneeFloor:.35,retraction:.35,startPush:1.7},
  SG: {maxEdgeRad:1.10,edgeResponse:1,maxOutsideBias:.40,loadResponse:8,gripScale:1,dragUprightM2:.79,dragTuckM2:.40,suspensionOmega:18,flexScale:1,edgeRate:1,edgeBrake:0,bankRate:1,bankLead:0,kneeFloor:0,retraction:0,startPush:1},
  DH: {maxEdgeRad:1.02,edgeResponse:.80,maxOutsideBias:.36,loadResponse:6,gripScale:.96,dragUprightM2:.76,dragTuckM2:.36,suspensionOmega:16,flexScale:.94,edgeRate:1,edgeBrake:0,bankRate:1,bankLead:0,kneeFloor:0,retraction:0,startPush:1},
};
/** The measured Cortina course includes a level launch deck followed by
 * steep crossfalls. Keep the legacy analytic course and its control
 * calibration available for old races. The turn radius and drag are shared. */
export const CORTINA_TECHNIQUE = {
  ...DISCIPLINE_PHYSICS.SG, edgeResponse: 1.55, edgeRate: 2.5, edgeBrake: 9,
  bankRate: 2, bankLead: .9, kneeFloor: .38, retraction: .22, startPush: 1.8,
  bankScale: .78,
} as const;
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
