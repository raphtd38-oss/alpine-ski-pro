import { ChaseCamera, type Chased, type ChaseView } from "../src/game/chase-camera";
import { COURSES, EQUIPMENT, terrainHeight } from "../src/game/course";
import { gatePoles } from "../src/game/gate-geometry";
import { massVelocity, type Course, type Discipline, type Frame, type SkierState } from "../src/game/types";
import { drawnRun, frameOf } from "./drawn-run";
import { SimulatedRun } from "./simulated-player";

export type V = readonly [number, number, number];
export const DEG = 180 / Math.PI;
const WIDE = 16 / 9;
export const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], unit = (a: V): V => { const n = Math.hypot(...a); return [a[0] / n, a[1] / n, a[2] / n]; };
const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
/** Where a point stands in a picture: 1 is half its height, 0 its middle. */
export function lensOf(v: ChaseView) {
  const w = unit(sub(v.look, v.eye)), side = unit(cross(w, [0, 1, 0])), top = cross(side, w), c = Math.cos(v.roll), s = Math.sin(v.roll), T = Math.tan(v.fov / DEG / 2);
  const right = side.map((x, k) => x * c + top[k] * s) as unknown as V, up = top.map((x, k) => x * c - side[k] * s) as unknown as V;
  return (p: V) => { const d = sub(p, v.eye), z = dot(d, w); return { x: dot(d, right) / z / T, y: dot(d, up) / z / T, z, scale: 1 / z / T }; };
}
export const chased = (f: Frame, s: SkierState): Chased => { const [vx, vz] = massVelocity(s); return { t: f.t, x: f.x, z: f.z, vx, vz, heading: f.heading, height: f.height, shift: f.athlete?.pose?.shift ?? 0, lean: f.athlete?.pose?.incline ?? 0, tuck: f.athlete?.pose?.compact ?? 0, rattle: s.chatter, shock: s.landingShock, ...{ edge: f.edge } }; };
export const quantile = (v: number[], p: number) => [...v].sort((a, b) => a - b)[Math.floor(p * (v.length - 1))];

/** A gate can be read when more than half of its turning pole is in the picture
 * and hidden neither by the racer nor by the snow. */
function readable(course: Course, n: number, v: ChaseView, see: ReturnType<typeof lensOf>, feet: V, head: V) {
  const pole = gatePoles(course.gates[n]).find(p => p.role === "turning" && p.panel === "inner")!, base = terrainHeight(pole.x, pole.z, course), a = see(feet), b = see(head), length = (b.x - a.x) ** 2 + (b.y - a.y) ** 2;
  let shown = 0; const parts = [.15, .5, .9, 1.3, 1.6];
  for (const h of parts) {
    const p = see([pole.x, base + h, pole.z]);
    if (p.z < .3 || Math.abs(p.x) > .97 * WIDE || Math.abs(p.y) > .97) continue;
    const u = Math.max(0, Math.min(1, ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / length));
    if (p.z > a.z && Math.hypot(p.x - a.x - u * (b.x - a.x), p.y - a.y - u * (b.y - a.y)) < .27 * a.scale) continue;
    let clear = true;
    for (let k = 1; k < 10 && clear; k++) { const q = k / 10; clear = terrainHeight(v.eye[0] + q * (pole.x - v.eye[0]), v.eye[2] + q * (pole.z - v.eye[2]), course) < v.eye[1] + q * (base + h - v.eye[1]); }
    if (clear) shown++;
  }
  return shown > parts.length / 2;
}

/** Farther than this before a gate (m), he has not begun to turn round it. */
const EARLY = 6;
/** Judges the pictures that a camera takes of a whole race, 60 a second. */
export function judge(id: Discipline, who: "driver" | "keyboard", camera: { update(f: Chased, dt: number): ChaseView } = new ChaseCamera(COURSES[id])) {
  const course = COURSES[id], of = { x: [] as number[], feet: [] as number[], tails: [] as number[], head: [] as number[], tall: [] as number[], turn: [] as number[], jerk: [] as number[], above: [] as number[], roll: [] as number[] }, read = [0, 0], seen = [0, 0], early = [0, 0];
  let last: { t: number; around: number; rate: number } | null = null, gate = 0;
  const picture = (f: Frame, s: SkierState) => {
    const v = camera.update(chased(f, s), last ? f.t - last.t : 0), pose = f.athlete!.pose!, dt = last ? f.t - last.t : 0;
    if (last && dt > 0) { const rate = Math.atan2(Math.sin(v.around - last.around), Math.cos(v.around - last.around)) / dt * DEG; if (f.t > 3.5) { of.turn.push(Math.abs(rate)); of.jerk.push(Math.abs(rate - last.rate) / dt); } last = { t: f.t, around: v.around, rate }; } else last = { t: f.t, around: v.around, rate: 0 };
    if (f.t < 3.5) return;
    const g = terrainHeight(f.x, f.z, course) + f.height, c = Math.cos(f.heading), n = Math.sin(f.heading), see = lensOf(v), hips: V = [f.x + pose.shift * c, g + pose.hip, f.z - pose.shift * n];
    const side = .78 * Math.sin(pose.incline / 2) * Math.cos(pose.flex), fore = .78 * Math.sin(pose.flex), feet: V = [f.x, g + .05, f.z], head: V = [hips[0] + side * c + fore * n, hips[1] + .78 * Math.cos(pose.flex) * Math.cos(pose.incline / 2), hips[2] - side * n + fore * c];
    const a = see(feet), b = see(head), tail = EQUIPMENT[id].length / 2, tz = f.z - tail * c, tx = f.x - tail * n; of.tails.push(see([tx, terrainHeight(tx, tz, course) + f.height, tz]).y); of.x.push(see(hips).x); of.feet.push(a.y); of.head.push(b.y); of.tall.push(Math.hypot(b.x - a.x, b.y - a.y) / 2); of.above.push(v.eye[1] - terrainHeight(v.eye[0], v.eye[2], course)); of.roll.push(Math.abs(v.roll) * DEG);
    while (gate < course.gates.length && course.gates[gate].z < f.z + .5) gate++;
    for (const k of [0, 1]) if (gate + k < course.gates.length) {
      const can = readable(course, gate + k, v, see, feet, head); seen[k]++; if (can) read[k]++;
      if (k === 0 && course.gates[gate].z - f.z > EARLY) { early[0]++; if (can) early[1]++; }
    }
  };
  if (who === "driver") drawnRun(id, (f, _, __, s) => picture(f, s));
  else { const run = new SimulatedRun(id, { device: "keys", reaction: .2, error: .05, seed: 1, noBrake: true } as ConstructorParameters<typeof SimulatedRun>[1]); for (let k = 0; run.running; k++) { run.step(); if (k % 2 === 0) picture(frameOf(run.state, run.race.time), run.state); } }
  return { ...of, next: read[0] / seen[0], second: read[1] / seen[1], early: early[1] / early[0] };
}
