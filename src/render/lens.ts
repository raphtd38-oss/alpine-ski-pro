import type { CameraComponent } from "playcanvas";

/** Half of what the camera behind the racer sees, upward (radians). */
const USUAL = 27 * Math.PI / 180;
/** How many times nearer a lens brings things than the camera that follows the racer: what is drawn in full within 40 m of that one
 * is drawn so within 400 m of a lens of 10. Never under 1. */
export const magnified = (lens: CameraComponent) => Math.max(1, Math.tan(USUAL) / Math.tan(lens.fov * Math.PI / 360));
