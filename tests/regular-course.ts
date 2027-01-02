// Regular sets on an even slope, as studies of racers use them: every gate as far
// from the last one and as far out of line. The reference racer of the game skis
// them and strikes their poles, and his turns are told as the studies tell theirs.
import { TOTAL_MASS } from "../src/game/athlete/dynamics";
import { EQUIPMENT } from "../src/game/course";
import { FIXED_DT, initialState, stepPhysics } from "../src/game/physics";
import { PoleSimulation } from "../src/game/poles";
import { raceLineControls } from "../src/game/race-line-driver";
import { raceSet } from "../src/game/race-sets";
import { startLine } from "../src/game/race-spline";
import { massVelocity, type Course } from "../src/game/types";

const RAD = Math.PI / 180, WEIGHT = TOTAL_MASS * 9.81;
/** Gates skied before and after the turns that count. */
const FIRST = 10, LAST = 1;
const middle = (a: readonly number[]) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)] ?? NaN;
const mean = (a: readonly number[]) => a.reduce((x, y) => x + y, 0) / a.length;

/** Slope (°), distance along it and offset (m) from turning pole to turning pole. */
export interface RegularSet { slope: number; distance: number; offset: number }

/** The turns of the reference racer: his body's speed (m/s), how long each lasts
 * (s, from edge change to edge change), how far its edge goes (°), and the force
 * of the snow (body weights): most, and mean from one share of the turn to another. */
export interface RegularTurns { missed: number; /** Least distance (m) from his skis to a turning pole as he passes it. */ closest: number; fell: boolean; speed: number; time: number; edge: number; most: number; force: (from?: number, to?: number) => number }

export function skiRegularSet(id: "SL" | "GS", { slope, distance, offset }: RegularSet, speed: number, gates = 32): RegularTurns {
  const down = distance * Math.cos(slope * RAD), width = id === "SL" ? 5 : 6, rows: number[][] = [], top = id === "SL" ? 14 : 30;
  for (let i = 0; i < gates; i++) { const side = i % 2 ? 1 : -1; rows.push([-side * (offset + width) / 2, top + i * down, width, 0, side, 1, 0]); }
  const length = top + gates * down + 10, grade = Math.tan(slope * RAD);
  const course = { id, name: "", subtitle: "", length, grade, width: 60, gates: startLine(raceSet(id, rows), { x: 0, z: 0, heading: 0 }) } as unknown as Course;
  const s = Object.assign(initialState(), { vz: speed * Math.cos(slope * RAD) }), turns: { edge: number; force: number; speed: number }[][] = [], poles = new PoleSimulation(course);
  let next = 0, missed = 0, closest = Infinity, side = 0, last = { x: 0, z: 0 };
  while (s.z < length - 4 && !s.crashCause && next < gates) {
    const before = { ...s };
    stepPhysics(s, raceLineControls(s, course, next), EQUIPMENT[id], course, FIXED_DT, 1, .3, 0, id);
    poles.update(before, s, FIXED_DT);
    while (next < gates && s.z > course.gates[next].z) {
      const g = course.gates[next++], share = (g.z - last.z) / (s.z - last.z || 1), pole = g.x + g.turnSide! * g.width / 2;
      const room = (pole - last.x - (s.x - last.x) * share) * g.turnSide!;
      if (room < 0) missed++;
      if (next > FIRST) closest = Math.min(closest, room);
    }
    last = { x: s.x, z: s.z };
    if (next < FIRST || next > gates - LAST) continue;
    if (Math.sign(s.edge) && Math.sign(s.edge) !== side) { side = Math.sign(s.edge); turns.push([]); }
    const [x, z] = massVelocity(s);
    turns.at(-1)!.push({ edge: Math.max(Math.abs(s.edgeLeft), Math.abs(s.edgeRight)) / RAD, speed: Math.hypot(x, z / Math.cos(slope * RAD)),
      force: Math.hypot(s.normalForceLeft + s.normalForceRight, TOTAL_MASS * (s.lateralAcceleration ?? 0)) / WEIGHT });
  }
  const whole = turns.slice(1, -1).filter(t => t.length * FIXED_DT > .25);
  return {
    missed, closest, fell: !!s.crashCause, speed: mean(whole.flat().map(p => p.speed)), time: middle(whole.map(t => t.length * FIXED_DT)),
    edge: middle(whole.map(t => Math.max(...t.map(p => p.edge)))), most: middle(whole.map(t => Math.max(...t.map(p => p.force)))),
    force: (from = 0, to = 1) => mean(whole.map(t => mean(t.slice(Math.floor(from * t.length), Math.max(1, Math.floor(to * t.length))).map(p => p.force)))),
  };
}
