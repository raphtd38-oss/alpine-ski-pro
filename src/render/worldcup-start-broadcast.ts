import { START_STANCE_Z } from "../game/start-gate";
/**
 * Original six-camera World Cup-inspired start director (seven TV stages
 * including the existing race camera). No proprietary graphics or footage.
 * Pure cinematic planner. NEVER modifies the 120 Hz ski simulation.
 */
export type StartShotName =
  "establishing" | "athlete-queue" | "coaches" |
  "technical-timing" | "starter-closeup" | "launch";
export interface StartBroadcastShot {
  id: number; name: StartShotName; caption: string;
  cameraX: number; cameraZ: number;
  heightAboveSnowM: number; focusX: number; focusZ: number;
  focusAboveSnowM: number; fovDeg: number;
}
const clamp = (v: number, a: number, b: number) =>
  Math.max(a, Math.min(b, Number.isFinite(v) ? v : a));

/** Racer 27 waits with his boots at START_STANCE_Z, his head .3 m ahead of
 * them and 1.3 to 1.6 m up, his hands .4 to .7 m ahead and 1.05 m up. */
const RACER=START_STANCE_Z;

const shots: ReadonlyArray<StartBroadcastShot> = [
  // 1. Inside the actual World-Cup start tent: frame the real athlete
  // and staff rather than a distant toy-sized cabin in a landscape.
  {id:0,name:"establishing",caption:"Cabine de départ",cameraX:1.48,cameraZ:.53,
    heightAboveSnowM:2.03,focusX:.05,focusZ:2.85,
    focusAboveSnowM:1.53,fovDeg:58},
  // 2. The NEXT competitor and independent 25-bone warm-up behind the racer.
  {id:1,name:"athlete-queue",caption:"Dossard 41 · Échauffement",cameraX:-.91,cameraZ:3.12,
    heightAboveSnowM:1.96,focusX:.75,focusZ:.07,
    focusAboveSnowM:.96,fovDeg:50},
  // 3. A genuine DISTINCT close-up on the lead coach's face and
  // ski jacket. Previous version repeated the queue angle identically.
  {id:2,name:"coaches",caption:"Les entraîneurs",cameraX:-1.04,cameraZ:1.35,
    heightAboveSnowM:1.89,focusX:-2.22,focusZ:.54,
    focusAboveSnowM:1.54,fovDeg:39},
  // 4. The live display on the face of the box, with the racer it counts
  // down for getting set in the gate beside it.
  {id:3,name:"technical-timing",caption:"Chronométrage",cameraX:-1.6,cameraZ:RACER+4.77,
    heightAboveSnowM:1.70,focusX:-1.35,focusZ:RACER-.23,
    focusAboveSnowM:1.55,fovDeg:32},
  // 5. The racer behind the wand, from his helmet to his boots: he rocks back
  // on his poles, then drives over them.
  {id:4,name:"starter-closeup",caption:"Dossard 27 · Au portillon",cameraX:1.5,cameraZ:RACER+2.77,
    heightAboveSnowM:1.25,focusX:.05,focusZ:RACER+.27,
    focusAboveSnowM:1.05,fovDeg:34},
  // 6. Beside the ramp: he opens the wand and grows towards the camera, which
  // pans with him through his first pushes.
  {id:5,name:"launch",caption:"Dossard 27 · En piste",cameraX:-3.6,cameraZ:RACER+5.4,
    heightAboveSnowM:1.50,focusX:0,focusZ:RACER+.4,
    focusAboveSnowM:.95,fovDeg:37},
] as const;

/** Ten real seconds of continuous prestart coverage, with five unhurried
 * camera shots and a sixth LAUNCH shot after GO. Last three seconds form the
 * genuine 3–2–1 countdown; timing wand/race physics remain untouched. */
export function planStartBroadcast(
  startPhase: number | undefined, z: number,
): StartBroadcastShot | null {
  if(startPhase===undefined || !Number.isFinite(startPhase) ||
    !Number.isFinite(z) || z>=16 || startPhase<-10.02 || startPhase>=2.1)
    return null;
  const phase=clamp(startPhase,-10,2.1);
  // Real elapsed 0..10 seconds:
  // 0.0–2.0  establishing / full compact start facade
  // 2.0–4.6  waiting athlete / independent body warmup
  // 4.6–7.0  coaches / encouragement (full-time, not sped-up)
  // 7.0–8.2  official timing / final beep prelude
  // 8.2–10   starter / final concentration and 3–2–1 GO
  // Three deliberately distinct compositions in the opening beat. The
  // front elevation is inspired by the real Cortina World Cup start facade.
  const shot=phase< -9.25 ? {...shots[0], cameraX:0, cameraZ:9.0,
      heightAboveSnowM:3.1, focusZ:3.25, focusAboveSnowM:1.55, fovDeg:60} :
    phase< -8.60 ? {...shots[0], id:6, caption:"Dossard 27 · Concentration",
      cameraX:.62,cameraZ:RACER+1.47,heightAboveSnowM:1.58,
      focusX:.02,focusZ:RACER+.27,focusAboveSnowM:1.60,fovDeg:26} :
    phase< -8.0 ? {...shots[0], id:7, caption:"Dossard 27 · Préparation",
      cameraX:-1.15,cameraZ:RACER+1.67,heightAboveSnowM:.60,
      focusX:.05,focusZ:RACER+.32,focusAboveSnowM:.66,fovDeg:40} :
    phase< -5.4 ? shots[1] :
    phase< -3.0 ? shots[2] :
    phase< -1.8 ? shots[3] :
    phase<0 ? shots[4] : shots[5];
  if(shot.name==="launch"){
    // The camera pans with him and opens its lens as he comes closer.
    const gone=clamp(z,0,16)-RACER, q=clamp(gone/6,0,1);
    return {...shot,focusZ:shot.focusZ+gone,
      cameraZ:shot.cameraZ+gone*.08, fovDeg:shot.fovDeg+9*q*q*(3-2*q)};
  }
  return {...shot};
}
