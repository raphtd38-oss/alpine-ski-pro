import { gateLocal } from "../src/game/gate-frame";
import { turnSide } from "../src/game/gate-geometry";
import { measuredRacingLine } from "../src/game/race-spline";
import type { Gate } from "../src/game/types";

/** How the racer's line crosses each gate: how far from the middle of the
 * opening, on the side of the pole he turns round (m, below 0 on the other
 * side), and how far from square to the gate (rad). */
export function crossings(gates: readonly Gate[], end: number) {
  const line = measuredRacingLine(gates, end).samples;
  let from = 1;
  return gates.map(g => {
    let own = -Infinity, askew = Math.PI, nearest = Infinity;
    for (let i = from; i < line.length && line[i].z < g.z + 40; i++) {
      const a = gateLocal(g, line[i - 1]), b = gateLocal(g, line[i]);
      if (a.z >= 0 || b.z < 0) continue;
      const x = a.x + (b.x - a.x) * a.z / (a.z - b.z);
      if (Math.abs(x) >= nearest) continue;
      nearest = Math.abs(x); own = x * turnSide(g); from = Math.max(1, i - 40);
      const turn = line[i].heading - (g.heading ?? 0);
      askew = Math.atan2(Math.sin(turn), Math.cos(turn));
    }
    return { own, askew };
  });
}
