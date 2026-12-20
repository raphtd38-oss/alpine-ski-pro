/**
 * Game pace (docs/RYTHME_CALME.md). A player preference that slows the
 * race clock and softens what the player feels, without touching the
 * physics: every 120 Hz step, every force and every gate is the same as in
 * "Course", only fewer of them run per real second. Speeds, split and final
 * times stay in race time, so a run's numbers are unchanged.
 */
export const GAME_PACES = [
  // Default since the slalom reactivity milestone felt too fast to play.
  { id: "calm", label: "Calme — 80 %", timeScale: .8, steerRate: 6, calmCamera: true },
  { id: "relaxed", label: "Détente — 65 %", timeScale: .65, steerRate: 4.5, calmCamera: true },
  { id: "race", label: "Course — 100 %", timeScale: 1, steerRate: Infinity, calmCamera: false },
] as const;
export type GamePace = typeof GAME_PACES[number]["id"];
export type GamePaceProfile = typeof GAME_PACES[number];

export function normalizeGamePace(value: unknown): GamePace {
  return GAME_PACES.find((p) => p.id === value)?.id ?? "calm";
}
export function gamePace(id: unknown): GamePaceProfile {
  return GAME_PACES.find((p) => p.id === id) ?? GAME_PACES[0];
}
/** Race seconds to simulate for this real frame. */
export function paceSeconds(realDt: number, id: unknown): number {
  return realDt * gamePace(id).timeScale;
}

/**
 * Keyboard steering eased toward the shaped command at a bounded rate
 * (full lock per race second). A key press or a reversal then builds the
 * edge over a few tenths of a second instead of snapping it, which takes
 * the twitch out of slalom without adding any assistance: the command
 * still goes where the player points it and reaches full lock.
 */
export class SteerEase {
  private value = 0;
  reset() { this.value = 0; }
  apply(target: number, rate: number, dt: number): number {
    if (!Number.isFinite(rate) || !(dt > 0)) return (this.value = target);
    const step = rate * dt;
    this.value += Math.max(-step, Math.min(step, target - this.value));
    return this.value;
  }
}
