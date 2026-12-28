export const STEER_KEYS = {
  left: ["KeyA", "KeyQ", "ArrowLeft"],
  right: ["KeyD", "ArrowRight"],
  tuck: ["KeyW", "KeyZ", "ArrowUp"],
  brake: ["KeyS", "ArrowDown"],
} as const;
export const keys = {
  ...STEER_KEYS,
  jump: ["Space"],
  camera: ["KeyC"],
  guide: ["KeyG"],
  restart: ["KeyR"],
  pause: ["Escape"],
  start: ["Enter"],
} as const;
export type Action = keyof typeof keys;
export type Bindings = Partial<Record<Action, string>>;
export const actions = Object.keys(keys) as Action[];
export const defaults = { sensitivity: 100, deadZone: 12 };
export interface ControlsConfig {
  sensitivity: number;
  deadZone: number;
  bindings: Bindings;
}
export function normalizeControls(
  raw?: Partial<ControlsConfig>,
): ControlsConfig {
  const valid = (n: unknown, min: number, max: number, fallback: number) =>
    typeof n === "number" && Number.isInteger(n) && n >= min && n <= max
      ? n
      : fallback;
  const bindings: Bindings = {};
  for (const action of actions) {
    const code = raw?.bindings?.[action];
    if (
      typeof code === "string" &&
      /^(Key[A-Z]|Digit[0-9]|Numpad[0-9]|Arrow(Left|Right|Up|Down)|Escape|Enter|Space|Shift(Left|Right)|Backspace|Bracket(Left|Right)|Comma|Period|Slash|Minus|Equal)$/.test(
        code,
      )
    )
      bindings[action] = code;
  }
  // Reject ambiguous profiles atomically, retaining every default shortcut.
  const codes = actions.flatMap((action) =>
    bindings[action] ? [bindings[action]!] : [...keys[action]],
  );
  return {
    sensitivity: valid(raw?.sensitivity, 50, 200, defaults.sensitivity),
    deadZone: valid(raw?.deadZone, 0, 40, defaults.deadZone),
    bindings: new Set(codes).size === codes.length ? bindings : {},
  };
}
export function axisResponse(value: number, zone: number, sensitivity: number) {
  if (!Number.isFinite(value) || Math.abs(value) <= zone) return 0;
  // Continuous at the dead zone. Every sensitivity still reaches full edge.
  const amount = Math.min(1, (Math.abs(value) - zone) / (1 - zone));
  return Math.sign(value) * amount ** (100 / sensitivity);
}
