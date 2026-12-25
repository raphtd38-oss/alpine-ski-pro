import type { Who } from "./people/cast";

/**
 * Staff of the start: who stands where, and what each does while the start is
 * filmed. The people and their recorded gestures are those of people.glb
 * (docs/PERSONNES.md); this file only tells them when to play.
 */
export type StaffTVRole = "coach" | "referee" | "camera";
export type HumanTVClip = "Idle" | "Cheer" | "Wave" | "Think" | "Phone";

export function staffTVClip(
  role: StaffTVRole,
  performer: number,
  startPhase: number | undefined,
): HumanTVClip {
  const phase = startPhase !== undefined && Number.isFinite(startPhase)
    ? startPhase : -11;
  if (role === "camera") return "Idle";
  if (role === "referee") return "Phone";
  // The second coach talks the course over, then claps as the racer leaves.
  if (performer >= 1.5) return phase > .1 && phase < 4 ? "Cheer" : "Think";
  // Give the full COACHES television segment (~2.4s) to real gestures.
  // This extends actor screen time, NOT animation speed or frame rate.
  if (phase > -5.75 && phase < -2.92) return "Cheer";
  // A separate restrained wave before the real portillon impulse.
  if (phase > -.84 && phase < .37) return "Wave";
  return "Idle";
}

/** Places in the start frame: x across, z down the start axis (m), and where each one faces (degrees). */
export const START_STAFF: readonly { who: Who; role: StaffTVRole; performer: number; x: number; z: number; facing: number; clips: Partial<Record<HumanTVClip, string>> }[] = [
  // Filmed from close by for the segment on the coaches.
  { who: "coach", role: "coach", performer: 1, x: -2.22, z: .54, facing: 125, clips: { Idle: "idle", Cheer: "cheer", Wave: "wave" } },
  { who: "assistant", role: "coach", performer: 2, x: -2.82, z: 2.20, facing: 58, clips: { Think: "talk", Cheer: "clap" } },
  { who: "starter", role: "referee", performer: 0, x: 2.25, z: 1.42, facing: -68, clips: { Phone: "radio" } },
  { who: "operator", role: "camera", performer: 3, x: 4.65, z: 4.36, facing: -35, clips: { Idle: "calm" } },
];

/** The physiotherapist crosses the rear aisle, from one side of the picture to the other. */
const PASS = { from: -1.42, z: -.82, start: -9.45, seconds: 4.8, speed: 1.01 } as const;
/** Where they are for a phase of the start, and metres walked; null out of the picture. */
export function physioPass(startPhase: number | undefined) {
  const time = (startPhase ?? -Infinity) - PASS.start;
  if (!(time >= 0 && time < PASS.seconds)) return null;
  const walked = time * PASS.speed;
  return { x: PASS.from + walked, z: PASS.z, walked };
}

/** Kept for its provenance and for inspection in development; never in the scene. */
export const HUMAN_START_ASSETS = Object.freeze({
  skier: "artwork/references/waiting-skier-assetsmith.glb",
  skierSha256: "4bede6e0266f5343fd375868c1c8a0e5a4840ddff19290e136a620951300dd66",
});
