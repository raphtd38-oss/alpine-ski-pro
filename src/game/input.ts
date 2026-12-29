import { axisResponse, keys, actions, normalizeControls, type ControlsConfig, type Action } from "./bindings";
export { STEER_KEYS } from "./bindings";
import type { Controls } from "./types";

/**
 * The chase camera looks along world +Z, so SCREEN RIGHT is world -X.
 * Keep the physics solver's signed +X torque unchanged: convert at the
 * human-input boundary, consistently across keyboards, pads and touch.
 */
export function steeringFromDirections(left: boolean, right: boolean): number {
  return (left ? 1 : 0) - (right ? 1 : 0);
}
export function steeringFromAnalog(axis: number): number {
  return Number.isFinite(axis) ? Math.max(-1, Math.min(1, -axis)) : 0;
}
/** Physical keys (KeyboardEvent.code) of each movement. The codes name
 * QWERTY positions: on a French AZERTY keyboard KeyA/KeyW are the keys
 * printed Q/Z (the ZQSD cluster), and the keys printed A/W are KeyQ/KeyZ.
 * Both are accepted, so a player who presses the printed letter shown by
 * an older hint still steers (docs/JOUABILITE_V1.md). */
export type KeyboardLayout = "azerty" | "qwerty";
export type MoveKeyLabels = { left: string; right: string; tuck: string; brake: string };
/** Letters printed on the keys of the ZQSD/WASD cluster. */
export function keyLabels(layout: KeyboardLayout): MoveKeyLabels {
  return layout === "azerty"
    ? { left: "Q", right: "D", tuck: "Z", brake: "S" }
    : { left: "A", right: "D", tuck: "W", brake: "S" };
}
/** First guess before any key is pressed: French outside Canada and
 * Switzerland types on AZERTY. */
export function guessLayout(languages: readonly string[]): KeyboardLayout {
  const fr = languages.find(l => /^fr\b/i.test(l));
  return fr && !/-(CA|CH)$/i.test(fr) ? "azerty" : "qwerty";
}
/** Layout read from one key press: the printed character of a cluster key. */
export function layoutFromKey(code: string, key: string): KeyboardLayout | null {
  const k = key.toLowerCase();
  if ((code === "KeyA" && k === "q") || (code === "KeyQ" && k === "a") ||
    (code === "KeyW" && k === "z") || (code === "KeyZ" && k === "w")) return "azerty";
  if ((code === "KeyA" && k === "a") || (code === "KeyW" && k === "w") ||
    (code === "KeyQ" && k === "q") || (code === "KeyZ" && k === "z")) return "qwerty";
  return null;
}
/** Mouse steering (setting « Souris »): the pointer's offset from the
 * middle of the screen works as a steering wheel, as a stick does. Offset in
 * half-widths: full lock at MOUSE_FULL_LOCK, nothing inside MOUSE_DEAD_ZONE.
 * A key held still steers, and wins over the mouse. */
export const MOUSE_FULL_LOCK = .6, MOUSE_DEAD_ZONE = .04;
export function steeringFromMouse(offset: number): number {
  if (!Number.isFinite(offset)) return 0;
  const a = Math.abs(offset);
  if (a <= MOUSE_DEAD_ZONE) return 0;
  return -Math.sign(offset) * Math.min(1, (a - MOUSE_DEAD_ZONE) / (MOUSE_FULL_LOCK - MOUSE_DEAD_ZONE));
}
const held = (keys: Set<string>, codes: readonly string[]) => codes.some(c => keys.has(c));
export class Input {
  /** Keyboard layout, guessed from the language then read from key presses. */
  layout: KeyboardLayout = guessLayout(typeof navigator === "undefined" ? [] : navigator.languages ?? [navigator.language]);
  onLayout: (layout: KeyboardLayout) => void = () => {};
  keys = new Set<string>();
  /** True when the last sample's steering came from a stick or the mouse (proportional). */
  analogSteer = false;
  /** Steer with the mouse's horizontal position (setting « Souris »). */
  mouseSteering = false;
  /** Pointer offset from the middle of the window, in half-widths; null outside it. */
  private mouseOffset: number | null = null;
  private readonly touches = {
    left: new Set<number>(),
    right: new Set<number>(),
    tuck: new Set<number>(),
    brake: new Set<number>(),
  };
  onAction: (key: string) => void = () => {};
  /** Standard-mapping pad buttons that act like menu keys: Start, Y, Back/Select. */
  private static readonly PAD_ACTIONS: readonly [number, string][] = [[9, "Escape"], [3, "KeyC"], [8, "KeyR"]];
  private padHeld = new Set<number>();
  private codes = new Map<string, Action>();
  private padIndex = -1;
  private pad() {
    const pads=navigator.getGamepads?.();
    if (!pads) return;
    let active=pads[this.padIndex]?.connected?pads[this.padIndex]:undefined;
    for(const pad of pads) {
      if(!pad?.connected) continue;
      active ??= pad;
      if(pad.buttons.some(b=>b.pressed)||Math.abs(pad.axes[0])>this.config.deadZone/100){
        active=pad;
        break;
      }
    }
    this.padIndex=active?.index??-1;
    return active??undefined;
  }
  constructor(private config:ControlsConfig=normalizeControls()) {
    for(const action of actions) {
      const bound=config.bindings[action];
      for(const code of bound?[bound]:keys[action])this.codes.set(code,action);
    }
    if (typeof window !== "undefined") {
      window.addEventListener("mousemove", (e) => {
        const half = Math.max(1, window.innerWidth / 2);
        this.mouseOffset = (e.clientX - half) / half;
      });
      // Out of the window or of focus, the mouse no longer steers.
      document.documentElement.addEventListener("mouseleave", () => { this.mouseOffset = null; });
      window.addEventListener("blur", () => { this.mouseOffset = null; });
    }
    // Menu buttons must also work while the race is paused, when sample() is idle.
    const pollPad = () => {
      const pad = this.pad();
      for (const [button, code] of Input.PAD_ACTIONS) {
        const pressed = !!pad?.buttons[button]?.pressed;
        if (pressed && !this.padHeld.has(button)) this.onAction(code);
        if (pressed) this.padHeld.add(button);
        else this.padHeld.delete(button);
      }
      requestAnimationFrame(pollPad);
    };
    if (typeof navigator.getGamepads === "function") requestAnimationFrame(pollPad);
    window.addEventListener("keydown", (e) => {
      const target = e.target as HTMLElement;
      if (target.matches("select,textarea,input:not([type=checkbox])")) return;
      // A focused checkbox (pause menu, settings) keeps Space for itself but
      // must not swallow Escape: the player can still resume the race.
      if (target.matches("input[type=checkbox]")) {
        if (e.code === "Escape" && !e.repeat) this.onAction(e.code);
        return;
      }
      if (
        ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Space"].includes(
          e.code,
        )
      )
        e.preventDefault();
      const action=this.codes.get(e.code);
      if(!action)return;
      if(e.code==="Enter" && target.closest("button,a"))return;
      this.keys.add(e.code);
      const layout = typeof e.key === "string" ? layoutFromKey(e.code, e.key) : null;
      if (layout && layout !== this.layout) { this.layout = layout; this.onLayout(layout); }
      if (!e.repeat) this.onAction(keys[action][0]);
    });
    window.addEventListener("keyup", (e) => this.keys.delete(e.code));
    window.addEventListener("blur", () => this.clear());
    for (const action of ["left", "right", "tuck", "brake"] as const) {
      const button = document.querySelector<HTMLElement>(`#touch-controls [data-touch="${action}"]`);
      if (!button) continue;
      const pointers = this.touches[action];
      button.addEventListener("pointerdown", event => {
        button.setPointerCapture(event.pointerId);
        pointers.add(event.pointerId);
      });
      const release = (event: PointerEvent) => pointers.delete(event.pointerId);
      button.addEventListener("pointerup", release);
      button.addEventListener("pointercancel", release);
      button.addEventListener("lostpointercapture", release);
    }
  }
  clear() {
    this.keys.clear();
    for (const pointers of Object.values(this.touches)) pointers.clear();
  }
  private down(action:Action) {
    const code=this.config.bindings[action];
    return code?this.keys.has(code):held(this.keys,keys[action]);
  }
  sample(): Controls {
    // During a quick reversal the fingers can overlap. A Set iterates in
    // press order, unaffected by OS repeat, including remapped keys.
    let steer = 0;
    for (const code of this.keys) {
      const action = this.codes.get(code);
      if (action === "left") steer = 1;
      if (action === "right") steer = -1;
    }
    let tuck = this.touches.tuck.size > 0 || this.down("tuck"),
      brake = this.touches.brake.size > 0 || this.down("brake"),
      jump = this.down("jump");
    const pad = this.pad();
    // Opposed touches or D-pad directions still cancel each other. In that
    // case a drifting stick or a parked mouse must not take over.
    const tapping = this.touches.left.size > 0 || this.touches.right.size > 0;
    const dLeft = !!pad?.buttons[14]?.pressed, dRight = !!pad?.buttons[15]?.pressed;
    if (!steer && tapping) steer = steeringFromDirections(this.touches.left.size > 0, this.touches.right.size > 0);
    else if (!steer && (dLeft || dRight)) steer = steeringFromDirections(dLeft, dRight);
    const digital = steer !== 0 || tapping || dLeft || dRight;
    this.analogSteer = false;
    if (pad) {
      const stick=axisResponse(pad.axes[0],this.config.deadZone/100,this.config.sensitivity);
      // Deliberate digital directions have priority over stick drift.
      if (!digital && stick) { steer = steeringFromAnalog(stick); this.analogSteer = true; }
      tuck ||= !!pad.buttons[7]?.pressed || !!pad.buttons[12]?.pressed;
      brake ||= !!pad.buttons[6]?.pressed || !!pad.buttons[13]?.pressed;
      jump ||= !!pad.buttons[0]?.pressed;
    }
    if (!digital && !this.analogSteer && this.mouseSteering && this.mouseOffset !== null) {
      steer = axisResponse(steeringFromMouse(this.mouseOffset),0,this.config.sensitivity);
      this.analogSteer = true;
    }
    return { steer, tuck, brake, jump };
  }
}
