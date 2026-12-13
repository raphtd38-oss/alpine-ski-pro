import { clamp } from "./types";

/** Surface-body approximation: horizontal projection of gravity along the
 * heightfield, Coulomb friction and velocity-dependent drag. Coefficients
 * are gameplay values, NOT injury data or measured snow tribology. */
export function slideVelocity(vx:number,vz:number,gx:number,gz:number,ice:number,depth:number,elapsed:number,dt:number){
  const speed=Math.hypot(vx,vz);
  if(speed<.10)return {vx:0,vz:0};
  const hard=clamp(ice,0,1),powder=clamp(depth,0,1);
  const settle=clamp((elapsed-4.5)/3.3,0,1);
  const norm=1+gx*gx+gz*gz;
  // Dynamic friction acts on speed, cannot accelerate or reverse the body.
  const gravity=9.81/norm*(1-settle);
  const candidateX=vx-gx*gravity*dt,candidateZ=vz-gz*gravity*dt;
  const candidateSpeed=Math.hypot(candidateX,candidateZ);
  const friction=9.81/Math.sqrt(norm)*(.32-.14*hard+.22*powder);
  const drag=.70-.20*hard+.55*powder+3.0*settle;
  const next=Math.max(0,candidateSpeed-friction*dt)*Math.exp(-drag*dt);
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
