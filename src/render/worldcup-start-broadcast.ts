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
  // 4. Official control table, live A+B display and true start wand.
  // Official live display is outdoors on the face of the box:
  // photograph the actual LED screen instead of a blank indoor tablet.
  {id:3,name:"technical-timing",caption:"Chronométrage",cameraX:-1.14,cameraZ:5.85,
    heightAboveSnowM:2.02,focusX:-3.12,focusZ:3.45,
    focusAboveSnowM:1.85,fovDeg:36},
  // 5. Real player concentration behind the contact wand.
  {id:4,name:"starter-closeup",caption:"Dossard 27 · Au portillon",cameraX:.46,cameraZ:4.64,
    heightAboveSnowM:1.97,focusX:0,focusZ:3.0,
    focusAboveSnowM:1.53,fovDeg:43},
  // 6. Crossing the real wand and the first two push cycles.
  {id:5,name:"launch",caption:"Dossard 27 · En piste",cameraX:-5.3,cameraZ:8.75,
    heightAboveSnowM:3.20,focusX:0,focusZ:4.32,
    focusAboveSnowM:1.10,fovDeg:42},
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
    phase< -8.60 ? {...shots[0], id:6, caption:"Cabine de départ · Casque",
      cameraX:.28,cameraZ:4.54,heightAboveSnowM:1.68,
      focusX:0,focusZ:3,focusAboveSnowM:1.57,fovDeg:29} :
    phase< -8.0 ? {...shots[0], id:7, caption:"Cabine de départ · Préparation",
      cameraX:.72,cameraZ:4.56,heightAboveSnowM:1.48,
      focusX:0,focusZ:3,focusAboveSnowM:1.11,fovDeg:43} :
    phase< -5.4 ? shots[1] :
    phase< -3.0 ? shots[2] :
    phase< -1.8 ? shots[3] :
    phase<0 ? shots[4] : shots[5];
  if(shot.name==="launch"){
    const follow=clamp(z,0,12);
    const q=clamp((phase-1.45)/.65,0,1);
    const blend=q*q*(3-2*q);
    return {...shot,focusZ:shot.focusZ+follow*.76,
      cameraZ:shot.cameraZ+follow*.48, fovDeg:shot.fovDeg+9*blend};
  }
  return {...shot};
}
