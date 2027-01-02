import { STANCE_HALF } from "./athlete/anatomy";
import { TOTAL_MASS } from "./athlete/dynamics";
import { detectBannerContact } from "./banner-contact";
import { beginMajorCrash, secondaryImpact, type ContactLevel } from "./crash";
import { gatePoles } from "./gate-geometry";
import { clamp, type Course, type SkierState } from "./types";

/* What the gates do to the racer, at 120 Hz. A pole or a panel is never a wall:
 * what he touches gives way and takes from him the momentum it is given, no
 * more. Whether a gate is passed is judged in Race and not here.
 *
 * The poles themselves are moved by what is drawn (src/render/gates/pole.ts):
 * they are too light to lead him anywhere (docs/PIQUETS.md). */

/** One upright: where it stands, and what of the racer is against it. */
interface Post { x: number; z: number; contact: boolean; low: boolean }
/** What stands at one end of the opening of a gate: a pole, and behind it the
 * second one of a panel. */
export interface PoleState {
  x: number;
  z: number;
  gate: number;
  side: number;
  heading?: number;
  slalom: boolean;
  /** The pole of the opening, then the outer pole of a panel. */
  posts: Post[];
  impacts: number;
}

/** What strikes: a shin or the guard of a hand, both hard, or an arm. */
export type ImpactKind = "none" | "shin" | "guard" | "arm";

/** Upright of 1.80 m and 0.3 kg/m (FIS Specifications for Flex Poles, 2020)
 * that turns about the middle of its joint, at 0.1 m: kg·m². */
const POLE_LENGTH = 1.8, HINGE = .1, POLE_INERTIA = .3 * (POLE_LENGTH - HINGE) ** 3 / 3;
/** Cloth of one panel (kg), and share of the speed a pole leaves him with:
 * estimates. */
const PANEL_MASS = .3, BOUNCE = .2;
/** Mass (kg) that takes from him as much as the pole does, struck at `height`
 * by a part of the body of `limb` kilograms. */
const felt = (height: number, limb: number) => {
  const pole = POLE_INERTIA / (height - HINGE) ** 2;
  return (1 + BOUNCE) * pole * limb / (pole + limb);
};
/** Shares of the mass of the body after Dempster and Winter: a forearm and its
 * hand with the pole he holds; below the knee, with the boot and the ski; the
 * trunk of a racer who slides on the snow. */
const ARM = 2.5, SHANK = 8.9, TRUNK = 40;
const SHIN_HEIGHT = .5, LYING_HEIGHT = .35;
const BY_SHIN = felt(SHIN_HEIGHT, SHANK);
const BY_BODY = felt(LYING_HEIGHT, TRUNK);
/** A panel has to come off when it is struck in the middle with 70 N·s (FIS
 * Specifications for Release Panels, 2019): the most that it takes from him. */
export const PANEL_RELEASE_NS = 70;
/** What bends his arm all the way (N·s). */
const STRONG = 40;

/** How far he reaches from the middle of his skis on the side he leans to (m),
 * upright, and for each metre that his body stands aside of his skis, and the
 * mass that it takes from him. In slalom and giant slalom his hand goes to the
 * pole, meets it at 1.2 and 0.8 m and pushes it down: in all, as much as one blow
 * at 0.7 m. In the speed races he keeps his arms by him and brushes it. Read off
 * the racer who is drawn, in the four races: 1.0 kg a slalom pole, 1.4 kg the two
 * poles of a panel in giant slalom. */
const CLEARING = { reach: [.50, 1.1], takes: felt(.7, ARM) } as const, BRUSHING = { reach: [.35, .95], takes: felt(1.1, ARM) } as const;
/** The same for a leg, behind that arm, which has the pole going down already: an
 * estimate, a third of what an upright one takes. In slalom the shin comes only
 * 0.06 s after the hand. At its height the pole has hardly moved, and the two of
 * them give it what a shin gives an upright one: 2.7 kg, as the racer who is drawn. */
const LEG = { reach: [.22, .70], takes: BY_SHIN / 3 } as const, SLALOM_LEG = { reach: [.26, .70], takes: BY_SHIN - CLEARING.takes } as const;
/** Half of the width of a boot in its stance, and of a body that lies (m). */
const BOOT = .17, LYING = .48;
const reach = ([upright, lean]: readonly [number, number], aside: number) => Math.max(BOOT, upright + lean * aside);
/** Below this height over the snow (m) the shins meet a pole. */
const SHIN_CLEARANCE = .8;
/** Below this speed (m/s) nothing is struck. */
const SLOW = 1.5;
/** Farther down or up the course than this (m), nothing is reached. */
const AROUND = 8;

/**
 * Plan position of a pole in the racer's frame: u across the stance (+ to the
 * right boot), w along the heading (+ ahead of the boots).
 */
function stanceFrame(s: Pick<SkierState, "x" | "z" | "heading">, x: number, z: number) {
  const dx = x - s.x, dz = z - s.z, c = Math.cos(s.heading), n = Math.sin(s.heading);
  return { u: dx * c - dz * n, w: dx * n + dz * c };
}
/** Feet clear of a pole only up to this height above the snow (m). */
const STRADDLE_MAX_HEIGHT = 1.6;

/**
 * Straddle ("enfourchement"): the pole passes between the two boots, from
 * ahead of them to behind them, during the step. The FIS rules judge a gate
 * passed only when both feet and both ski tips cross the gate line, so a
 * straddled pole is a missed gate. Returns where across the stance it passed.
 */
export function straddledPole(previous: Pick<SkierState, "x" | "z" | "heading" | "height">,
  current: Pick<SkierState, "x" | "z" | "heading" | "height">, x: number, z: number): number | null {
  if (Math.max(previous.height, current.height) > STRADDLE_MAX_HEIGHT) return null;
  const a = stanceFrame(previous, x, z), b = stanceFrame(current, x, z);
  if (!(a.w > 0 && b.w <= 0)) return null;
  const f = a.w / (a.w - b.w), u = a.u + (b.u - a.u) * f;
  return Math.abs(u) < STANCE_HALF ? u : null;
}

export class PoleSimulation {
  poles: PoleState[] = [];
  /** What happened during the last step. */
  lastImpacts = 0;
  lastImpactKind: ImpactKind = "none";
  lastImpactStrength = 0;
  lastBannerHit = false;
  lastBannerCrash = false;
  lastBannerSide = 0;
  lastBannerGate = -1;
  lastBannerPenetration = 0;
  lastContactLevel: ContactLevel | null = null;
  /** Gate whose inner pole passed between the boots. */
  lastStraddleGate = -1;
  lastStraddleSide = 0;
  private readonly touchedBanners = new Set<string>();

  private readonly arm: typeof CLEARING | typeof BRUSHING;
  private readonly leg: typeof LEG | typeof SLALOM_LEG;
  constructor(private readonly course: Course) {
    this.arm = course.id === "SL" || course.id === "GS" ? CLEARING : BRUSHING;
    this.leg = course.id === "SL" ? SLALOM_LEG : LEG;
    for (const gate of course.gates) {
      const all = gatePoles(gate), post = ({ x, z }: { x: number; z: number }): Post => ({ x, z, contact: false, low: false });
      for (const inner of all.filter(p => p.panel === "inner")) {
        const outer = all.find(p => p.panel === "outer" && p.side === inner.side);
        this.poles.push({
          x: inner.x, z: inner.z, heading: gate.heading, gate: gate.id, side: inner.side, slalom: gate.gateKind === "slalom",
          posts: outer ? [post(inner), post(outer)] : [post(inner)], impacts: 0,
        });
      }
    }
  }

  update(previous: SkierState, current: SkierState, _dt: number): void {
    this.lastImpacts = 0;
    this.lastImpactKind = "none";
    this.lastImpactStrength = 0;
    this.lastBannerHit = false;
    this.lastBannerCrash = false;
    this.lastBannerSide = 0;
    this.lastBannerGate = -1;
    this.lastBannerPenetration = 0;
    this.lastContactLevel = null;
    this.lastStraddleGate = -1;
    this.lastStraddleSide = 0;
    const down = Boolean(current.crashCause);
    // A body that slides goes under the cloth, whose lower edge is a metre up.
    if (!down && Math.hypot(current.vx, current.vz) > SLOW) this.cloth(previous, current);
    const least = Math.min(previous.z, current.z) - AROUND, most = Math.max(previous.z, current.z) + AROUND;
    for (const pair of this.poles) if (pair.z > least && pair.z < most) for (const post of pair.posts) this.post(previous, current, pair, post, down);
  }

  /** The panels, which stand outside the opening. */
  private cloth(previous: SkierState, current: SkierState) {
    for (const gate of this.course.gates) {
      if (gate.z < Math.min(previous.z, current.z) - gate.width / 2 - 2 || gate.z > Math.max(previous.z, current.z) + gate.width / 2 + 2) continue;
      const hit = detectBannerContact(previous, current, gate);
      if (!hit) continue;
      const key = `${hit.gateId}:${hit.side}`, first = !this.touchedBanners.has(key);
      if (!first && !hit.crash) continue;
      this.touchedBanners.add(key);
      this.lastBannerHit = true;
      this.lastBannerSide = hit.side;
      this.lastBannerGate = hit.gateId;
      this.lastBannerPenetration = hit.penetration;
      this.level(hit.level);
      this.feel(current, hit.side, hit.level === "light" ? .36 : .84);
      if (hit.crash) { this.through(current, hit.gateId, hit.side, Math.max(hit.penetration, hit.normalSpeed / 40)); return; }
      if (hit.level === "medium" && first) {
        this.slow(current, PANEL_MASS);
        current.balance = Math.max(0, current.balance - .12 * hit.penetration);
        current.skid = Math.max(current.skid, .22);
      }
    }
  }

  /** He goes through the panel, which opens: he falls. */
  private through(current: SkierState, gate: number, side: number, severity: number) {
    this.lastBannerHit = this.lastBannerCrash = true;
    this.lastBannerGate = gate; this.lastBannerSide = side;
    beginMajorCrash(current, "banner", side, severity);
    this.slow(current, PANEL_RELEASE_NS / Math.hypot(current.vx, current.vz));
  }

  /** One upright, along the way he has gone since the last step: at high speed
   * a look at where he is would miss it. */
  private post(previous: SkierState, current: SkierState, pair: PoleState, post: Post, down: boolean) {
    const mx = current.x - previous.x, mz = current.z - previous.z, way = mx * mx + mz * mz;
    const f = way < 1e-10 ? 0 : clamp(((post.x - previous.x) * mx + (post.z - previous.z) * mz) / way, 0, 1);
    const dx = post.x - previous.x - f * mx, dz = post.z - previous.z - f * mz, far = Math.hypot(dx, dz);
    const height = previous.height + f * (current.height - previous.height), speed = Math.hypot(current.vx, current.vz);
    const sway = current.mechanics?.sway, aside = sway && far > 1e-6 ? (sway.x * dx + sway.z * dz) / far : 0;
    const contact = height < POLE_LENGTH && far < (down ? LYING : reach(this.arm.reach, aside));
    const low = height < SHIN_CLEARANCE && far < (down ? LYING : reach(this.leg.reach, aside));
    const inner = post === pair.posts[0], cloth = pair.slalom ? 0 : PANEL_MASS;
    if (down) {
      // He slides into a post: his fall goes on.
      if (contact && !post.contact && speed > SLOW) {
        this.count(pair, "shin", .55);
        this.slow(current, BY_BODY);
        secondaryImpact(current, pair.side, speed / 24);
      }
    } else if (!current.crashCause && speed > SLOW) {
      // Touched by an arm, then by a shin when he passes nearer: it bends.
      const struck = (contact && !post.contact ? this.arm.takes + cloth : 0) + (low && !post.low ? this.leg.takes : 0);
      if (struck > 0) {
        const kind: ImpactKind = low ? "shin" : pair.slalom ? "guard" : "arm", strength = clamp(struck * speed / STRONG, .1, 1);
        this.count(contact && !post.contact ? pair : undefined, kind, strength);
        this.level(low ? "medium" : "light");
        this.slow(current, struck);
        this.feel(current, pair.side, strength);
        current.balance = clamp(current.balance - strength * (low ? .018 : .008), 0, 1);
      }
      // A fall needs the pole between the boots: in a panel gate the leg on the
      // wrong side is then inside the cloth, which cannot slide over a leg as
      // it slides under a shoulder, and the pole folds into the stance. A
      // slalom pole only folds between the legs: the gate is missed (FIS
      // rules), the racer goes on.
      const across = straddledPole(previous, current, post.x, post.z);
      if (across !== null) {
        this.count(struck > 0 ? undefined : pair, "shin", 1);
        this.level(pair.slalom ? "medium" : "violent");
        this.feel(current, pair.side, 1);
        // With the outer pole between them, one leg is through the panel.
        if (!inner) this.through(current, pair.gate, pair.side, Math.max(.5, speed / 38));
        else {
          this.lastStraddleGate = pair.gate; this.lastStraddleSide = pair.side;
          if (!pair.slalom) beginMajorCrash(current, "pole", across < 0 ? -1 : 1, Math.max(.5, speed / 38));
          this.slow(current, this.leg.takes + cloth);
        }
      }
    }
    post.contact = contact; post.low = low;
  }

  /** Takes from him what gets `mass` kilograms moving. */
  private slow(s: SkierState, mass: number) {
    const kept = TOTAL_MASS / (TOTAL_MASS + mass);
    s.vx *= kept; s.vz *= kept;
  }
  private feel(s: SkierState, side: number, strength: number) {
    s.poleImpact = Math.max(s.poleImpact, strength);
    s.poleImpactSide = side;
  }
  private count(pair: PoleState | undefined, kind: ImpactKind, strength: number) {
    if (pair) { pair.impacts++; this.lastImpacts++; }
    if (strength >= this.lastImpactStrength) { this.lastImpactKind = kind; this.lastImpactStrength = strength; }
  }
  private level(level: ContactLevel) {
    const order = ["light", "medium", "violent"];
    if (!this.lastContactLevel || order.indexOf(level) > order.indexOf(this.lastContactLevel)) this.lastContactLevel = level;
  }
}
