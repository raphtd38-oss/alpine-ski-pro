import type { Point, SlGate } from "./planai";
export const SLALOM_DT = 1 / 120;
const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));
export type SkiTips = { left: Point; right: Point; feet: Point };
/** Tests actual ski-tip and feet crossings, not skier-centre proximity.
 * Forward direction is derived from each gate line and local course travel.
 * A backwards recross clears that member's earlier passage.
 * Recovery after an incorrectly crossed gate and ski-body collision need
 * race-engine integration. This is not a complete FIS adjudicator.
 */
export function crossing(g: SlGate, from: Point, to: Point, forward: Point) {
  const dx = g.outside.x - g.turning.x, dz = g.outside.z - g.turning.z;
  const length = Math.hypot(dx, dz);
  if (!length) return null;
  let nx = -dz / length, nz = dx / length;
  if (nx * forward.x + nz * forward.z < 0) { nx = -nx; nz = -nz; }
  const signed = (p: Point) => (p.x-g.turning.x)*nx + (p.z-g.turning.z)*nz;
  const a = signed(from), b = signed(to);
  if (a === b || (a < 0 && b < 0) || (a > 0 && b > 0) || a === 0) return null;
  const fraction = a / (a - b);
  const x = from.x + (to.x-from.x)*fraction - g.turning.x;
  const z = from.z + (to.z-from.z)*fraction - g.turning.z;
  const along = (x*dx + z*dz) / length;
  return { fraction, forward: b > a, inside: along >= 0 && along <= length };
}
export type GateVerdict = "pending" | "passed" | "straddle" | "missed";
export class SlalomGateJudge {
  private marks: Record<keyof SkiTips, boolean | null> = { left:null,right:null,feet:null };
  constructor(readonly gate: SlGate, readonly forward: Point) {}
  update(before: SkiTips, after: SkiTips): GateVerdict {
    for (const key of ["left","right","feet"] as const) {
      const hit = crossing(this.gate, before[key], after[key], this.forward);
      if (hit) this.marks[key] = hit.forward ? hit.inside : null;
    }
    return this.verdict();
  }
  verdict(): GateVerdict {
    const { left, right, feet } = this.marks;
    if (left !== null && right !== null && left !== right) return "straddle";
    if (left === null || right === null || feet === null) return "pending";
    return left && right && feet ? "passed" : "missed";
  }
}
/** Independent slalom pole: no speed-gate banner, SI angular impulse.
 * A renderer/collider must supply contact impulses; this module does not
 * currently detect mesh collisions or decide a crash.
 */
export type SlalomPole = { ax: number; az: number; wx: number; wz: number };
export const newSlalomPole = (): SlalomPole => ({ ax:0,az:0,wx:0,wz:0 });
const INERTIA = .29, SPRING = 15, DAMPING = 2.8, MAX_ANGLE = 1.48;
export function poleImpulse(p: SlalomPole, impulse: Point, contactHeight: number) {
  if (!Number.isFinite(impulse.x) || !Number.isFinite(impulse.z) || !Number.isFinite(contactHeight)) return;
  const lever = clamp(contactHeight, 0, 1.8);
  p.wx += impulse.x * lever / INERTIA;
  p.wz += impulse.z * lever / INERTIA;
}
export function stepSlalomPole(p: SlalomPole) {
  p.wx += (-SPRING*p.ax-DAMPING*p.wx)/INERTIA*SLALOM_DT;
  p.wz += (-SPRING*p.az-DAMPING*p.wz)/INERTIA*SLALOM_DT;
  p.ax += p.wx*SLALOM_DT;
  p.az += p.wz*SLALOM_DT;
  const bend = Math.hypot(p.ax,p.az);
  if (bend > MAX_ANGLE) {
    const scale = MAX_ANGLE/bend;
    p.ax *= scale; p.az *= scale;
    const radial = (p.wx*p.ax+p.wz*p.az)/(MAX_ANGLE*MAX_ANGLE);
    if(radial>0){p.wx-=p.ax*radial;p.wz-=p.az*radial;}
  }
}
