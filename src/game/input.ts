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
export class Input {
  keys = new Set<string>();
  private readonly touches = {
    left: new Set<number>(),
    right: new Set<number>(),
    tuck: new Set<number>(),
    brake: new Set<number>(),
  };
  onAction: (key: string) => void = () => {};
  constructor() {
    window.addEventListener("keydown", (e) => {
      if ((e.target as HTMLElement).matches("input,select,textarea")) return;
      if (
        ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Space"].includes(
          e.code,
        )
      )
        e.preventDefault();
      this.keys.add(e.code);
      if (!e.repeat) this.onAction(e.code);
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
  sample(): Controls {
    let steer = steeringFromDirections(
      this.keys.has("KeyA") || this.keys.has("ArrowLeft"),
      this.keys.has("KeyD") || this.keys.has("ArrowRight"),
    );
    let tuck = this.touches.tuck.size > 0 || this.keys.has("KeyW") || this.keys.has("ArrowUp"),
      brake =
        this.touches.brake.size > 0 || this.keys.has("KeyS") || this.keys.has("ArrowDown"),
      jump = this.keys.has("Space");
    const pad = navigator.getGamepads?.()[0];
    if (pad) {
      if (Math.abs(pad.axes[0]) > 0.12) steer = steeringFromAnalog(pad.axes[0]);
      tuck ||= !!pad.buttons[7]?.pressed;
      brake ||= !!pad.buttons[6]?.pressed;
      jump ||= !!pad.buttons[0]?.pressed;
    }
    const touchSteer = steeringFromDirections(this.touches.left.size > 0, this.touches.right.size > 0);
    return { steer: steer || touchSteer, tuck, brake, jump };
  }
}
