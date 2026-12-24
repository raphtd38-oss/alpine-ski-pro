/**
 * Game pace (docs/RYTHME_CALME.md, docs/VITESSE_REELLE.md). A player preference
 * that slows the race clock without touching the physics: every 120 Hz step,
 * every force and every gate is the same as in « Course », only fewer of them run
 * per real second. Speeds, split and final times stay in race time, so a run's
 * numbers are unchanged.
 */
export const GAME_PACES = [
  // Default: what is on the screen lasts what it lasts in a race.
  { id: "race", label: "Course — temps réel", timeScale: 1, calmCamera: false },
  { id: "calm", label: "Calme — 80 %", timeScale: .8, calmCamera: true },
  { id: "relaxed", label: "Détente — 65 %", timeScale: .65, calmCamera: true },
] as const;
export type GamePace = typeof GAME_PACES[number]["id"];
export type GamePaceProfile = typeof GAME_PACES[number];

export function normalizeGamePace(value: unknown): GamePace {
  return gamePace(value).id;
}
export function gamePace(id: unknown): GamePaceProfile {
  return GAME_PACES.find((p) => p.id === id) ?? GAME_PACES[0];
}
/** Race seconds to simulate for this real frame. */
export function paceSeconds(realDt: number, id: unknown): number {
  return realDt * gamePace(id).timeScale;
}
