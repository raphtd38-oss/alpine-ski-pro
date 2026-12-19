import { clamp } from "../game/types";

/** Speed (m/s) at which the peripheral blur starts, and its full strength. */
export const BLUR_START_MS = 10, BLUR_FULL_MS = 24;
/** Opacity of the blurred border at full strength: a discreet cue only. */
export const BLUR_MAX = .55;

/** Peripheral blur strength (0..1 opacity) for a speed. The centre of the
 * screen, where the skier and the next gates are, is never blurred. */
export function speedBlurStrength(speed: number): number {
  const v = Number.isFinite(speed) ? speed : 0;
  return BLUR_MAX * clamp((v - BLUR_START_MS) / (BLUR_FULL_MS - BLUR_START_MS), 0, 1) ** 1.5;
}

/** Peripheral speed blur: a compositor layer over the canvas that blurs only
 * the screen border (radial mask). It costs nothing while hidden. */
export class SpeedBlur {
  private readonly el: HTMLDivElement;
  private shown = -1;
  constructor(canvas: HTMLElement) {
    this.el = document.createElement("div");
    this.el.id = "speed-blur";
    this.el.setAttribute("aria-hidden", "true");
    canvas.after(this.el);
  }
  update(speed: number, enabled: boolean) {
    const strength = enabled ? speedBlurStrength(speed) : 0;
    const value = Math.round(strength * 100) / 100;
    if (value === this.shown) return;
    this.shown = value;
    this.el.style.opacity = String(value);
    this.el.style.visibility = value > 0 ? "visible" : "hidden";
  }
}
