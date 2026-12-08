import {
  clamp,
  smooth,
  angleDiff,
  type SkierState,
  type Controls,
  type Course,
  type Equipment,
} from "./types";
import { gradient, terrainHeight, courseCenterX } from "./course";
import { shouldLaunchAtCrest } from "./superg";
import { landingNormalImpact, landingAbsorptionStep } from "./landing-absorption";
import { DISCIPLINE_PHYSICS, dragArea, outsideLoadTarget, type PhysicsDiscipline } from "./discipline-physics";
import {
  nextSkid,
  passiveSnowReaction,
  pressureGripFactor,
  skidGripFactor,
  softSnowDrag,
  softSnowGripFactor,
  tiltGripFactor,
} from "./carving";
export const FIXED_DT = 1 / 120;
/** Athlete + boots/skis/poles. SI constants; tuning, not measured athlete data. */
export const SKIER_MASS_KG = 88;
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
  landingImpulseRemaining: 0,
  fallen: 0,
  gateCrashElapsed: -1,
  gateCrashSide: 0,
  gateCrashSeverity: 0,
  jumpHeld: false,
  distance: 0,
});
/** SI units. A constrained surface particle plus independent ski heading/edge state.
 * Carve force changes momentum; heading never directly overwrites the velocity.
 * Not a rigid-body/race-certified biomechanical solver. */
export function stepPhysics(
  s: SkierState,
  input: Controls,
  e: Equipment,
  c: Course,
  dt: number,
  snowGrip = 1,
  ice = 0,
  depth = 0,
  discipline: PhysicsDiscipline = c.id,
): void {
  const profile = DISCIPLINE_PHYSICS[discipline];
  const speed = Math.hypot(s.vx, s.vz);
  const lengthFactor = Math.sqrt(e.length / 1.65);
  const grounded = s.height <= 0;
  const previousHeading = s.heading;
  const target = clamp(input.steer, -1, 1) * (input.brake ? 0.35 : profile.maxEdgeRad);
  const response = (e.response * (0.7 + e.stiffness * 0.3)) / lengthFactor * profile.edgeResponse;
  // The two edges roll continuously through flat; the inside ski is lighter
  // and slightly flatter. These exact angles feed both forces and the rig.
  s.edgeLeft = smooth(s.edgeLeft, target * (target >= 0 ? 1 : 0.89), response, dt);
  s.edgeRight = smooth(s.edgeRight, target * (target <= 0 ? 1 : 0.89), response, dt);
  s.edge = s.edgeLeft * s.load + s.edgeRight * (1 - s.load);
  // Previous fixed-step load is used by the ski force model; the new
  // load is solved after the current contact force and landing are known.
  const outsideLoad = 0.5 + Math.abs(s.load - 0.5);
  // Fine hard-snow chatter is a filtered contact signal, not random physics:
  // render FPS and playback cannot change the path taken through a gate.
  const hardSnow = clamp((1.055 - snowGrip) / 0.27, 0, 1);
  const edgePressure = clamp(Math.abs(s.edge) / 0.9, 0, 1);
  const hardSurface = clamp(Math.max(hardSnow, ice * (1 - depth)), 0, 1);
  s.chatter = smooth(s.chatter,
    s.height < 0.005
      ? hardSurface * edgePressure * clamp((speed - 8) / 26, 0, 1)
      : 0, 13, dt);
  // Timeline for the visual fall is driven by fixed-step physics, not the
  // rendering framerate; replay/screenshot timing remains deterministic.
  if (s.gateCrashElapsed >= 0) {
    s.gateCrashElapsed += dt;
    if (s.gateCrashElapsed >= 3.15) s.gateCrashElapsed = -1;
  }
  s.poleImpact = Math.max(0, s.poleImpact - dt * 4.5);
  s.landingShock = Math.max(0, s.landingShock - dt * 3.4);
  s.flex = smooth(
    s.flex,
    clamp(
      (Math.abs(s.edge) * outsideLoad * ((speed * speed) / 180)) / e.stiffness * profile.flexScale * (grounded ? clamp(s.pressure, 0, 1.5) : 0),
      0,
      1.4,
    ),
    9,
    dt,
  );
  const [gx, gz] = gradient(s.x, s.z, c);
  const gravityScale = 9.81 / (1 + gx * gx + gz * gz);
  // Deterministic relief-induced loading: compressions press the skis in,
  // while convex crests lighten the edges. Capped for forgiving gameplay.
  const h = terrainHeight(s.x, s.z, c);
  // Directional curvature along actual travel, including crossfall. Evaluating
  // along Z alone gave wrong loading and takeoff when traversing the piste.
  const dx = speed > 0.1 ? s.vx / speed : 0;
  const dz = speed > 0.1 ? s.vz / speed : 1;
  const curvature =
    (terrainHeight(s.x + dx * 1.5, s.z + dz * 1.5, c) - 2 * h +
      terrainHeight(s.x - dx * 1.5, s.z - dz * 1.5, c)) / 2.25;
  const normalScale = Math.sqrt(1 + gx * gx + gz * gz);
  const support = Math.max(0, (9.81 + speed * speed * curvature) / normalScale);
  s.normalAcceleration = grounded ? support : 0;
  s.pressure = grounded ? smooth(s.pressure,
    clamp(support / 9.81, 0, 2.8), 16, dt) : 0;
  let ax = -gx * gravityScale,
    az = -gz * gravityScale;
  if (s.fallen > 0) {
    s.fallen = Math.max(0, s.fallen - dt);
    s.edge = smooth(s.edge, 0, 5, dt);
    ax -= s.vx * 1.8;
    az -= s.vz * 1.8;
    s.balance = smooth(s.balance, 1, 1, dt);
    s.skid = smooth(s.skid, 0, 4, dt);
    s.lateralAcceleration = smooth(s.lateralAcceleration, 0, 12, dt);
  } else {
    const desiredCurvature =
      (Math.sin(s.edge) *
        (0.5 + e.stiffness * 0.5) *
        (0.82 + outsideLoad * 0.22)) /
      Math.max(4, (e.radius * Math.cos(s.edge)) / (1 + s.flex * 0.12));
    const baseGrip =
      (9.81 * 1.62 * e.grip * snowGrip * lengthFactor * profile.gripScale *
        (0.94 + outsideLoad * 0.095)) /
      Math.sqrt(1 + gx * gx + gz * gz);
    const rawSidecutDemand = speed * speed * desiredCurvature;
    // A ski cannot generate lateral reaction without support. Preserve the
    // tuned full-contact cap, but taper it to zero as the crest unloads.
    const contactSupport = clamp(support / Math.max(.1,9.81 / normalScale),0,1);
    const gripLimit = baseGrip * contactSupport *
      tiltGripFactor(s.edge) *
      skidGripFactor(s.skid) *
      pressureGripFactor(s.pressure) *
      softSnowGripFactor(depth);
    // At race speed the effective radius grows with available snow grip.
    // A full edge must not automatically create impossible 3-4g forces.
    // Keep reserve grip for correcting the actual ski-heading slip angle.
    const carveBudget = gripLimit * (0.82 + 0.13 *
      Math.min(1, Math.abs(s.edge)));
    const lateral = clamp(rawSidecutDemand, -carveBudget, carveBudget);
    const contact = grounded && support > .01 ? 1 : 0;
    s.heading = contact ? clamp(
      s.heading + ((contact * lateral) / Math.max(3, speed)) * dt,
      -1.28,
      1.28,
    ) : s.heading;
    s.heading += contact *
      angleDiff(Math.atan2(s.vx, Math.max(0.01, s.vz)), s.heading) * 0.22 * dt;
    const nx = Math.cos(s.heading),
      nz = -Math.sin(s.heading);
    const sideVelocity = s.vx * nx + s.vz * nz;
    const excessiveDemand = Math.max(0,
      Math.abs(rawSidecutDemand) / Math.max(1, gripLimit) - 1.65);
    // A clean pressured edge tracks. Skid follows actual lateral slip,
    // overload on ice and braking, not the unachievable sidecut estimate.
    s.skid = grounded ? nextSkid(s.skid,
      Math.abs(sideVelocity) * 2.1 + excessiveDemand * gripLimit * 0.26 +
      (input.brake ? gripLimit * 1.35 : 0),
      gripLimit, dt) : smooth(s.skid,0,6,dt);
    const edgeGrip = (input.brake ? 0.5 : 1) * e.grip * snowGrip;
    const alignment = clamp(
      -sideVelocity * (2.4 * edgeGrip),
      -gripLimit,
      gripLimit,
    );
    const totalLateral = clamp(lateral + alignment, -gripLimit, gripLimit);
    // Prevent the steering reaction from injecting translational energy.
    // Gravity and explicit start impulses can accelerate the athlete; passive
    // snow cannot. Keep the existing grip budget and report the applied force.
    const [snowAx,snowAz] = passiveSnowReaction(s.vx,s.vz,nx*totalLateral*contact,nz*totalLateral*contact);
    ax += snowAx;
    az += snowAz;
    s.lateralAcceleration = smooth(
      s.lateralAcceleration, snowAx*nx+snowAz*nz, 17, dt);
    // When edge demand exceeds grip, part of the intended carve becomes a
    // controlled lateral skid. It costs speed and is audible/visible to players.
    // The grip budget caps lateral force rather than rotating the velocity.
    const gripOverflow = Math.max(0,
      Math.abs(rawSidecutDemand) - gripLimit * 1.65) /
      Math.max(1, gripLimit);
    const skidSpeed = Math.abs(sideVelocity) +
      Math.min(12, gripOverflow * speed * 0.13) +
      s.skid * speed * 0.035 +
      (input.brake ? speed * 0.25 : 0);
    s.slip = smooth(s.slip, grounded ? skidSpeed : 0, 8, dt);
    const drag = 0.5 * AIR_DENSITY * dragArea(profile, input.tuck, s.edge, input.brake) / SKIER_MASS_KG * speed;
    // A clean carve preserves speed; excessive sideways scraping loses it.
    const edgeScrub = clamp(
      Math.abs(sideVelocity) * 0.0018 + gripOverflow * 0.0035,
      0,
      0.035,
    );
    const friction = (input.brake ? 0.48 : 0.012) +
      (1 - edgeGrip) * 0.015 + edgeScrub +
      softSnowDrag(depth, speed);
    ax -= s.vx * (drag + friction);
    az -= s.vz * (drag + friction);
    // Balance responds to actual lateral control loss, not raw geometry.
    const stress = Math.max(0,
      Math.abs(sideVelocity) * 2.4 * edgeGrip / Math.max(1, gripLimit) - 0.72) +
      s.skid * 0.42;
    s.balance = clamp(
      // Snow slip cannot destabilise a skier who is not touching snow.
      s.balance + (grounded ? (0.22 - stress * (1 - e.stability * 0.6) * 0.55) : 0) * dt,
      0,
      1,
    );
    if (s.balance <= 0) s.fallen = 2.5;
  }
  // Flight uses WORLD vertical velocity. A convex crest can outrun the
  // normal force at SG speed: the terrain falls away under the skis.
  const manualTakeoff = input.jump && !s.jumpHeld &&
    s.height === 0 && speed > 3 && s.fallen <= 0;
  const automaticTakeoff = s.z - s.lastTakeoffZ > 30 &&
    s.fallen <= 0 &&
    shouldLaunchAtCrest(c.id, speed, curvature, s.height === 0);
  const takeoff = manualTakeoff || automaticTakeoff;
  if (takeoff) {
    const surfaceVy = gx * s.vx + gz * s.vz;
    // Manual jump retains its previous 2.5 m/s pop. Natural rollers add only
    // a little clearance; most airtime comes from the real shape of the slope.
    // The skier actively extends at the crest: enough clearance to leave
    // the snow at race speed, but only a fraction of a manual jump impulse.
    const terrainExtension = clamp(
      0.65 + Math.max(0, -curvature * speed * speed / 9.81) * 0.46,
      0.65, 1.17,
    );
    s.verticalSpeed = surfaceVy +
      (manualTakeoff ? 2.5 : terrainExtension);
    s.lastTakeoffZ = s.z;
  }
  s.jumpHeld = input.jump;
  if (s.height > 0 || takeoff) {
    s.landingImpulseRemaining = 0;
    s.lateralAcceleration = 0;
    s.pressure = 0;
    s.normalAcceleration = 0;
    // No invisible snow-particle acceleration while airborne.
    const airDrag = 0.5 * AIR_DENSITY * dragArea(profile, input.tuck, 0, input.brake) /
      SKIER_MASS_KG * speed;
    ax = -s.vx * airDrag;
    az = -s.vz * airDrag;
  }
  s.vx += ax * dt;
  s.vz = Math.max(0, s.vz + az * dt);
  const oldZ = s.z;
  s.x += s.vx * dt;
  s.z += s.vz * dt;
  s.distance += Math.hypot(s.vx, s.vz) * dt;
  if (s.height > 0 || takeoff) {
    const groundAfter = terrainHeight(s.x, s.z, c);
    const newWorldY = h + s.height +
      s.verticalSpeed * dt - 4.905 * dt * dt;
    s.verticalSpeed -= 9.81 * dt;
    s.height = newWorldY - groundAfter;
    if (s.height <= 0) {
      s.height = 0;
      const newSlope = gradient(s.x, s.z, c);
      const surfaceVy = newSlope[0] * s.vx + newSlope[1] * s.vz;
      // Only a closing normal velocity creates impact, not a separating
      // velocity or the vertical component caused solely by the piste grade.
      const normalImpact = landingNormalImpact(s.verticalSpeed,surfaceVy,newSlope[0],newSlope[1]);
      s.landingShock = clamp(normalImpact / 11,0,1);
      s.landingImpulseRemaining = Math.min(11,normalImpact);
      // Restore resting support in the very tick of touchdown; before this
      // fix the feet touched snow while both force sensors still read zero.
      s.normalAcceleration = 9.81 / Math.hypot(1,...newSlope);
      s.pressure = smooth(0,clamp(s.normalAcceleration/9.81,0,2.8),16,dt);
      s.verticalSpeed = 0;
    }
  }
  // Approximate the impulse distributed through compliant boots and legs.
  // This is a bounded normal-load/animation model; the particle's vertical
  // position is already constrained by touchdown, so do not apply it again
  // as an acceleration to the world trajectory.
  if(s.height===0 && (s.landingImpulseRemaining ?? 0)>0){
    const absorption=landingAbsorptionStep(s.landingImpulseRemaining ?? 0,dt);
    s.landingImpulseRemaining=absorption.remaining;
    s.normalAcceleration+=absorption.extraAcceleration;
    s.pressure=clamp(s.pressure+(1-Math.exp(-16*dt))*absorption.extraAcceleration/9.81,0,2.8);
  }
  // Damped leg suspension driven by support and impact, independent of FPS.
  // The bounded spring is a compliant-body approximation, not extra propulsion.
  const suspensionTarget = s.height > 0 ? 0.07 : clamp(
    (s.pressure - 1) * 0.045 + Math.abs(s.lateralAcceleration) * 0.0025 +
    s.landingShock * 0.16, -0.035, 0.19);
  const omega = profile.suspensionOmega;
  s.suspensionVelocity += (omega * omega * (suspensionTarget - s.suspension) -
    2 * omega * s.suspensionVelocity) * dt;
  s.suspension = clamp(s.suspension + s.suspensionVelocity * dt, -0.04, 0.20);
  const normalForce = s.height > 0 ? 0 : SKIER_MASS_KG * s.normalAcceleration;
  const targetLoad = outsideLoadTarget(s.edge, s.lateralAcceleration, normalForce / SKIER_MASS_KG, s.skid, profile);
  s.load = smooth(s.load, targetLoad, profile.loadResponse, dt);
  s.normalForceLeft = normalForce * s.load;
  s.normalForceRight = normalForce * (1 - s.load);
  s.yawRate = angleDiff(s.heading, previousHeading) / dt;
  // Light inside ski follows a slightly wider direction; no independent
  // fake steering is added by the renderer. Angles remain in radians.
  const toe = 0.015 * Math.sin(s.edge);
  s.skiYawLeft = s.heading + (s.edge < 0 ? toe : 0);
  s.skiYawRight = s.heading + (s.edge > 0 ? toe : 0);
  s.turnRadius = Math.abs(s.lateralAcceleration) > 0.01
    ? (s.vx * s.vx + s.vz * s.vz) / Math.abs(s.lateralAcceleration) : 1e6;
  const bound = c.width / 2 - 0.7;
  const centre = courseCenterX(s.z, c);
  if (Math.abs(s.x - centre) > bound) {
    if (c.id === "SG") {
      // A safety net dissipates momentum and returns the racer INSIDE the
      // turning piste. Snapping exactly onto a moving border used to apply
      // the 35% penalty every 120-Hz tick, trapping athletes indefinitely.
      const side = Math.sign(s.x - centre) || 1;
      s.x = centre + side * (bound - 1.5);
      s.vx = -side * Math.max(5, Math.abs(s.vx) * 0.4);
      s.vz = Math.max(6, s.vz * 0.86);
      s.fallen = Math.max(s.fallen, 0.3);
      s.balance = Math.max(s.balance, 0.65);
    } else {
      s.x = centre + clamp(s.x - centre, -bound, bound);
      s.vx *= -0.15;
      s.vz *= 0.65;
      s.fallen = 1.5;
      s.balance = 0.5;
    }
  }
  if (!Number.isFinite(s.z) || s.z < oldZ)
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
