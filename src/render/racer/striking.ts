import type { Strikers } from "../gates/pair";
import type { Stage } from "./body";
import { BOOT_TOP, bodyCapsules, type Capsule } from "./clear";
import type { Arm, Figure, Leg } from "./figure";
import { add, mix, turned, type V3 } from "./space";

/* What of the racer strikes the gates: the segments of his body as they are
 * drawn, his boots, and in slalom the guards of his shins and of his poles
 * (docs/PIQUETS.md). */

/** Boots round the ankle and along the sole, in the frame of the ski (m). */
const CUFF = .062, FOOT = .05, HEEL: V3 = [0, .1, -.12], TOE: V3 = [0, .1, .17];
/** The guard of a slalom pole stands before the knuckles, along the pole, and
 * that of a shin over the suit (scripts/racer/extras.py). */
const GUARD = .022, GUARD_LOW: V3 = [0, -.06, .05], GUARD_HIGH: V3 = [0, .065, .05], SHIN_GUARD = .012;

const boots = (i: number, l: Leg, f: Figure): Capsule[] => {
  const side = i === 0 ? "R" : "L", m = f.mounts[i], at = (v: V3) => add(m.at, turned(m.turn, v));
  return [{ name: "cuff" + side, a: mix(l.knee, l.ankle, BOOT_TOP), b: l.ankle, ra: CUFF, rb: CUFF }, { name: "foot" + side, a: at(HEEL), b: at(TOE), ra: FOOT, rb: FOOT }];
};
const guard = (i: number, a: Arm): Capsule => ({ name: "guard" + (i === 0 ? "R" : "L"), a: add(a.grip, turned(a.pole, GUARD_LOW)), b: add(a.grip, turned(a.pole, GUARD_HIGH)), ra: GUARD, rb: GUARD });

/** From the hands inwards: the trunk last, as nothing pushes a pole into it. */
export function strikingParts(f: Figure, slalom: boolean): Capsule[] {
  const body = bodyCapsules(f), trunk = body.filter(c => c.name.startsWith("trunk")), limbs = body.filter(c => !c.name.startsWith("trunk")).reverse();
  if (slalom) for (const c of limbs) if (c.name.startsWith("shank")) { c.ra += SHIN_GUARD; c.rb += SHIN_GUARD; }
  return [...(slalom ? f.arms.map((a, i) => guard(i, a)) : []), ...limbs, ...f.legs.flatMap((l, i) => boots(i, l, f)), ...trunk];
}

/** Those segments in the world in the last two pictures. */
export class Striking implements Strikers {
  names: string[] = [];
  radii = new Float64Array(0);
  from = new Float64Array(0);
  to = new Float64Array(0);
  time = 0;
  /** Nobody can have come here from where he was drawn last: another run. */
  elsewhere = true;

  record(figure: Figure, stage: Stage, slalom: boolean, dt: number) {
    const parts = strikingParts(figure, slalom), size = parts.length * 6;
    if (this.to.length !== size) { this.from = new Float64Array(size); this.to = new Float64Array(size); this.radii = new Float64Array(parts.length * 2); this.time = -1; }
    this.names = parts.map(p => p.name);
    [this.from, this.to] = [this.to, this.from];
    parts.forEach((p, k) => { this.radii[k * 2] = p.ra; this.radii[k * 2 + 1] = p.rb; this.to.set(stage.toWorld(p.a), k * 6); this.to.set(stage.toWorld(p.b), k * 6 + 3); });
    const { from, to } = this, end = size - 6;
    this.elsewhere = this.time < 0 || Math.hypot(to[end] - from[end], to[end + 2] - from[end + 2]) > 2 + 45 * dt;
    if (this.elsewhere) from.set(to);
    this.time = dt;
  }
}
