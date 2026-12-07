import { clamp, type SkierState } from "./types";

/**
 * Pure visual snow-contact model for the two skis.
 * The 120 Hz ski physics, collision detection and race time are unchanged.
 * Returns where displaced snow should appear and how wide an edge mark is.
 */
export type SnowSkiSide = -1 | 1;
export type SnowContactState = Pick<SkierState,
  "edge" | "load" | "pressure" | "slip" | "skid" | "height">;

export interface SkiSnowMark {
  visible: boolean;
  outside: boolean;
  load: number;
  halfWidthM: number;
  ridgeOffsetM: number;
  ridgeHalfWidthM: number;
  ridgeHeightM: number;
}

export function skiSnowMark(
  state: SnowContactState,
  side: SnowSkiSide,
): SkiSnowMark {
  const grounded = Number.isFinite(state.height) && state.height < 0.05;
  const edge = clamp(Math.abs(state.edge), 0, 1.1) / 1.1;
  const pressure = clamp(state.pressure, 0.5, 1.6);
  const skid = clamp(state.skid, 0, 1);
  const outside = (state.edge >= 0 ? -1 : 1) === side;
  const weight = clamp(state.load, 0, 1);
  // A stronger carve loads the outside ski, lightening the inside line.
  // Physics stores LEFT-ski load (0..1), not "outside" load.
  // A right-hand carve must correctly pressurize the right ski as well.
  const load = clamp(side === -1 ? weight : 1 - weight, 0.08, 0.96);
  const compression = clamp(load * pressure * (0.3 + edge * 0.7), 0, 1.5);
  return {
    visible: grounded,
    outside,
    load,
    // One clean cut on hardpack, wider displaced powder if skidding.
    halfWidthM: clamp(0.012 + compression * 0.020 + skid * 0.016,
      0.012, 0.063),
    ridgeOffsetM: side * (0.032 + skid * 0.008 + edge * 0.007),
    ridgeHalfWidthM: clamp(0.010 + compression * 0.007 + skid * 0.006,
      0.010, 0.033),
    ridgeHeightM: 0.009 + compression * 0.017,
  };
}

export interface SnowPlumeSource {
  skiSide: SnowSkiSide;
  xOffsetM: number;
  strength: number;
  liftMps: number;
  radiusM: number;
}

/** Visible spray emanates from the weighted downhill edge, not the pelvis. */
export function snowPlumeSource(
  state: SnowContactState,
  particleIndex: number,
  speed: number,
  random01: number,
): SnowPlumeSource {
  const outside: SnowSkiSide = state.edge >= 0 ? -1 : 1;
  const skiSide: SnowSkiSide = particleIndex % 5 === 0
    ? (outside === -1 ? 1 : -1) : outside;
  const mark = skiSnowMark(state, skiSide);
  const r = clamp(random01, 0, 1);
  const speedFactor = clamp(speed / 30, 0, 1.7);
  return {
    skiSide,
    xOffsetM: skiSide * 0.18 + (r - 0.5) * 0.1,
    strength: clamp((0.14 + mark.load * 0.95) *
      (0.55 + clamp(state.pressure, 0.35, 1.65) * 0.45) *
      (0.68 + clamp(state.skid, 0, 1) * 0.50), 0.08, 1.4),
    liftMps: 0.16 + mark.load * 1.20 +
      speedFactor * (0.22 + 0.12 * clamp(state.skid, 0, 1)),
    radiusM: 0.009 + r * 0.024 + mark.load * 0.019,
  };
}

/** Broad lateral powder cloud when the racer slides after a fabric crash. */
export function crashSnowEnergy(gateCrashElapsed: number, speed?:number, severity=1, secondaryShock=0): number {
  if(speed!==undefined){
    if(gateCrashElapsed<0 || !Number.isFinite(gateCrashElapsed+speed+severity) || speed<.5) return 0;
    const impact=Math.exp(-gateCrashElapsed*2.4)*clamp(severity,0,1);
    const slide=clamp(speed/17,0,1.3);
    return (1.45*impact+.65+clamp(secondaryShock,0,1)*.9)*slide;
  }
  if (!Number.isFinite(gateCrashElapsed) ||
    gateCrashElapsed < 0 || gateCrashElapsed > 2.1) return 0;
  const phase = 1 - gateCrashElapsed / 2.1;
  return 1.5 * phase * phase + 0.3 * phase;
}

/** Snow displaced by the body, aligned with the actual slide velocity.
 * random inputs remain deterministic with the renderer's seeded RNG. */
export function bodySnowVelocity(vx:number,vz:number,r:number,lift:number,energy:number){
  const speed=Math.hypot(vx,vz);
  if(speed<.5)return {x:0,y:0,z:0};
  const forwardX=vx/speed,forwardZ=vz/speed;
  const spread=(clamp(r,0,1)-.5)*(2.2+Math.min(3,energy*2));
  const trail=Math.min(5,.7+speed*.14);
  return {x:-forwardX*trail+forwardZ*spread,
    y:.45+clamp(lift,0,1)*1.3+Math.min(.9,energy*.45),
    z:-forwardZ*trail-forwardX*spread};
}
