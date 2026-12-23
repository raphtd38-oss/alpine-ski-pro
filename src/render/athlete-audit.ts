import { Mat4, Vec3, type GraphNode } from "playcanvas";
import { terrainHeight } from "../game/course";
import { skiWidth, type RaceEquipment } from "../game/athlete/ski";
import type { Course } from "../game/types";

/* Anatomical audit of the drawn athlete (milestone 4, docs/JALON4_BIOMECANIQUE.md).
 *
 * Reads the world positions of the rendered rig's bones, as the player sees
 * them, and measures the joint angles the clinical goniometry convention
 * defines, and the clearance of the limbs to the snow, to the skis and to the
 * other segments of the body. */

/** Active ranges of motion of the healthy adult, in degrees. Where sources
 * differ, the stricter value is kept (docs/JALON4_BIOMECANIQUE.md):
 * - knee 0-135, hip flexion 120, extension 20, abduction 40, adduction 20:
 *   norms after the American Academy of Orthopaedic Surgeons (AAOS);
 * - hip rotation: AAOS-based norms of 42.1 ± 9.6° internal and
 *   43.9 ± 8.4° external (Sports Health, 2020, table 1); the mean of the
 *   smaller one bounds both;
 * - elbow flexion 150, cervical lateral flexion 45: Norkin and White,
 *   Measurement of Joint Motion;
 * - thoracolumbar lateral flexion 25 (Norkin and White), rotation 30,
 *   extension 25; flexion 80 (AAOS), measured here over a pelvis that does
 *   not tilt, so it includes the pelvic tilt an athlete takes at the hip. */
export const ANATOMICAL_RANGES = {
  kneeFlexion: [0, 135],
  hipFlexion: [-20, 120],
  hipAbduction: [-20, 40],
  hipRotation: [-42, 42],
  trunkLateral: [-25, 25],
  trunkFlexion: [-25, 80],
  trunkRotation: [-30, 30],
  neckLateral: [-45, 45],
  elbowFlexion: [0, 150],
} as const;
export type AnatomicalMeasure = keyof typeof ANATOMICAL_RANGES;

/** Radii (m) of the capsules standing for the segments of this 1.82 m
 * athlete in a race suit: thigh, calf, upper arm, forearm, hand, trunk, head. */
export const SEGMENT_RADIUS = { thigh: .075, shank: .055, upperArm: .05, foreArm: .04, hand: .03, trunk: .12, head: .10 };
/** Height (m) of ski, plate and binding under the boot sole: FIS limits the
 * standing height to 50 mm (Specifications for Competition Equipment). */
const STAND_HEIGHT = .05;

interface Extreme { value: number; z: number }
export interface AuditReport {
  samples: number;
  min: Record<string, Extreme>;
  max: Record<string, Extreme>;
}

interface Capsule { name: string; a: Vec3; b: Vec3; r: number }

const sub = (a: Vec3, b: Vec3) => new Vec3().sub2(a, b);
const unit = (v: Vec3) => v.clone().normalize();
const DEG = 180 / Math.PI;
const angle = (a: Vec3, b: Vec3) => Math.acos(Math.max(-1, Math.min(1, unit(a).dot(unit(b))))) * DEG;
/** Component of v orthogonal to the unit vector n, normalised. */
const across = (v: Vec3, n: Vec3) => unit(v.clone().sub(n.clone().mulScalar(v.dot(n))));
/** Signed angle (deg) from a to b about the unit axis n. */
const about = (a: Vec3, b: Vec3, n: Vec3) => Math.atan2(new Vec3().cross(a, b).dot(n), a.dot(b)) * DEG;

/** Closest distance between segments pq and rs. */
/** Hip angles of one leg (degrees), measured as the audit measures them:
 * pelvis frame from the two hip centres and the heading of the rig. */
export function hipAngles(hipL: Vec3, hipR: Vec3, leg: "L" | "R", knee: Vec3, ankle: Vec3, heading: Vec3) {
  const hip = leg === "L" ? hipL : hipR, centre = hipL.clone().add(hipR).mulScalar(.5);
  const lateral = unit(sub(hipL, hipR));
  const forward = across(heading, lateral);
  const up = unit(new Vec3().cross(forward, lateral));
  if (up.y < 0) up.mulScalar(-1);
  const side = Math.sign(sub(hip, centre).dot(lateral)) || 1;
  const thigh = sub(knee, hip), calf = sub(ankle, knee), flexion = angle(thigh, calf);
  const axis = unit(thigh), plane = unit(new Vec3().cross(thigh, calf));
  return {
    knee: flexion,
    flexion: Math.atan2(thigh.dot(forward), -thigh.dot(up)) * DEG,
    abduction: Math.asin(Math.max(-1, Math.min(1, side * axis.dot(lateral)))) * DEG,
    rotation: flexion > 20 ? side * about(across(lateral, axis), plane, axis) : 0,
  };
}

export function segmentDistance(p: Vec3, q: Vec3, r: Vec3, s: Vec3) {
  const d1 = sub(q, p), d2 = sub(s, r), w = sub(p, r);
  const a = d1.dot(d1), e = d2.dot(d2), f = d2.dot(w);
  let t1 = 0, t2 = 0;
  if (a < 1e-12 && e < 1e-12) return w.length();
  if (a < 1e-12) t2 = Math.max(0, Math.min(1, f / e));
  else {
    const c = d1.dot(w);
    if (e < 1e-12) t1 = Math.max(0, Math.min(1, -c / a));
    else {
      const b = d1.dot(d2), den = a * e - b * b;
      t1 = den > 1e-12 ? Math.max(0, Math.min(1, (b * f - c * e) / den)) : 0;
      t2 = (b * t1 + f) / e;
      if (t2 < 0) { t2 = 0; t1 = Math.max(0, Math.min(1, -c / a)); }
      else if (t2 > 1) { t2 = 1; t1 = Math.max(0, Math.min(1, (b - c) / a)); }
    }
  }
  const c1 = p.clone().add(d1.mulScalar(t1)), c2 = r.clone().add(d2.mulScalar(t2));
  return c1.distance(c2);
}

/** Distance from a limb (capsule ab, radius r) to a ski: the box of its
 * running length, waist-to-shovel width and stand height. `inverse` takes
 * the world to the ski. */
export function skiGap(inverse: Mat4, a: Vec3, b: Vec3, r: number, e: RaceEquipment) {
  let gap = Infinity;
  for (let n = 0; n <= 6; n++) {
    const p = inverse.transformPoint(a.clone().lerp(a, b, n / 6));
    if (Math.abs(p.z) > .5 * e.length) continue;
    // Signed distance: inside the box, minus the way out of it.
    const dx = Math.abs(p.x) - .5 * skiWidth(p.z, e), dy = Math.max(p.y - STAND_HEIGHT, -p.y);
    gap = Math.min(gap, Math.hypot(Math.max(0, dx), Math.max(0, dy)) + Math.min(0, Math.max(dx, dy)) - r);
  }
  return gap;
}

export class AthleteAudit {
  samples = 0;
  readonly min: Record<string, Extreme> = {};
  readonly max: Record<string, Extreme> = {};

  /** Samples out of range (anatomical range, or a negative clearance). */
  readonly violations: { measure: string; value: number; z: number; detail?: string }[] = [];
  private detail = "";
  private note(name: string, value: number, z: number) {
    if (!Number.isFinite(value)) return;
    const range = (ANATOMICAL_RANGES as Record<string, readonly [number, number]>)[name];
    const out = range ? value < range[0] || value > range[1] : value < 0;
    if (out && this.violations.length < 400) this.violations.push({ measure: name, value, z, detail: this.detail || undefined });
    if (!this.min[name] || value < this.min[name].value) this.min[name] = { value, z };
    if (!this.max[name] || value > this.max[name].value) this.max[name] = { value, z };
  }

  /** Measure the posture currently drawn by an athlete rig. */
  sample(bones: Record<string, GraphNode>, root: GraphNode, mounts: GraphNode[], e: RaceEquipment, c: Course, z: number,
    poles: { gap: number; worst: string; height: number }[] = []) {
    this.samples++;
    const at = (name: string) => bones[name].getPosition().clone();
    const hip = { R: at("upperleg01.R"), L: at("upperleg01.L") };
    const knee = { R: at("lowerleg01.R"), L: at("lowerleg01.L") };
    const ankle = { R: at("foot.R"), L: at("foot.L") };
    const shoulder = { R: at("upperarm01.R"), L: at("upperarm01.L") };
    const elbow = { R: at("lowerarm01.R"), L: at("lowerarm01.L") };
    const wrist = { R: at("wrist.R"), L: at("wrist.L") };
    const finger = { R: at("finger3-2.R"), L: at("finger3-2.L") };
    const pelvis = at("root"), neck = at("neck01"), head = at("head");

    // Pelvis frame: lateral through the hip centres, forward along the
    // heading, up completing the frame.
    const lateral = unit(sub(hip.L, hip.R));
    const heading = new Vec3(); root.getWorldTransform().getZ(heading);
    const forward = across(heading, lateral);
    const up = unit(new Vec3().cross(forward, lateral));
    if (up.y < 0) up.mulScalar(-1);
    const centre = hip.L.clone().add(hip.R).mulScalar(.5);

    for (const s of ["R", "L"] as const) {
      const side = Math.sign(sub(hip[s], centre).dot(lateral)) || 1;
      const thigh = sub(knee[s], hip[s]), calf = sub(ankle[s], knee[s]);
      const flexion = angle(thigh, calf);
      this.note("kneeFlexion", flexion, z);
      this.note("hipFlexion", Math.atan2(thigh.dot(forward), -thigh.dot(up)) * DEG, z);
      this.note("hipAbduction", Math.asin(Math.max(-1, Math.min(1, side * unit(thigh).dot(lateral)))) * DEG, z);
      // Axial rotation: the plane of knee flexion about the femur, from the
      // pelvis frontal axis. Undefined with the knee nearly straight.
      if (flexion > 20) {
        const axis = unit(thigh), plane = unit(new Vec3().cross(thigh, calf));
        this.note("hipRotation", side * about(across(lateral, axis), plane, axis), z);
      }
      this.note("elbowFlexion", angle(sub(elbow[s], shoulder[s]), sub(wrist[s], elbow[s])), z);
    }

    // Trunk: pelvis-to-neck axis and shoulder line against the pelvis frame.
    const spine = unit(sub(neck, pelvis));
    this.note("trunkLateral", Math.asin(Math.max(-1, Math.min(1, spine.dot(lateral)))) * DEG, z);
    this.note("trunkFlexion", Math.atan2(spine.dot(forward), spine.dot(up)) * DEG, z);
    const shoulders = sub(shoulder.L, shoulder.R);
    this.note("trunkRotation", about(across(lateral, spine), across(shoulders, spine), spine), z);
    const chestLateral = across(shoulders, spine);
    this.note("neckLateral", Math.asin(Math.max(-1, Math.min(1, unit(sub(head, neck)).dot(chestLateral)))) * DEG, z);

    // Segments as capsules. The calf is kept to its part above the boot cuff.
    const R = SEGMENT_RADIUS;
    const capsules: Capsule[] = [];
    for (const s of ["R", "L"] as const) {
      const cuff = knee[s].clone().lerp(knee[s], ankle[s], .6);
      capsules.push({ name: "thigh" + s, a: hip[s], b: knee[s], r: R.thigh }, { name: "shank" + s, a: knee[s], b: cuff, r: R.shank },
        { name: "upperArm" + s, a: shoulder[s], b: elbow[s], r: R.upperArm }, { name: "foreArm" + s, a: elbow[s], b: wrist[s], r: R.foreArm },
        { name: "hand" + s, a: wrist[s], b: finger[s], r: R.hand });
    }
    const trunk: Capsule = { name: "trunk", a: pelvis, b: neck, r: R.trunk };
    capsules.push(trunk, { name: "head", a: head, b: head, r: R.head });

    // Snow: the lowest point of each capsule above the terrain surface.
    let snow = Infinity, snowWorst = "";
    for (const k of capsules) for (let i = 0; i <= 4; i++) {
      const p = k.a.clone().lerp(k.a, k.b, i / 4);
      const gap = p.y - terrainHeight(p.x, p.z, c) - k.r;
      if (gap < snow) { snow = gap; snowWorst = k.name; }
    }
    this.detail = snowWorst;
    this.note("snowClearance", snow, z);
    this.detail = "";

    // Skis: the box of each ski (running length, waist-to-shovel width,
    // stand height) against every capsule but the leg standing on it.
    let skis = Infinity, skiWorst = "";
    const inverse = new Mat4();
    for (const [i, mount] of mounts.entries()) {
      inverse.copy(mount.getWorldTransform()).invert();
      const own = i === 0 ? "R" : "L";
      for (const k of capsules) {
        if (k.name === "shank" + own) continue;
        const gap = skiGap(inverse, k.a, k.b, k.r, e);
        if (gap < skis) { skis = gap; skiWorst = k.name + "/ski" + own; }
      }
    }
    this.detail = skiWorst;
    this.note("skiClearance", skis, z);
    this.detail = "";

    // Body: pairs of segments that may meet without belonging to one joint.
    const by = (name: string) => capsules.find(k => k.name === name)!;
    const pairs: [string, string][] = [["thighR", "thighL"], ["shankR", "shankL"], ["thighR", "shankL"], ["thighL", "shankR"]];
    for (const s of ["R", "L"]) for (const t of ["foreArm", "hand"]) {
      pairs.push([t + s, "trunk"], [t + s, "thighR"], [t + s, "thighL"], [t + s, "head"]);
    }
    let body = Infinity, worst = "";
    for (const [a, b] of pairs) {
      const p = by(a), q = by(b);
      const gap = segmentDistance(p.a, p.b, q.a, q.b) - p.r - q.r;
      if (gap < body) { body = gap; worst = a + "/" + b; }
    }
    this.detail = worst;
    this.note("bodyClearance", body, z);
    this.detail = "";

    // Poles against the body and the skis, and over the snow (held-pole.ts).
    for (const [i, pole] of poles.entries()) {
      this.detail = pole.worst + "/pole" + "RL"[i];
      this.note("poleClearance", pole.gap, z);
      this.note("poleHeight", pole.height, z);
    }
    this.detail = "";
  }

  report(): AuditReport & { violations: AthleteAudit["violations"]; ranges: typeof ANATOMICAL_RANGES } {
    return { samples: this.samples, min: this.min, max: this.max, violations: this.violations, ranges: ANATOMICAL_RANGES };
  }
}
