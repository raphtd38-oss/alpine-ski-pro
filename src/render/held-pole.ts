import { Mat4, Quat, Vec3 } from "playcanvas";
import { terrainHeight } from "../game/course";
import type { RaceEquipment } from "../game/athlete/ski";
import type { Course } from "../game/types";
import { SEGMENT_RADIUS, segmentDistance, skiGap } from "./athlete-audit";

/* The pole in the hand (docs/BATONS.md): its shape, which way it bends, and
 * how far it is from the body, the skis and the snow. */

type Kind = RaceEquipment["id"];
/** Middle of the shaft below the grip, tip last, in the frame of the pole
 * mesh (scripts/athlete/race_hardware.py, `poles`); x is outward. */
const BENT = [[0, -.065, 0], [0, -.32, -.009], [.016, -.63, -.089], [.014, -.83, -.105], [.004, -1.11, -.05], [.003, -1.138, -.046]] as const;
/** Slalom poles are straight: only the speed events and giant slalom use bent
 * ones. */
const STRAIGHT = BENT.map(([, y]) => [0, y, 0] as const);
const shaft = (id: Kind) => id === "SL" ? STRAIGHT : BENT;
/** Largest radius of the shaft (m). The basket is wider, at the very end. */
const RADIUS = .0085;
/** The shaft is bent to pass beside the hips in a tuck: in the speed events
 * and in giant slalom its hollow faces the body. Slalom poles carry a hand
 * guard, which keeps facing ahead. Turn about the grip, degrees. */
export const poleBend = (id: Kind, side: number) => id === "SL" ? 0 : -side * 90;
/** Half-width of the hips over the line of the hip joints (m). */
const HIPS = .10;

type Bones = Record<string, { getPosition(): Vec3 }>;
export interface Obstacle { name: string; a: Vec3; b: Vec3; r: number }

/** Take the bend out of the vertices of the pole mesh, in place: each keeps its
 * distance to the middle of the shaft, and its normal the new slope. */
export function straightenPole(positions: number[], normals: number[], side: number) {
  for (let k = 0; k < positions.length; k += 3) {
    const y = positions[k + 1], n = BENT.findIndex((p, i) => i > 0 && y >= p[1]);
    if (y > BENT[0][1]) continue;
    const a = BENT[n < 0 ? BENT.length - 2 : n - 1], b = BENT[n < 0 ? BENT.length - 1 : n], t = (y - a[1]) / (b[1] - a[1]);
    const slope = [side * (b[0] - a[0]) / (b[1] - a[1]), (b[2] - a[2]) / (b[1] - a[1])];
    positions[k] -= side * (a[0] + (b[0] - a[0]) * t); positions[k + 2] -= a[2] + (b[2] - a[2]) * t;
    normals[k + 1] += slope[0] * normals[k] + slope[1] * normals[k + 2];
    const size = Math.hypot(normals[k], normals[k + 1], normals[k + 2]) || 1;
    for (const c of [0, 1, 2]) normals[k + c] /= size;
  }
}

/** World positions of the shaft points of a pole held at `grip`. */
export const shaftPoints = (id: Kind, grip: Vec3, turn: Quat, side: number) =>
  shaft(id).map(([x, y, z]) => turn.transformVector(new Vec3(side * x, y, z)).add(grip));

/** The body a pole must not cross, or only the arm that holds it. The hand
 * that holds it is left out. */
export function poleObstacles(bones: Bones, own: "L" | "R", arm = false): Obstacle[] {
  const R = SEGMENT_RADIUS, at = (name: string) => bones[name].getPosition().clone(), out: Obstacle[] = [];
  const add = (name: string, a: string, b: string, r: number) => out.push({ name, a: at(a), b: at(b), r });
  const addArm = (s: "L" | "R") => {
    add("upperArm" + s, "upperarm01." + s, "lowerarm01." + s, R.upperArm);
    add("foreArm" + s, "lowerarm01." + s, "wrist." + s, R.foreArm);
  };
  if (arm) { addArm(own); return out; }
  add("trunk", "root", "neck01", R.trunk); add("head", "head", "head", R.head); add("hips", "upperleg01.L", "upperleg01.R", HIPS);
  for (const s of ["L", "R"] as const) {
    add("thigh" + s, "upperleg01." + s, "lowerleg01." + s, R.thigh);
    add("shank" + s, "lowerleg01." + s, "foot." + s, R.shank);
    addArm(s);
    if (s !== own) add("hand" + s, "wrist." + s, "finger3-2." + s, R.hand);
  }
  return out;
}

/** Room left between the shaft and the body and skis (m, negative inside),
 * and what is closest. */
export function poleClearance(points: Vec3[], obstacles: Obstacle[], skis: Mat4[], e: RaceEquipment) {
  let gap = Infinity, worst = "";
  const keep = (value: number, name: string) => { if (value < gap) { gap = value; worst = name; } };
  for (let n = 1; n < points.length - 1; n++) {
    for (const o of obstacles) keep(segmentDistance(points[n - 1], points[n], o.a, o.b) - o.r - RADIUS, o.name);
    for (const inverse of skis) keep(skiGap(inverse, points[n - 1], points[n], RADIUS, e), "ski");
  }
  return { gap, worst };
}

/** Height of the lowest point of the shaft over the snow (m). */
export const poleHeight = (points: Vec3[], c: Course) => Math.min(...points.slice(1).map(p => p.y - terrainHeight(p.x, p.z, c) - .002));

/** How far the shaft passes under the shoulder of the arm that holds it (m),
 * infinite where it does not reach back to it. A racer's poles run under the
 * arms and along the hips, never over the shoulder. */
export function underArm(points: Vec3[], shoulder: Vec3, ahead: Vec3) {
  const along = (p: Vec3) => new Vec3().sub2(p, shoulder).dot(ahead);
  for (let n = 1; n < points.length; n++) {
    const a = along(points[n - 1]), b = along(points[n]);
    if (a >= 0 && b < 0) return shoulder.y - (points[n - 1].y + (points[n].y - points[n - 1].y) * a / (a - b));
  }
  return Infinity;
}
