import {
  clamp,
  smooth,
  type SkierState,
  type Controls,
  type Course,
  type Equipment,
} from "./types";
import { gradient, terrainHeight, courseCenterX, courseNetX } from "./course";
import { stepAthlete, stepFallenAthlete } from "./athlete/dynamics";
import { ATHLETE_MASS } from "./athlete/anatomy";
import { SKI_SYSTEM_MASS } from "./athlete/ski";
import { type PhysicsDiscipline } from "./discipline-physics";
import { beginMajorCrash, secondaryImpact, CRASH_MAX_SECONDS, CRASH_SETTLE_SECONDS } from "./crash";
import { slideVelocity,netVelocity } from "./crash-slide";
import { gateLocal, gateWorld } from "./gate-frame";
import { BANNER_PANEL_WIDTH_M } from "./banner-contact";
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
    if (s.height <= 0) {
      const v=slideVelocity(s.vx,s.vz,gx,gz,ice,depth,s.gateCrashElapsed,dt);
      s.vx=v.vx;s.vz=v.vz;
    }
    // A fallen athlete may briefly rebound uphill: race scoring is already
    // stopped, so the active skier's positive-Z constraint does not apply.
    const oldX=s.x,oldZ=s.z;
    s.x += s.vx*dt; s.z += s.vz*dt;
    // The racing branch used to bypass ALL safety nets after the first fall.
    // Keep the sliding body within the same curved piste envelope.
    const centre=courseCenterX(s.z,c),bound=Math.max(.5,courseNetX(s.z,s.x-centre,c)-.7);
    if(Math.abs(s.x-centre)>bound){
      const side=Math.sign(s.x-centre)||1;
      const slope=(courseCenterX(s.z+.5,c)-courseCenterX(s.z-.5,c));
      const v=netVelocity(s.vx,s.vz,side,slope);
      s.x=centre+side*(bound-.025);
      s.vx=v.vx;s.vz=v.vz;
      secondaryImpact(s,side,v.normal/18);
    }
    const barrier=s.crashBarrier;
    if(barrier){
      const {gate,side,entry}=barrier;
      const local=gateLocal(gate,s);
      const depth=side*local.x-gate.width/2;
      if(depth<-.28 || depth>BANNER_PANEL_WIDTH_M+.28 || s.height>2.05) s.crashBarrier=undefined;
      else if(entry*(local.z+.04)<.20){
        const position=gateWorld(gate,local.x,-.04+entry*.20);
        s.x=position.x;s.z=position.z;
        const v=gateLocal(gate,{x:gate.x+s.vx,z:gate.z+s.vz});
        const tangent=gateWorld(gate,v.x,entry*Math.max(0,entry*v.z));
        s.vx=tangent.x-gate.x;s.vz=tangent.z-gate.z;
      }
    }
    s.distance += Math.hypot(s.x-oldX,s.z-oldZ);
    if (s.height > 0) {
      s.height = Math.max(0,h+s.height+s.verticalSpeed*dt-4.905*dt*dt-terrainHeight(s.x,s.z,c));
      const impact=s.verticalSpeed-9.81*dt;
      if(s.height<=0)secondaryImpact(s,s.gateCrashSide,Math.max(0,-impact)/20);
      s.verticalSpeed = s.height > 0 ? impact : 0;
    }
    s.heading += s.yawRate*dt;
    s.yawRate *= Math.exp(-2.2*dt);
    stepFallenAthlete(s,c,dt);
    if (s.gateCrashElapsed >= CRASH_MAX_SECONDS && s.height <= 0) s.vx = s.vz = 0;
    s.slip = Math.hypot(s.vx,s.vz);
    return;
  }
  const entryX = s.x, entryZ = s.z;
  const { maxShock,impactSpeed } = stepAthlete(s, input, e, c, dt, snowGrip, ice, depth, discipline);
  const stress = Math.max(0, s.slip - 6) * .095 + Math.max(0, s.pressure - 3.8) * .12;
  s.balance = clamp(s.balance + (.20 - stress) * dt, 0, 1);
  const [impactGx,impactGz]=impactSpeed>9 && s.pressure>5?gradient(s.x,s.z,c):[0,0];
  const uphillImpact=speed>7 && impactGx*s.vx+impactGz*s.vz>speed;
  if (uphillImpact || (speed > 12 && maxShock >= .85 && (s.balance < .55 || s.skid > .70)))
    beginMajorCrash(s, "landing", Math.sign(s.edge) || 1, maxShock);
  else if (speed > 12 && s.balance <= .002 && s.skid > .7)
    beginMajorCrash(s, "edge", Math.sign(s.vx) || 1, .7);

  // The safety net applies an impact impulse only on entry. Its compliance
  // removes penetration over time even if a test starts across the boundary.
  const centre = courseCenterX(s.z, c);
  const side = Math.sign(s.x - centre);
  const penetration = Math.abs(s.x - centre) - (courseNetX(s.z, side, c) - .7);
  if (penetration > 0) {
    const slope = courseCenterX(s.z + .5, c) - courseCenterX(s.z - .5, c);
    const scale = 1 / Math.hypot(1, slope);
    const nx = side * scale, nz = -side * slope * scale;
    const into = s.vx * nx + s.vz * nz;
    const impulse = Math.max(0, 1.30 * into) + Math.min(20, penetration * 46) * dt;
    const startGap = side * (entryX - courseCenterX(entryZ, c)) - (courseNetX(entryZ, side, c) - .7);
    const remaining = dt * clamp(penetration / Math.max(1e-8, penetration - startGap), 0, 1);
    // Finish the fraction AFTER impact at the outgoing velocity.
    s.x -= impulse * nx * remaining;
    s.z -= impulse * nz * remaining;
    s.vx -= impulse * nx;
    s.vz -= impulse * nz;
    if (into > 0) s.fallen = Math.max(s.fallen, .3);
    if (into > 12 && speed > 18) beginMajorCrash(s, "boundary", side, Math.min(1, speed / 36));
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
