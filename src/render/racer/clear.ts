import { sectionHeight, skiThickness, skiWidth, type RaceEquipment } from "../../game/athlete/ski";
import { clamp } from "../../game/types";
import { JOINTS, shaftOf, TRUNK, type Arm, type Figure, type Leg, type Trunk } from "./figure";
import { add, cross, dot, gapBetween, mix, mul, size, sub, turned, unit, unturned, type Place, type V3 } from "./space";

/* How far the racer is from himself, his skis and the snow. The segments are
 * capsules measured on the dressed model (docs/SKIEUR.md): the radius of the
 * suit at both ends of the segment, less the centimetre that flesh gives. */

export interface Capsule { name: string; a: V3; b: V3; ra: number; rb: number }
/** Radii at both ends (m). */
export const RADII = { thigh: [.088, .058], shank: [.050, .060], upperArm: [.052, .046], foreArm: [.047, .037], hand: [.036, .048], trunk: [.112, .118], head: [.125, .125] } as const;
/** Height (m) of ski, plate and binding under the boot sole: FIS limits the
 * standing height to 50 mm (Specifications for Competition Equipment). */
const STAND_HEIGHT = .05;
export const SHAFT_RADIUS = .0085;
/** Height (share of the shin from the knee) at which the boot begins. */
export const BOOT_TOP = .6;

const HEAD: V3 = [0, 1.636, .035], LOW: V3 = [.055, 1.0, .018], HIGH: V3 = [.055, 1.30, .012];
const side = (i: number) => (i === 0 ? "R" : "L");
const capsule = (name: string, a: V3, b: V3, r: readonly [number, number]): Capsule => ({ name, a, b, ra: r[0], rb: r[1] });
const inPart = (p: Place, rest: V3, joint: V3): V3 => add(p.at, turned(p.turn, sub(rest, joint)));

export const headOf = (t: Trunk) => { const p = inPart(t.head, HEAD, TRUNK.head); return capsule("head", p, p, RADII.head); };
/** The trunk is as wide as two capsules side by side. */
export const trunkOf = (t: Trunk) => [-1, 1].map(s => capsule(s < 0 ? "trunkR" : "trunkL",
  inPart(t.pelvis, [s * LOW[0], LOW[1], LOW[2]], TRUNK.pelvis), inPart(t.chest, [s * HIGH[0], HIGH[1], HIGH[2]], TRUNK.chest), RADII.trunk));
export const thighOf = (i: number, l: { hip: V3; knee: V3 }) => capsule("thigh" + side(i), l.hip, l.knee, RADII.thigh);
export const shankOf = (i: number, l: { knee: V3; ankle: V3 }) => capsule("shank" + side(i), l.knee, mix(l.knee, l.ankle, BOOT_TOP), RADII.shank);
/** The shell of a boot over its sole. */
export const bootOf = (i: number, mount: Place) => { const end = (z: number) => add(mount.at, turned(mount.turn, [0, .098, z])); return capsule("boot" + side(i), end(-.12), end(.12), [.045, .045]); };
export const legCapsules = (legs: readonly Leg[]) => legs.flatMap((l, i) => [thighOf(i, l), shankOf(i, l)]);
export const foreArmOf = (i: number, a: Arm) => capsule("foreArm" + side(i), a.elbow, a.wrist, RADII.foreArm);
export const handOf = (i: number, a: Arm) => capsule("hand" + side(i), a.wrist, a.grip, RADII.hand);
export const upperArmOf = (i: number, a: Arm) => capsule("upperArm" + side(i), a.shoulder, a.elbow, RADII.upperArm);
export const armCapsules = (i: number, a: Arm) => [upperArmOf(i, a), foreArmOf(i, a), handOf(i, a)];
export const bodyCapsules = (f: Figure) => [...trunkOf(f), headOf(f), ...legCapsules(f.legs), ...armCapsules(0, f.arms[0]), ...armCapsules(1, f.arms[1])];

/** Room between two capsules (m, negative inside). */
export function room(p: Capsule, q: Capsule) {
  const [d, s, t] = gapBetween(p.a, p.b, q.a, q.b);
  return d - p.ra - (p.rb - p.ra) * s - q.ra - (q.rb - q.ra) * t;
}
/** Room (m) between the shoulders of a trunk and a segment. */
export const shoulderRoom = (t: Trunk, c: Capsule) => Math.min(...[0, 1].map(i => {
  const at = inPart(t.chest, JOINTS.arm[i], TRUNK.chest);
  return room({ name: "", a: at, b: at, ra: RADII.upperArm[0], rb: RADII.upperArm[0] }, c);
}));
/** Room between a segment of radius ra to rb and a ski: the box of its running
 * length, waist-to-shovel width and standing height. */
export function skiRoom(mount: Place, a: V3, b: V3, ra: number, rb: number, e: RaceEquipment) {
  let gap = Infinity;
  const p = unturned(mount.turn, sub(a, mount.at)), q = unturned(mount.turn, sub(b, mount.at)), half = .5 * e.length;
  for (let n = 0; n <= 6; n++) {
    const t = n / 6, z = p[2] + (q[2] - p[2]) * t;
    if (Math.abs(z) > half) continue;
    const x = p[0] + (q[0] - p[0]) * t, y = p[1] + (q[1] - p[1]) * t;
    const dx = Math.abs(x) - .5 * skiWidth(z, e), dy = Math.max(y - STAND_HEIGHT, -y);
    gap = Math.min(gap, Math.hypot(Math.max(0, dx), Math.max(0, dy)) + Math.min(0, Math.max(dx, dy)) - ra - (rb - ra) * t);
  }
  return gap;
}
/** Height of the snow, in the heading frame. */
export type Ground = (x: number, z: number) => number;
/** How far a ski is over the snow (m), at its lowest place. */
export function skiHeight(mount: Place, ground: Ground, e: RaceEquipment) {
  let low = Infinity;
  for (let k = -4; k <= 4; k++) for (const x of [-.033, .033]) { const p = add(mount.at, turned(mount.turn, [x, 0, k / 9 * e.length])); low = Math.min(low, p[1] - ground(p[0], p[2])); }
  return low;
}
/** How far (m) the top sheet of a ski bent by `bend` is under the snow, at its
 * deepest place. */
export function skiBuried(mount: Place, bend: number, ground: Ground, e: RaceEquipment) {
  let deep = -Infinity;
  for (let k = -6; k <= 6; k++) {
    const t = .15 * k, z = t * e.length / 2, p = add(mount.at, turned(mount.turn, [0, sectionHeight(z, e.length, bend) + skiThickness(t), z]));
    deep = Math.max(deep, ground(p[0], p[2]) - p[1]);
  }
  return deep;
}
export const overSnow = (c: Capsule, ground: Ground, stops = [0, .25, .5, .75, 1]) => {
  let gap = Infinity;
  for (const t of stops) { const p = mix(c.a, c.b, t); gap = Math.min(gap, p[1] - ground(p[0], p[2]) - c.ra - (c.rb - c.ra) * t); }
  return gap;
};

/** The body a pole must not cross; the hand that holds it is left out. */
export function aroundPole(i: number, body: readonly Capsule[], arms: readonly Arm[]): Capsule[] {
  const o = 1 - i;
  return [...body, upperArmOf(i, arms[i]), foreArmOf(i, arms[i]), ...(arms[o] ? armCapsules(o, arms[o]) : [])];
}
/** Room (m) between the shaft and the body and skis, and what is closest. */
export function poleRoom(points: readonly V3[], around: readonly Capsule[], mounts: readonly Place[], e: RaceEquipment) {
  let gap = Infinity, worst = "";
  for (let n = 1; n < points.length - 1; n++) {
    const shaft: Capsule = { name: "", a: points[n - 1], b: points[n], ra: SHAFT_RADIUS, rb: SHAFT_RADIUS };
    for (const c of around) { const g = room(shaft, c); if (g < gap) { gap = g; worst = c.name; } }
    for (const m of mounts) { const g = skiRoom(m, shaft.a, shaft.b, SHAFT_RADIUS, SHAFT_RADIUS, e); if (g < gap) { gap = g; worst = "ski"; } }
  }
  return { gap, worst };
}
/** Room (m) between the shaft and the leg on its own side. The pole belongs
 * outside that leg or in front of it: over a level thigh, ahead of the shin.
 * Across the leg or behind it the room is negative, however far, and it goes
 * from one to the other without a jump. A pole that trails behind him, nearest
 * to the leg by its grip, may be behind it as well: only inside is wrong.
 *
 * Outside is the leg's own: the way its knee turns about. Of a racer who leans
 * by 65° the outside leg lies along the snow, and its outer side faces the sky. */
export function poleAside(points: readonly V3[], i: number, [thigh, shank]: readonly [Capsule, Capsule]) {
  const way = (c: Capsule) => unit(sub(c.b, c.a)), hinge = cross(way(thigh), way(shank)), bent = clamp((size(hinge) - .1) / .25, 0, 1);
  // A straight leg does not say it: there it is his side.
  const outer = (c: Capsule): V3 => { const d = way(c), level = unit([1 - d[0] * d[0], -d[0] * d[1], -d[0] * d[2]]); return bent ? unit(mix(level, unit(hinge), bent)) : level; };
  const front = (c: Capsule): V3 => cross(way(c), outer(c));
  const over = front(thigh), ahead = front(shank), knee = unit(add(over, ahead));
  let least = Infinity;
  for (const c of [thigh, shank]) {
    let gap = Infinity, near = 0, off: V3 = [0, 0, 0], at = 0, along = 0, past = 0;
    for (let n = 1; n < points.length - 1; n++) {
      const [d, s, t] = gapBetween(points[n - 1], points[n], c.a, c.b), room = d - c.ra - (c.rb - c.ra) * t, long = size(sub(points[n], points[n - 1]));
      if (room < gap) { gap = room; near = d; at = t; along = past + s * long; off = sub(mix(points[n - 1], points[n], s), mix(c.a, c.b, t)); }
      past += long;
    }
    const bend = c === thigh ? clamp((at - .6) / .4, 0, 1) : clamp(1 - at / .4, 0, 1), n = mix(c === thigh ? over : ahead, knee, bend);
    const toward = (front: number) => dot(off, unit(add(mul(outer(c), i === 0 ? -1 : 1), mul(n, front)))) / near;
    const side = near > 1e-6 ? Math.max(toward(.8), toward(-.8) - 2 * clamp(along / TRAILS, 0, 1)) : 0;
    least = Math.min(least, side < 0 ? gap - 2 * near * Math.min(1, -side / .35) : gap);
  }
  return least - SHAFT_RADIUS;
}
/** Length of the shaft under the grip (m) by which a pole trails. */
const TRAILS = .3;
/** Height of the lowest point of the shaft over the snow (m). */
export const poleHeight = (points: readonly V3[], ground: Ground) => Math.min(...points.slice(1).map(p => p[1] - ground(p[0], p[2]) - .002));
export { shaftOf };
