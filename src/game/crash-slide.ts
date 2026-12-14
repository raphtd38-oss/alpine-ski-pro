import { clamp } from "./types";

/** Kinetic friction of a racing suit sliding on a race slope: 0.38 for a
 * downhill suit (Nachbauer, cited by Nachbauer et al. 2016, "Kinetic Friction
 * of Sport Fabrics on Snow", Lubricants 4(1):7). Below the slope angle
 * atan(0.38) = 20.8° a sliding body slows down; above it, it keeps or gains
 * speed until the slope eases or the nets stop it, as that study concludes. */
export const SUIT_SNOW_FRICTION = .38;
/** Air drag area of a body lying on the snow (m²): about half of the upright
 * racer (0.79 m², discipline-physics.ts). Estimate, not a measurement. */
export const LYING_BODY_DRAG_M2 = .40;
const AIR_DENSITY = 1.05, BODY_MASS = 88, GRAVITY = 9.81;
/** Friction on the snow surface: harder (icy) snow is slicker, soft snow
 * ploughs. Modulation around the measured suit value; estimates. */
export function suitFriction(ice: number, depth: number): number {
  return SUIT_SNOW_FRICTION * (1 - .35 * clamp(ice, 0, 1) + .55 * clamp(depth, 0, 1));
}
/** Horizontal velocity of a body sliding on the heightfield over one step.
 * Along the surface: gravity g sin θ down the fall line, Coulomb friction
 * μ g cos θ on the normal load and air drag on the surface speed, all
 * projected back onto the horizontal plane of (vx, vz). Friction cannot
 * reverse the motion. A body at rest stays at rest while tan θ ≤ μ and
 * starts sliding again beyond that friction cone. */
export function slideVelocity(vx:number,vz:number,gx:number,gz:number,ice:number,depth:number,_elapsed:number,dt:number){
  const norm=1+gx*gx+gz*gz,mu=suitFriction(ice,depth),cos=1/Math.sqrt(norm);
  if(Math.hypot(vx,vz)<1e-3 && Math.hypot(gx,gz)<=mu)return {vx:0,vz:0};
  // Horizontal part of the surface component of gravity: −g ∇h / (1+|∇h|²).
  const candidateX=vx-gx*GRAVITY/norm*dt,candidateZ=vz-gz*GRAVITY/norm*dt;
  const candidateSpeed=Math.hypot(candidateX,candidateZ);
  // Surface speed and the horizontal share of a force along the motion.
  const surface=Math.hypot(candidateSpeed,gx*candidateX+gz*candidateZ);
  const share=surface>1e-8?candidateSpeed/surface:cos;
  const drag=.5*AIR_DENSITY*LYING_BODY_DRAG_M2*surface*surface/BODY_MASS;
  const next=Math.max(0,candidateSpeed-(mu*GRAVITY*cos+drag)*share*dt);
  const scale=candidateSpeed>1e-8?next/candidateSpeed:0;
  return {vx:candidateX*scale,vz:candidateZ*scale};
}

/** Decompose velocity into the normal and tangent of a moving piste edge.
 * Reflection is in the normal only, with bounded restitution. */
export function netVelocity(vx:number,vz:number,side:number,slope:number){
  const length=Math.hypot(1,slope);
  return netVelocityAlong(vx,vz,side/length,-side*slope/length);
}
/** Same response against a net of outward unit normal (nx, nz). */
export function netVelocityAlong(vx:number,vz:number,nx:number,nz:number){
  const normal=vx*nx+vz*nz;
  if(normal<=0)return {vx,vz,normal:0};
  return {vx:(vx-normal*nx)*.72-normal*nx*.10,
    vz:(vz-normal*nz)*.72-normal*nz*.10,normal};
}
