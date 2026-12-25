import { gatePoles } from "./gate-geometry";
import { clamp, type Gate } from "./types";

/** The swish of a gate that flies past: how loud (0 to 1), on which side (-1 the
 * left ear, 1 the right one), how long (s) and how high (Hz). */
export interface PassBy { gain: number; side: number; seconds: number; hz: number }
/** A gate that the racer passes nearer than this is heard (m). */
const HEARD = 7;

/** The nearest pole of a gate, as its air reaches the ears of a racer who goes
 * by. The nearer and the faster, the louder, the shorter and the higher. */
export function passBy(gate: Gate, x: number, z: number, vx: number, vz: number): PassBy | null {
  const speed = Math.hypot(vx, vz); if (!(speed > 4)) return null;
  // To the right of a racer who goes toward +z is -x.
  const across = gatePoles(gate).map(p => ((p.z - z) * vx - (p.x - x) * vz) / speed), near = across.reduce((a, b) => Math.abs(b) < Math.abs(a) ? b : a), room = Math.abs(near);
  if (!(room < HEARD)) return null;
  const pace = clamp(speed / 30, 0, 1.2);
  return { gain: clamp(1.5 * pace ** 1.6 / (.7 + room), 0, 1), side: clamp(near / (.6 + room), -1, 1), seconds: clamp((1.2 + 1.6 * room) / speed, .07, .5), hz: 500 + 900 * pace / (.6 + .4 * room) };
}
