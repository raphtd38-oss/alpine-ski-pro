import {
  clamp,
  smooth,
  type SkierState,
  type Controls,
  type Course,
  type Equipment,
} from "./types";
import { gradient, terrainHeight } from "./course";
import { safetyNet } from "./finish-compound";
import { stepAthlete, stepFallenAthlete, TOTAL_MASS } from "./athlete/dynamics";
import { CATCHES, holdInNets, netGive, NET_BODY, NET_HIGH, NET_NEAR, NET_TANGLE, stopInLane } from "./soft-net";
import { ATHLETE_MASS } from "./athlete/anatomy";
import { SKI_SYSTEM_MASS } from "./athlete/ski";
import { type PhysicsDiscipline } from "./discipline-physics";
import { beginMajorCrash, secondaryImpact, CRASH_SETTLE_SECONDS } from "./crash";
import { followSnow,netVelocityAlong,slideVelocity,suitFriction } from "./crash-slide";
export const FIXED_DT = 1 / 120;
/** Athlete + boots/skis/poles. SI constants; tuning, not measured athlete data. */
export const SKIER_MASS_KG = ATHLETE_MASS + 2 * SKI_SYSTEM_MASS;
export const AIR_DENSITY = 1.05;
export const initialState = (): SkierState => ({
  edgeLeft: 0, edgeRight: 0, skiYawLeft: 0, skiYawRight: 0,
  normalForceLeft: SKIER_MASS_KG * 9.81 / 2,
  normalForceRight: SKIER_MASS_KG * 9.81 / 2,
  yawRate: 0, suspension: 0, suspensionVelocity: 0,
  normalAcceleration: 9.81, turnRadius: 1e6,
  x: 0,
  z: 3,
  vx: 0,
  vz: 0,
  heading: 0,
  edge: 0,
  load: 0.5,
  flex: 0,
  slip: 0,
  chatter: 0,
  poleImpact: 0,
  poleImpactSide: 0,
  skid: 0,
  pressure: 1,
  lateralAcceleration: 0,
  balance: 1,
  height: 0,
  verticalSpeed: 0,
  lastTakeoffZ: -1000,
  landingShock: 0,
  fallen: 0,
  gateCrashElapsed: -1,
  gateCrashSide: 0,
  gateCrashSeverity: 0,
  jumpHeld: false,
  distance: 0,
});

/** Speed (m/s) into a safety net from which the skier falls. Slower, he brushes
 * it and skis on. He had to run into it at more than 12 m/s before. */
export const NET_FALL_MS = 5;

/** Changes the travel of the skier along the slope: a net stands square to the
 * snow and pushes that way. Left to the level speed alone, the push let him go
 * on sinking at the speed of a slope he was no longer going down: he hit the
 * snow at up to 5 m/s. */
export function pushAlongSlope(s: SkierState, dvx: number, dvz: number, c: Course<"SG" | "SL" | "GS" | "DH">) {
  const [gx, gz] = gradient(s.x, s.z, c), up = gx * dvx + gz * dvz, m = s.mechanics;
  s.vx += dvx; s.vz += dvz; s.verticalSpeed += up;
  if (m) { m.vy += up; for (const ski of m.skis) ski.vy += up; }
}

/** The nets that he pushes, and what they do to him. True while they press on him. */
function inNets(s: SkierState, c: Course<"SG" | "SL" | "GS" | "DH">, dt: number) {
  if (safetyNet(s.x, s.z, c).edge < -NET_NEAR) { if (s.nets && !s.crashCause) s.nets = undefined; return false; }
  const p = { x: s.x, z: s.z, vx: s.vx, vz: s.vz, r: NET_BODY }, push = holdInNets(s.nets ??= [], p, TOTAL_MASS, c, dt, s.height >= NET_HIGH);
  s.x = p.x; s.z = p.z; if (push) pushAlongSlope(s, p.vx - s.vx, p.vz - s.vz, c);
  return push > 0;
}

/** Fixed-step rider, equipment contact and race collision dispatch. */
export function stepPhysics(
  s: SkierState,
  input: Controls,
  e: Equipment<"SG" | "SL" | "GS" | "DH">,
  c: Course<"SG" | "SL" | "GS" | "DH">,
  dt: number,
  snowGrip = 1,
  ice = 0,
  depth = 0,
  discipline: PhysicsDiscipline = c.id,
): void {
  if (!(dt > 0)) return;
  const speed = Math.hypot(s.vx, s.vz);
  if (s.crashCause) {
    // Body slide, no steering, ski edge force, jump or automatic recovery.
    s.gateCrashElapsed += dt;
    s.crashSecondaryCooldown=Math.max(0,(s.crashSecondaryCooldown??0)-dt);
    s.crashSecondaryShock=(s.crashSecondaryShock??0)*Math.exp(-5*dt);
    s.fallen = CRASH_SETTLE_SECONDS;
    s.balance = 0;
    s.edge = s.edgeLeft = s.edgeRight = 0;
    s.skid = 1;
    s.pressure = s.normalForceLeft = s.normalForceRight = 0;
    s.lateralAcceleration = 0;
    s.normalAcceleration=0; s.turnRadius=1e6;
    s.poleImpact=Math.max(0,s.poleImpact-dt*4.5);
    s.landingShock=Math.max(0,s.landingShock-dt*3.4);
    s.chatter=smooth(s.chatter,0,8,dt);
    const h = terrainHeight(s.x,s.z,c);
    const [gx,gz] = gradient(s.x,s.z,c);
    // Behind the nets nobody has groomed the snow.
    const deep=s.nets?Math.max(depth,Math.min(1,safetyNet(s.x,s.z,c).edge/2)):depth;
    if (s.height <= 0) {
      const v=slideVelocity(s.vx,s.vz,gx,gz,ice,deep,s.gateCrashElapsed,dt);
      s.vx=v.vx;s.vz=v.vz;
    }
    // A fallen athlete may briefly rebound uphill: race scoring is already
    // stopped, so the active skier's positive-Z constraint does not apply.
    const oldX=s.x,oldZ=s.z;
    s.x += s.vx*dt; s.z += s.vz*dt;
    // The racing branch used to bypass ALL safety nets after the first fall.
    // Keep the sliding body within the same curved piste envelope.
    const {vx,vz,verticalSpeed}=s;
    if((s.height<NET_HIGH||s.nets?.length)&&inNets(s,c,dt))secondaryImpact(s,safetyNet(s.x,s.z,c).side,Math.hypot(s.vx-vx,s.vz-vz)*.4);
    const net=safetyNet(s.x,s.z,c),give=net.edge>-NET_NEAR?netGive(s.z,c,net.side):0;
    if(give>0){
      secondaryImpact(s,net.side,stopInLane(s,net.nx,net.nz,give-net.edge)*.4);
      const back=Math.min(net.edge-give,Math.hypot(s.x-oldX,s.z-oldZ));
      if(back>0){s.x-=net.nx*back;s.z-=net.nz*back;}
    } else if(net.edge>give){
      const v=netVelocityAlong(s.vx,s.vz,net.nx,net.nz),back=net.edge-give+.025;
      s.x-=net.nx*back;s.z-=net.nz*back;
      s.vx=v.vx;s.vz=v.vz;
      secondaryImpact(s,net.side,v.normal/18);
    }
    // Over the snow the nets do not throw him up the slope: they hold him, and he comes down along them.
    if(s.height>0)s.verticalSpeed=Math.sign(verticalSpeed)*Math.max(0,Math.abs(verticalSpeed)-(s.height<NET_HIGH?CATCHES*Math.hypot(s.vx-vx,s.vz-vz):0));
    s.distance += Math.hypot(s.x-oldX,s.z-oldZ);
    const met=followSnow(s,h,s.height>0?s.verticalSpeed:gx*s.vx+gz*s.vz,
      {height:(x,z)=>terrainHeight(x,z,c),slope:(x,z)=>gradient(x,z,c)},suitFriction(ice,deep),dt);
    secondaryImpact(s,s.gateCrashSide,met/20);
    s.heading += s.yawRate*dt;
    s.yawRate *= Math.exp(-2.2*dt);
    stepFallenAthlete(s,c,dt);
    s.slip = Math.hypot(s.vx,s.vz);
    return;
  }
  const entryX = s.x, entryZ = s.z;
  const { maxShock,impactSpeed } = stepAthlete(s, input, e, c, dt, snowGrip, ice, depth, discipline);
  // Skis he sets across his way himself to brake do not throw him off balance.
  const slide = s.slip - Math.hypot(s.vx,s.vz) * Math.sin(Math.abs(s.mechanics?.attack ?? 0));
  const stress = Math.max(0, slide - 6) * .095 + Math.max(0, s.pressure - 3.8) * .12;
  s.balance = clamp(s.balance + (.20 - stress) * dt, 0, 1);
  const [impactGx,impactGz]=impactSpeed>9 && s.pressure>5?gradient(s.x,s.z,c):[0,0];
  const uphillImpact=speed>7 && impactGx*s.vx+impactGz*s.vz>speed;
  if (uphillImpact || (speed > 12 && maxShock >= .85 && (s.balance < .55 || s.skid > .70)))
    beginMajorCrash(s, "landing", Math.sign(s.edge) || 1, maxShock);
  else if (speed > 12 && s.balance <= .002 && s.skid > .7)
    beginMajorCrash(s, "edge", Math.sign(s.vx) || 1, .7);

  // The safety net applies an impact impulse only on entry. Its compliance
  // removes penetration over time even if a test starts across the boundary.
  // Same net geometry as the rendered nets and the course setter: the true
  // distance to the piste axis, pushed back along its outward normal.
  const net = safetyNet(s.x, s.z, c), side = net.side;
  const give = net.edge > -NET_NEAR ? netGive(s.z, c, net.side) : 0, penetration = net.edge - give;
  if (s.height < NET_HIGH) {
    if (net.edge > -NET_BODY && give > 0) {
      const into = s.vx * net.nx + s.vz * net.nz;
      if (into > 0) s.fallen = Math.max(s.fallen, .3);
      if (into > NET_FALL_MS || net.edge > NET_TANGLE) beginMajorCrash(s, "boundary", side, Math.min(1, speed / 36));
    }
    inNets(s, c, dt);
  }
  if (penetration > 0) {
    const nx = net.nx, nz = net.nz;
    const into = s.vx * nx + s.vz * nz;
    const impulse = Math.max(0, 1.30 * into) + Math.min(20, penetration * 46) * dt;
    const startGap = safetyNet(entryX, entryZ, c).edge - give;
    const remaining = dt * clamp(penetration / Math.max(1e-8, penetration - startGap), 0, 1);
    // Finish the fraction AFTER impact at the outgoing velocity.
    s.x -= impulse * nx * remaining;
    s.z -= impulse * nz * remaining;
    pushAlongSlope(s, -impulse * nx, -impulse * nz, c);
    if (into > 0) s.fallen = Math.max(s.fallen, .3);
    if (into > NET_FALL_MS) beginMajorCrash(s, "boundary", side, Math.min(1, speed / 36));
  }
  if (s.crashCause) {
    s.edge = s.edgeLeft = s.edgeRight = 0;
    s.normalForceLeft = s.normalForceRight = 0;
    s.balance = 0;
    s.skid = 1;
  }
  if (!Number.isFinite(s.x + s.z + s.heading + s.athlete!.hip))
    throw new Error("État physique invalide");
}
/** Accumulate real time, interpolate rendering, bound stalls without a spiral of death. */
export class FixedClock {
  accumulator = 0;
  advance(realDt: number, step: (dt: number) => void): number {
    this.accumulator += clamp(realDt, 0, 0.25);
    while (this.accumulator + 1e-10 >= FIXED_DT) {
      step(FIXED_DT);
      this.accumulator -= FIXED_DT;
    }
    return this.accumulator / FIXED_DT;
  }
  reset() {
    this.accumulator = 0;
  }
}
