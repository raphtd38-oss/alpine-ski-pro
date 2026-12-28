import type { RaceEquipment } from "../../game/athlete/ski";
import { armCapsules, aroundPole, bootOf, foreArmOf, handOf, legCapsules, headOf, overSnow, poleHeight, poleRoom, room, shaftOf, skiRoom, trunkOf, type Capsule, type Ground } from "./clear";
import { BACK_BEND, type Figure } from "./figure";
import { LEG_RANGES, betweenLegs, hipAngles } from "./legs";
import { after, inverse, square, sub, unit, unturned, type V3 } from "./space";

/* Anatomical audit of the drawn racer (docs/SKIEUR.md): the joint angles that
 * clinical goniometry defines, and the clearance of every limb to the body,
 * to the skis, to the poles and to the snow. */

const DEG = 180 / Math.PI;
/** Active ranges of motion of the healthy adult, in degrees. Hips and knees:
 * legs.ts. Thoracolumbar: flexion 80, extension 25, lateral flexion 25 to 35,
 * rotation 30; neck: 45 aside, 45 forward, 45 to 70 back, 60 to 80 around;
 * elbow 150; forearm 80 to 90 both ways; wrist 20 and 30 to 35, 80 and 70.
 * Sources and how they were read: docs/SKIEUR.md. */
export const RANGES = {
  ...LEG_RANGES,
  backFlexion: [BACK_BEND[0] * DEG - .01, 80], backLateral: [-35, 35], backRotation: [-30, 30],
  neckFlexion: [-70, 45], neckLateral: [-45, 45], neckRotation: [-70, 70],
  elbowFlexion: [0, 150], forearmRotation: [-90, 90], wristDeviation: [-35, 20], wristFlexion: [-70, 80],
} as const;
export type Measure = keyof typeof RANGES;
interface Extreme { value: number; z: number }
export interface Violation { measure: string; value: number; z: number; detail?: string }

interface Found { name: string; value: number; detail?: string }
/** Every measure of a drawn posture: angles in degrees, clearances in m, with
 * what each clearance is to. */
export const measure = (f: Figure, e: RaceEquipment, ground: Ground, planted?: readonly boolean[]) => [...anglesOf(f), ...clearancesOf(f, e, ground, planted)];
/** Is a measure out of its range, or a clearance negative? */
export function isOut({ name, value }: Found) {
  const range = (RANGES as unknown as Record<string, readonly [number, number]>)[name];
  return range ? value < range[0] || value > range[1] : value < 0;
}

function anglesOf(f: Figure) {
  const out: Found[] = [], note = (name: string, value: number, detail?: string) => { out.push({ name, value, detail }); };
  const hips = f.legs.map(l => l.hip) as [V3, V3];
  f.legs.forEach((l, i) => {
    const h = hipAngles(hips, i, l.knee, l.ankle), thigh = unturned(f.pelvis.turn, sub(l.knee, l.hip));
    note("kneeFlexion", h.knee, "RL"[i]); note("hipFlexion", Math.atan2(thigh[2], -thigh[1]) * DEG, "RL"[i]); note("hipAbduction", h.abduction, "RL"[i]); note("hipRotation", h.rotation, "RL"[i]);
  });
  // Back: the chest seen from the pelvis; neck: the head seen from the chest.
  const back = bends(after(inverse(f.pelvis.turn), f.chest.turn)), neck = bends(after(inverse(f.chest.turn), f.head.turn));
  note("backFlexion", back.flexion); note("backLateral", back.lateral); note("backRotation", back.rotation);
  note("neckFlexion", neck.flexion); note("neckLateral", neck.lateral); note("neckRotation", neck.rotation);
  f.arms.forEach((a, i) => { note("elbowFlexion", a.flex * DEG, "RL"[i]); note("forearmRotation", a.turn * DEG, "RL"[i]); note("wristDeviation", a.tilt * DEG, "RL"[i]); note("wristFlexion", a.bend * DEG, "RL"[i]); });
  return out;
}
function clearancesOf(f: Figure, e: RaceEquipment, ground: Ground, planted: readonly boolean[] = [false, false]) {
  const out: Found[] = [], note = (name: string, value: number, detail?: string) => { if (Number.isFinite(value)) out.push({ name, value, detail }); };
  const legs = legCapsules(f.legs), trunk = trunkOf(f), head = headOf(f), arms = f.arms.flatMap((a, i) => armCapsules(i, a)), all = [...legs, ...trunk, head, ...arms];
  const least = (name: string, pairs: Iterable<[number, string]>) => { let gap = Infinity, worst = ""; for (const [g, w] of pairs) if (g < gap) { gap = g; worst = w; } note(name, gap, worst); };
  least("snowClearance", all.map(c => [overSnow(c, ground), c.name]));
  // A leg stands on its own ski, until its binding opens.
  const feet = [...all, ...f.mounts.map((m, i) => bootOf(i, m))];
  least("skiClearance", f.skis.flatMap((m, i) => feet.filter(c => m.open || c.name !== "shank" + "RL"[i] && c.name !== "boot" + "RL"[i]).map((c): [number, string] => [skiRoom(m, c.a, c.b, c.ra, c.rb, e), c.name + "/ski" + "RL"[i]])));
  const pairs: [number, string][] = [[betweenLegs(f.legs[0], f.legs[1]), "legs"]];
  f.arms.forEach((a, i) => {
    for (const p of [foreArmOf(i, a), handOf(i, a)]) for (const q of [...trunk, head, ...legs, ...(i ? [] : armCapsules(1, f.arms[1]))] as Capsule[]) pairs.push([room(p, q), p.name + "/" + q.name]);
  });
  least("bodyClearance", pairs);
  const slalom = e.id === "SL", body = [...trunk, head, ...legs];
  f.arms.forEach((a, i) => {
    const shaft = shaftOf(slalom, i, a), p = poleRoom(shaft, aroundPole(i, body, f.arms), f.skis, e);
    note("poleClearance", p.gap, p.worst + "/pole" + "RL"[i]);
    if (!planted[i]) note("poleHeight", poleHeight(shaft, ground), "pole" + "RL"[i]);
  });
  return out;
}
/** Flexion, lean toward +x and turn toward +x of a part over another. */
function bends(t: readonly [V3, V3, V3]) {
  const [x, y] = t;
  return { flexion: Math.atan2(y[2], Math.hypot(y[0], y[1])) * DEG, lateral: Math.atan2(y[0], Math.hypot(y[1], y[2])) * DEG,
    rotation: Math.atan2(-square(x, unit(y))[2], square(x, unit(y))[0]) * DEG };
}

export class RacerAudit {
  samples = 0;
  readonly min: Record<string, Extreme> = {};
  readonly max: Record<string, Extreme> = {};
  /** Samples out of range (joint range, or a negative clearance). */
  readonly violations: Violation[] = [];
  /** Measures a posture; `error` (m) is how far its bones are drawn from it. */
  sample(f: Figure, e: RaceEquipment, ground: Ground, z: number, planted?: readonly boolean[], error = 0) {
    this.samples++;
    for (const { name, value, detail } of [...measure(f, e, ground, planted), { name: "drawnAtItsPlace", value: .0005 - error, detail: undefined }]) {
      if (isOut({ name, value }) && this.violations.length < 400) this.violations.push({ measure: name, value, z, detail });
      if (!this.min[name] || value < this.min[name].value) this.min[name] = { value, z };
      if (!this.max[name] || value > this.max[name].value) this.max[name] = { value, z };
    }
  }
  report() { return { samples: this.samples, min: this.min, max: this.max, violations: this.violations, ranges: RANGES }; }
}
