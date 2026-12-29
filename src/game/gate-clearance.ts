import { STANCE_HALF } from "./athlete/anatomy";
import { skiFootprint } from "./athlete/ski";
import { gateCrossing } from "./gate-frame";
import type { Gate, SkierState } from "./types";

/** Training telemetry, independent of the forgiving official game score.
 * Each boot and tip crosses the original gate plane at its own time. */
function points(s: SkierState, length: number) {
  const tips = skiFootprint(s, length);
  const x = STANCE_HALF * Math.cos(s.heading),
    z = -STANCE_HALF * Math.sin(s.heading);
  return [
    tips.left,
    tips.right,
    { x: s.x - x, z: s.z - z },
    { x: s.x + x, z: s.z + z },
  ];
}
export class GateClearance {
  private hit = new Map<Gate, number[]>();
  reset() {
    this.hit.clear();
  }
  sample(g: Gate, before: SkierState, now: SkierState, length: number) {
    const from = points(before, length),
      to = points(now, length);
    const margins = this.hit.get(g) ?? [];
    for (let i = 0; i < 4; i++) {
      if (margins[i] !== undefined) continue;
      const crossing = gateCrossing(g, from[i], to[i]);
      if (!crossing) continue;
      const side = g.turnSide ?? (g.id % 2 === 0 ? 1 : -1);
      const reach = g.singlePole
        ? side * crossing.lateral
        : Math.abs(crossing.lateral);
      margins[i] = g.width / 2 - reach;
    }
    this.hit.set(g, margins);
    if (!Number.isFinite(margins[0] + margins[1] + margins[2] + margins[3]))
      return;
    this.hit.delete(g);
    return {
      tips: Math.min(margins[0], margins[1]),
      boots: Math.min(margins[2], margins[3]),
    };
  }
}
