// Steady-turn response of the athlete: the lateral acceleration a held
// steering input gives at a held speed on flat snow, measured on the game
// physics for each discipline's skis (tests/steer-response.test.ts writes
// the table and checks it still matches the physics). The test racer reads
// it the other way round: the steering input that gives the lateral
// acceleration its line asks for. docs/JALON3_PHYSIQUE.md, « Pilote de test ».
import type { Discipline } from "./types";
import { SPEED_GRID, STEER_GRID, STEER_RESPONSE } from "./steer-response-table";

function row(d: Discipline, v: number) {
  const table = STEER_RESPONSE[d], grid = SPEED_GRID;
  if (v <= grid[0]) return table[0];
  for (let i = 1; i < grid.length; i++) if (v <= grid[i]) {
    const f = (v - grid[i - 1]) / (grid[i] - grid[i - 1]);
    return table[i].map((a, k) => table[i - 1][k] + f * (a - table[i - 1][k]));
  }
  return table[table.length - 1];
}

/** Lateral acceleration (m/s²) the skier holds at this speed with this steer. */
export function steerResponse(d: Discipline, speed: number, steer: number) {
  const r = row(d, speed), x = Math.min(Math.abs(steer), STEER_GRID[STEER_GRID.length - 1]);
  for (let k = 1; k < STEER_GRID.length; k++) if (x <= STEER_GRID[k]) {
    const f = (x - STEER_GRID[k - 1]) / (STEER_GRID[k] - STEER_GRID[k - 1]);
    return Math.sign(steer) * (r[k - 1] + f * (r[k] - r[k - 1]));
  }
  return Math.sign(steer) * r[r.length - 1];
}

/** Lateral acceleration (m/s²) at the strongest steer the racer uses. */
export function fullSteerAcceleration(d: Discipline, speed: number) {
  const r = row(d, speed);
  return r[r.length - 1];
}

/** Steer that holds this lateral acceleration (m/s², signed) at this speed;
 * the strongest steer when the skis cannot hold it. The table rises with the
 * steer (made monotone when it is written), so the inverse is unique. */
export function steerForAcceleration(d: Discipline, speed: number, lateral: number) {
  const r = row(d, speed), a = Math.abs(lateral), sign = Math.sign(lateral);
  if (a <= r[0]) return 0;
  for (let k = 1; k < r.length; k++) if (a <= r[k]) {
    const span = r[k] - r[k - 1];
    const f = span > 1e-6 ? (a - r[k - 1]) / span : 1;
    return sign * (STEER_GRID[k - 1] + f * (STEER_GRID[k] - STEER_GRID[k - 1]));
  }
  return sign * STEER_GRID[STEER_GRID.length - 1];
}

