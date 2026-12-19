import type { Controls } from "./types";
import { RaceDirections } from "./race-directions";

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
export class Input {
  keys = new Set<string>();
  // A skier can press the next direction before releasing the old one.
  // Map insertion order keeps the last held key or finger in control, even
  // with two keys on the same side or multiple contacts on one button.
  private readonly directions?: RaceDirections;
  /** True when the last sample's steering came from a stick (proportional). */
  analogSteer = false;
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
  constructor(orderedDirections = false) {
    if (orderedDirections) this.directions = new RaceDirections();
    // Menu buttons must also work while the race is paused, when sample() is idle.
    const pollPad = () => {
      const pad = navigator.getGamepads?.()[0];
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
      this.keys.add(e.code);
      if (this.directions && !e.repeat) {
        if (e.code === "KeyA" || e.code === "ArrowLeft") this.directions.press(e.code, 1, e.timeStamp);
        if (e.code === "KeyD" || e.code === "ArrowRight") this.directions.press(e.code, -1, e.timeStamp);
      }
      if (!e.repeat) this.onAction(e.code);
    });
    window.addEventListener("keyup", (e) => {
      this.keys.delete(e.code);
      this.directions?.release(e.code, e.timeStamp);
    });
    window.addEventListener("blur", () => this.clear());
    for (const action of ["left", "right", "tuck", "brake"] as const) {
      const button = document.querySelector<HTMLElement>(`#touch-controls [data-touch="${action}"]`);
      if (!button) continue;
      const pointers = this.touches[action];
      button.addEventListener("pointerdown", event => {
        button.setPointerCapture(event.pointerId);
        pointers.add(event.pointerId);
        if (action === "left" || action === "right")
          this.directions?.press(event.pointerId, action === "left" ? 1 : -1, event.timeStamp);
      });
      const release = (event: PointerEvent) => {
        if (pointers.delete(event.pointerId))
          this.directions?.release(event.pointerId, event.timeStamp, event.type !== "pointerup");
      };
      button.addEventListener("pointerup", release);
      button.addEventListener("pointercancel", release);
      button.addEventListener("lostpointercapture", release);
    }
  }
  clear() {
    this.keys.clear();
    this.directions?.clear();
    for (const pointers of Object.values(this.touches)) pointers.clear();
  }
  discardTap() { this.directions?.discardTap(); }
  forTick(raw: Controls, dt: number): Controls {
    if (!this.directions) return raw;
    const steer = this.directions.tick(raw.steer, dt, performance.now());
    return steer === raw.steer ? raw : { ...raw, steer };
  }
  sample(): Controls {
    let steer = this.directions?.direction ?? steeringFromDirections(
      this.keys.has("KeyA") || this.keys.has("ArrowLeft"),
      this.keys.has("KeyD") || this.keys.has("ArrowRight"),
    );
    let tuck = this.touches.tuck.size > 0 || this.keys.has("KeyW") || this.keys.has("ArrowUp"),
      brake =
        this.touches.brake.size > 0 || this.keys.has("KeyS") || this.keys.has("ArrowDown"),
      jump = this.keys.has("Space");
    const pad = navigator.getGamepads?.()[0];
    this.analogSteer = false;
    if (pad) {
      // A drifting stick must not countermand a pressed arrow or thumb.
      if (!this.directions || !steer) {
        if (Math.abs(pad.axes[0]) > 0.12) { steer = steeringFromAnalog(pad.axes[0]); this.analogSteer = true; }
        else if (pad.buttons[14]?.pressed || pad.buttons[15]?.pressed)
          steer = steeringFromDirections(!!pad.buttons[14]?.pressed, !!pad.buttons[15]?.pressed);
      }
      tuck ||= !!pad.buttons[7]?.pressed || !!pad.buttons[12]?.pressed;
      brake ||= !!pad.buttons[6]?.pressed || !!pad.buttons[13]?.pressed;
      jump ||= !!pad.buttons[0]?.pressed;
    }
    if (!this.directions && !steer)
      steer = steeringFromDirections(this.touches.left.size > 0, this.touches.right.size > 0);
    return { steer, tuck, brake, jump };
  }
}
