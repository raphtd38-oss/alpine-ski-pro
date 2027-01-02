import { RAD } from "../../game/athlete/anatomy";
import { SKI_SYSTEM_MASS, skiWidth, type RaceEquipment } from "../../game/athlete/ski";
import { SUIT_SNOW_FRICTION } from "../../game/crash-slide";
import { isOut, measure } from "./audit";
import { DAMPING, BRAKE_TIPS, OPENING, holdOf, letsGo } from "./binding";
import type { Stage } from "./body";
import { BOOT_TOP, RADII, SHAFT_RADIUS } from "./clear";
import { ANKLE, BENT, ELBOW, ELBOW_MAX, HIPS, JOINTS, KNEE, KNEE_MAX, NECK_SHARE, REST, STRAIGHT, TRUNK, backOf, both, clavicleOf, figureOf, gripOf, handOn, neckOf, shoulderOf, type Figure, type Turns, type Two, type Wrist } from "./figure";
import { Solid, brake, part, pin, twist } from "./solid";
import { X, Y, Z, ZERO, about, add, after, along, between, byVector, cross, dot, gapBetween, inverse, mix, mul, shortest, size, square, sub, turned, unit, unturned, vector, yaw, type Turn, type V3 } from "./space";

/* A fall (docs/SKIEUR.md): once the skis no longer hold him, the racer is
 * fifteen bodies tied at the joints that gravity, the snow and his own muscles
 * move, from the posture last drawn and at its speed. Nothing is animated.
 * The slide itself, how far and into which net, stays that of the physics
 * (game/crash-slide.ts): his centre of mass follows it. His skis are two more
 * bodies: each is held by its binding until it lets go, and then goes its own
 * way (docs/FIXATIONS.md). */

const clip = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const arc = (v: number) => Math.asin(clip(v, -1, 1));

/** Time between two looks at what is near (s), and steps in between. */
const TICK = 1 / 120, STEPS = 8, STEP = TICK / STEPS;
/** Time (s) after which who hardly moves is at rest. */
const SETTLED = .6;
/** What is further than this (m) does not touch before the next look. */
const NEAR = .10;
/** Passes that put a drawing right, at most, and how often they start again. */
const MOST = 40, AGAIN = 12;
/** How far a bent shaft strays from the line between its ends (m), at most. */
const SAG = .20;
/** Room kept between two parts, and between a part and the snow (m); speed at
 * which parts that start closer make it (m/s), and joints out of range (rad/s). */
const ROOM = .012, SNOW_ROOM = .010, APART = .35, RETURN = 1.6;
/** How well a tie holds in a drawing (m). */
const HOLDS = .0015;
/** Friction on the snow: suit (crash-slide.ts), boots and helmet, shafts, skis
 * along and across, on their base and upside down, and the arms of a brake. A
 * brake must slow its ski on a slope of 28 degrees (ISO 11087), so by more than
 * .53 of its weight, most of which stands on these arms. A ski also digs in: with
 * an end that points into the snow (all of it at 20 degrees), and on its edge. */
const SLIDE = { suit: SUIT_SNOW_FRICTION, shell: .28, shaft: .12, brake: .8, base: [.05, .42], top: [.35, .5], digs: [.5, .6] } as const;
/** A ski that rolls down the slope on its binding and its brake sinks in at each
 * turn: the snow takes this much (m) times its load. A wheel as high as they are,
 * 8 cm, stops with it on the same 28 degrees. */
const ROLLS = .045;
/** How far (m) the snow runs under a ski it holds before most of the torque is
 * in the binding: the leg winds up first, softer than a race binding. */
const WINDS = .15;

/** Mass (kg), inertia across and about the segment (kg m2): shares of an 80 kg
 * body (Dempster's, as adapted by Winter, Biomechanics and Motor Control of
 * Human Movement) with helmet, boots, skis and poles. Thin parts turn about themselves a
 * little less easily than they would, for steadier ties. */
const BODY: Record<Part, readonly [number, number, number]> = {
  pelvis: [17, .22, .20], chest: [22.8, .46, .34], head: [7.3, .045, .045], thigh: [8, .135, .035], shin: [3.7, .062, .016],
  boot: [3.2, .040, .020], arm: [2.25, .018, .005], fore: [1.8, .020, .005], pole: [.3, .040, .004],
};
type Part = "pelvis" | "chest" | "head" | "thigh" | "shin" | "boot" | "arm" | "fore" | "pole";
/** A ski with its plate and binding, half of its mass in the middle: inertia
 * across it for one of a metre, and about itself. */
const SKI_INERTIA = [.045 * SKI_SYSTEM_MASS, .012] as const;
/** Centres of mass at rest. */
const LONG = { thigh: ["thigh", "shin", .433], shin: ["shin", "foot", .433], arm: ["arm", "fore", .436], fore: ["fore", "hand", .68] } as const;
const PELVIS = add(HIPS, [0, .07, 0]), CHEST: V3 = [0, 1.27, -.01], HEAD: V3 = [0, 1.636, .035];
/** Those of a boot and of a ski in the frame of the ski, and its middle, under
 * the sole, from there; height of the sole and half of its length. */
const BOOT: V3 = [0, .13, -.01], SKI: V3 = [0, .03, 0], UNDER = mul(SKI, -1), SOLE = .044, HALF_SOLE = .15;
const midway = (part: keyof typeof LONG) => both(i => { const [a, b, share] = LONG[part]; return mix(JOINTS[a][i], JOINTS[b][i], share); });
const CENTRE = { thigh: midway("thigh"), shin: midway("shin"), arm: midway("arm"), fore: midway("fore") };
const from = (a: V3, b: V3) => sub(a, b);
const HIP_IN_PELVIS = both(i => from(JOINTS.thigh[i], PELVIS)), HIPS_IN_PELVIS = from(HIPS, PELVIS);
const CHEST_FOOT = from(TRUNK.chest, CHEST), NECK_IN_CHEST = from(TRUNK.neck, CHEST), HEAD_FOOT = from(TRUNK.head, HEAD);
const HIP_IN_THIGH = both(i => from(JOINTS.thigh[i], CENTRE.thigh[i])), KNEE_IN_THIGH = both(i => from(JOINTS.shin[i], CENTRE.thigh[i]));
const KNEE_IN_SHIN = both(i => from(JOINTS.shin[i], CENTRE.shin[i])), ANKLE_IN_SHIN = both(i => from(JOINTS.foot[i], CENTRE.shin[i]));
const SHOULDER_IN_ARM = both(i => from(JOINTS.arm[i], CENTRE.arm[i])), ELBOW_IN_ARM = both(i => from(JOINTS.fore[i], CENTRE.arm[i]));
const ELBOW_IN_FORE = both(i => from(JOINTS.fore[i], CENTRE.fore[i])), WRIST_IN_FORE = both(i => from(JOINTS.hand[i], CENTRE.fore[i]));
/** Resting bend of the knee and of the elbow (rad). */
const bendOf = (a: V3, b: V3, axis: V3) => Math.atan2(dot(cross(a, b), axis), dot(a, b));
const KNEE_REST = both(i => bendOf(REST.thigh[i], REST.shin[i], KNEE[i])), ELBOW_REST = both(i => bendOf(REST.arm[i], REST.fore[i], ELBOW[i]));

/** Most a hip turns, in or out (rad), a little inside the range of audit.ts. */
const HIP_TURN = 36 * RAD;
/** Middle of the cone an arm moves in, and the hinge of its elbow there. */
const REACH = both(i => unit([i === 0 ? -.5 : .5, -.35, .75])), REACH_HINGE = both(i => turned(shortest(REST.arm[i], REACH[i]), ELBOW[i]));
/** Where a falling racer brings his limbs: to a loose crouch, arms ahead. */
const LOOSE = { back: 24 * RAD, hip: 50 * RAD, apart: 12 * RAD, knee: 62 * RAD, elbow: 62 * RAD, lean: 17 * RAD };
/** Stiffness of his muscles then (N m/rad) and how fast a joint stops turning
 * (1/s): far from holding him up, enough not to fall like a rag. */
const TONE = { back: [170, 9], neck: [34, 9], hip: [75, 6], knee: [48, 6], boot: [320, 20], shoulder: [20, 5], elbow: [11, 5] } as const;
/** He holds his last posture for about this long (s), this much stiffer. */
const HELD = .16, STIFF = 7;
/** Nobody who has fallen stays squatting on his skis: from this long after the
 * fall (s) and as long as his hips are higher than this over the snow (m), his
 * legs let him down on the side he leans to, folding as fast (m/s2), and the
 * more so (up to `most` times) the longer (s) he is held up, on both skis and
 * his hands for instance. */
const DOWN = { from: .5, over: .5, high: .36, by: .16, push: 5, fold: 5, long: .5, most: 5 } as const;
/** No part goes faster than this in the tumble, over the run (rad/s, m/s), nor
 * the end of a limb seen from the pelvis, nor his centre of mass off the snow,
 * nor a ski that is off. */
const FASTEST = { turn: 40, move: 13, end: 7.5, leap: 3, flies: 6 } as const;
/** Height (m) from which a slide has left the snow for more than a bump. */
const ALOFT = .05;
/** Is a part at rest? */
const lies = (s: Solid) => size(s.v) < .06 && size(s.w) < .35;
const atMost = (v: V3, most: number) => { const n = size(v); return n > most ? mul(v, most / n) : v; };
/** Fastest turn of a hand on its forearm (rad/s), and share by which a wrist at
 * the end of its range gives way to a pole that is caught. */
const HAND_TURN = 12, YIELD = .35;

/** A segment: its ends on one or two solids, and its radius at each. */
interface Rod { a: Solid; b: Solid; pa: V3; pb: V3; ra: number; rb: number; p: V3; q: V3 }
interface Pair { one: Rod; two: Rod; room: number; skis?: boolean }
interface OffSki { ski: number; rod: Rod; room: number;
  /** The boot that this rod is, or stands in: it is on its own ski as long as
   * the binding holds, and has to stay off it after that. */
  boot?: number }
/** A shaft and a limb or ski it must not go through, with the room to keep
 * along each of its lengths and the face of the ski each was last off. */
interface OffShaft { pole: number; rod?: Rod; ski?: number; room: number[]; face: (V3 | undefined)[] }
/** A part of the outside that may touch the snow: a ball in a solid. */
interface Foot { on: Solid; p: V3; r: number; kind: "suit" | "shell" | "shaft" | "ski" | "brake";
  /** The ski that has to be off for it to count. */
  loose?: number; room: number; load: number; x: number; z: number; h: number; gx: number; gz: number; n: V3; lever: V3 }
/** The net near a ski that is off: how far beyond it `from` is, and the way out. */
interface Wall { ski: number; edge: number; n: V3; from: V3 }
interface Link { a: Solid; b: Solid; first: Turn; goal: () => Turn; tone: readonly [number, number]; want: Turn; k: number }

export interface Snow {
  height(x: number, z: number): number; slope(x: number, z: number): readonly [number, number];
  /** How far beyond the nets a place is (m), and the way out through them. */
  net?(x: number, z: number): { edge: number; nx: number; nz: number };
}
/** What the physics says of the fall: place, height over the snow, level speed,
 * and time since it began; side (+1 toward his left) and how hard it is (.5 to
 * 1). */
export interface Slide { x: number; z: number; height: number; vx: number; vz: number; time: number; side: number; severity: number }
/** The racer as drawn. */
export interface Drawn { figure: Figure; stage: Stage }

export class Fall {
  /** Points of each shaft and middle of its grip, from its centre of mass. */
  private readonly shaft: Two<readonly V3[]>; private readonly grip: Two<V3>;
  private readonly pelvis: Solid; private readonly chest: Solid; private readonly head: Solid;
  private readonly thighs: Two<Solid>; private readonly shins: Two<Solid>; private readonly boots: Two<Solid>;
  private readonly arms: Two<Solid>; private readonly fores: Two<Solid>; private readonly poles: Two<Solid>;
  private readonly skis: Two<Solid>;
  readonly solids: Solid[];
  /** Time (s) since each binding has let go of its boot. */
  readonly loose: [number | undefined, number | undefined];
  /** How far past the first net each ski was when it came off (m). */
  private readonly past: [number | undefined, number | undefined] = [undefined, undefined];
  /** His own bodies, and what carries him: the skis he still has on are there. */
  private his: Solid[] = []; private under: Solid[] = [];
  private mass = 0;
  /** What holds his boots, how each stands over its ski in a drawing that is
   * put right, and the speed at which each ski went off. */
  private readonly hold_: ReturnType<typeof holdOf>; private stands: (Turn | undefined)[] = [];
  private readonly went: [number, number] = [0, 0];
  private readonly links: Link[];
  private readonly feet: Foot[] = [];
  private readonly grips: Two<Foot>;
  private readonly rods: Rod[] = [];
  private readonly hands: Two<Rod>;
  private readonly pairs: Pair[] = [];
  /** Limbs that must stay off each ski, and shafts off the body. */
  private readonly offSki: OffSki[] = [];
  private readonly offShaft: OffShaft[] = [];
  /** Those of them that are near, at the last look. */
  private near: { pairs: Pair[]; offSki: OffSki[]; offShaft: [OffShaft, number][]; feet: Foot[]; walls: Wall[] } = { pairs: [], offSki: [], offShaft: [], feet: [], walls: [] };
  /** Way to each hand from its shoulder (chest), each hand on its forearm, and
   * what its wrist does. */
  private readonly ways: Two<V3>; private readonly palms: Two<Turn>; private wrists: Two<Wrist>;
  private slack: (number | undefined)[] = [];
  private stops = 0;
  private slide: Slide;
  /** From the place of the physics to his centre of mass when it began. */
  private readonly offset: V3;
  private age = 0;

  constructor(last: Drawn, now: Slide, readonly equipment: RaceEquipment, private readonly snow: Snow, before?: Drawn) {
    this.slide = { ...now };
    const shaft = both(i => (equipment.id === "SL" ? STRAIGHT : BENT).map(([x, y, z]): V3 => [i === 0 ? -x : x, y, z])), poleAt = both(i => mul(shaft[i].reduce(add, ZERO), 1 / shaft[i].length));
    this.shaft = both(i => shaft[i].map(p => sub(p, poleAt[i]))); this.grip = both(i => mul(poleAt[i], -1));
    // Every solid where the last posture has it, right side first.
    type Put = [weight: readonly [number, number, number], at: V3, turn: Turn, axis: V3];
    const long = equipment.length, heavy = { ...BODY, ski: [SKI_SYSTEM_MASS, SKI_INERTIA[0] * long * long, SKI_INERTIA[1]] as const };
    const places = ({ figure: f, stage }: Drawn): Put[] => {
      const turn = yaw(stage.heading), put = (kind: keyof typeof heavy, joint: V3, t: Turn, reach: V3, axis: V3): Put => { const world = after(turn, t); return [heavy[kind], add(stage.toWorld(joint), turned(world, reach)), world, axis]; };
      const limb = (kind: keyof typeof LONG, i: number, joint: V3, t: Turn) => put(kind, joint, t, sub(CENTRE[kind][i], JOINTS[LONG[kind][0]][i]), REST[kind][i]);
      return [put("pelvis", f.hips, f.pelvis.turn, sub(PELVIS, HIPS), Y), put("chest", f.chest.at, f.chest.turn, sub(CHEST, TRUNK.chest), Y), put("head", f.head.at, f.head.turn, sub(HEAD, TRUNK.head), Y),
        ...[0, 1].flatMap(i => [limb("thigh", i, f.legs[i].hip, f.legs[i].thigh), limb("shin", i, f.legs[i].knee, f.legs[i].shin), put("boot", f.mounts[i].at, f.mounts[i].turn, BOOT, Z),
          limb("arm", i, f.arms[i].shoulder, f.arms[i].arm), limb("fore", i, f.arms[i].elbow, f.arms[i].fore), put("pole", f.arms[i].grip, f.arms[i].pole, poleAt[i], Y)]), ...f.skis.map(s => put("ski", s.at, s.turn, SKI, Z))];
    };
    const at = places(last);
    this.solids = at.map(([weight, c, t, axis]) => new Solid(...weight, axis, c, t));
    const [pelvis, chest, head] = this.solids, side = (k: number) => both(i => this.solids[3 + 6 * i + k]);
    this.pelvis = pelvis; this.chest = chest; this.head = head;
    this.thighs = side(0); this.shins = side(1); this.boots = side(2); this.arms = side(3); this.fores = side(4); this.poles = side(5);
    this.skis = both(i => this.solids[15 + i]); this.loose = both(i => (last.figure.skis[i].open > 0 ? OPENING * last.figure.skis[i].open : undefined));
    this.hold_ = holdOf(equipment); this.count();
    // A straight leg does not show how its thigh is turned: it starts from where
    // the hip can turn it.
    for (const i of [0, 1]) { const by = this.hipTurn(i); this.swing(i, clip(by, -HIP_TURN, HIP_TURN) - by); }
    this.wrists = both(i => { const { strain, turn, tilt, bend } = last.figure.arms[i]; return { strain, turn, tilt, bend }; });
    this.palms = both(i => after(inverse(last.figure.arms[i].fore), last.figure.arms[i].hand));
    this.ways = both(i => { const a = last.figure.arms[i], c = last.figure.chest; return unturned(c.turn, sub(a.grip, add(c.at, turned(c.turn, sub(JOINTS.arm[i], TRUNK.chest))))); });

    // He goes on as he moved, and tips over the way the physics says. The way
    // between the last two drawings tells the time between them.
    const run: V3 = [now.vx, 0, now.vz], rate = size(run), way = before ? sub(last.stage.toWorld(ZERO), before.stage.toWorld(ZERO)) : ZERO, far = Math.hypot(way[0], way[2]), was = before && rate > 1 && far > .005 ? places(before) : undefined;
    const [gx, gz] = snow.slope(now.x, now.z), pace: V3 = [now.vx, was ? way[1] / far * rate : gx * now.vx + gz * now.vz, now.vz], perSecond = was ? rate / far : 0;
    const centre = this.centre(), feet = mix(this.skis[0].c, this.skis[1].c, .5), ahead = rate > .5 ? unit(run) : turned(yaw(last.stage.heading), Z);
    const spin = mul(Y, now.side * (1.2 + 2 * now.severity)), tip = mul(ahead, -now.side * (1.6 + 2.1 * now.severity));
    this.solids.forEach((s, k) => {
      const own = was ? mul(sub(sub(s.c, was[k][1]), way), perSecond) : ZERO, turn = was ? mul(vector(after(s.t, inverse(was[k][2]))), perSecond) : ZERO;
      s.v = add(add(pace, atMost(own, 4)), add(cross(spin, sub(s.c, centre)), cross(tip, sub(s.c, feet))));
      s.w = add(atMost(turn, 9), add(spin, tip));
    });
    this.offset = sub(centre, [now.x, centre[1], now.z]);
    this.above = centre[1] - snow.height(now.x, now.z) - now.height;

    const link = (a: Solid, b: Solid, tone: readonly [number, number], goal: () => Turn): Link => { const first = after(inverse(b.t), a.t); return { a, b, first, goal, tone, want: first, k: 0 }; };
    this.links = [
      link(chest, pelvis, TONE.back, () => about(X, LOOSE.back)), link(head, chest, TONE.neck, () => this.headUp()),
      ...[0, 1].flatMap(i => {
        const s = i === 0 ? -1 : 1, { hip, apart, lean } = LOOSE, reach = unit([s * .62, -.25, .74]);
        const thigh = shortest(REST.thigh[i], [s * Math.sin(apart), -Math.cos(apart) * Math.cos(hip), Math.cos(apart) * Math.sin(hip)]), arm = shortest(REST.arm[i], reach);
        const knee = about(KNEE[i], LOOSE.knee - KNEE_REST[i]), elbow = about(ELBOW[i], LOOSE.elbow - ELBOW_REST[i]), boot = shortest(REST.shin[i], [0, -Math.cos(lean), -Math.sin(lean)]);
        return [link(this.thighs[i], pelvis, TONE.hip, () => thigh), link(this.shins[i], this.thighs[i], TONE.knee, () => knee), link(this.shins[i], this.boots[i], TONE.boot, () => boot),
          link(this.arms[i], chest, TONE.shoulder, () => arm), link(this.fores[i], this.arms[i], TONE.elbow, () => elbow)];
      }),
    ];

    // What can touch what.
    const rod = (a: Solid, pa: V3, ra: number, b: Solid, pb: V3, rb: number): Rod => { const r = { a, b, pa, pb, ra, rb, p: a.at(pa), q: b.at(pb) }; this.rods.push(r); return r; };
    const ball = (on: Solid, p: V3, r: number, kind: Foot["kind"] = "suit", loose?: number) => { const f: Foot = { on, p, r, kind, loose, room: SNOW_ROOM, load: 0, x: 0, z: 0, h: 0, gx: 0, gz: 0, n: Y, lever: ZERO }; this.feet.push(f); return f; };
    const trunk = both(i => { const s = (i === 0 ? -1 : 1) * .055, low = sub([s, 1, .018], PELVIS), high = sub([s, 1.3, .012], CHEST), [r0, r1] = RADII.trunk; ball(pelvis, low, r0); ball(chest, high, r1); ball(chest, sub([s, 1.15, .015], CHEST), .5 * (r0 + r1)); return rod(pelvis, low, r0, chest, high, r1); });
    const skull = rod(head, ZERO, RADII.head[0], head, ZERO, RADII.head[1]); ball(head, ZERO, RADII.head[0], "shell");
    const thighs = both(i => { const [r0, r1] = RADII.thigh; ball(this.thighs[i], HIP_IN_THIGH[i], r0); ball(this.thighs[i], KNEE_IN_THIGH[i], r1); ball(this.thighs[i], mix(HIP_IN_THIGH[i], KNEE_IN_THIGH[i], .5), .5 * (r0 + r1)); return rod(this.thighs[i], HIP_IN_THIGH[i], r0, this.thighs[i], KNEE_IN_THIGH[i], r1); });
    // The upper third of the thighs touches in anyone.
    const apart = both(i => rod(this.thighs[i], mix(HIP_IN_THIGH[i], KNEE_IN_THIGH[i], .33), .078, this.thighs[i], KNEE_IN_THIGH[i], RADII.thigh[1]));
    const shanks = both(i => { const [r0, r1] = RADII.shank, top = mix(KNEE_IN_SHIN[i], ANKLE_IN_SHIN[i], BOOT_TOP); ball(this.shins[i], KNEE_IN_SHIN[i], r0); ball(this.shins[i], top, r1, "shell"); return rod(this.shins[i], KNEE_IN_SHIN[i], r0, this.shins[i], top, r1); });
    const uppers = both(i => { const [r0, r1] = RADII.upperArm; ball(this.arms[i], SHOULDER_IN_ARM[i], r0); ball(this.arms[i], ELBOW_IN_ARM[i], r1); return rod(this.arms[i], SHOULDER_IN_ARM[i], r0, this.arms[i], ELBOW_IN_ARM[i], r1); });
    const fores = both(i => { const [r0, r1] = RADII.foreArm; ball(this.fores[i], WRIST_IN_FORE[i], r1); return rod(this.fores[i], ELBOW_IN_FORE[i], r0, this.fores[i], WRIST_IN_FORE[i], r1); });
    this.hands = both(i => rod(this.fores[i], WRIST_IN_FORE[i], RADII.hand[0], this.fores[i], this.gripIn(i), RADII.hand[1]));
    this.grips = both(i => ball(this.fores[i], this.gripIn(i), RADII.hand[1]));
    const half = .5 * long, soles = both(i => { const end = (z: number) => sub([0, SOLE + .054, z], BOOT); return rod(this.boots[i], end(.03 - HALF_SOLE), .045, this.boots[i], end(HALF_SOLE - .03), .045); });
    for (const i of [0, 1]) {
      for (const [p, r] of [[[0, .15, -.03], .058], [[0, .09, .14], .040], [[0, .10, -.14], .042]] as [V3, number][]) ball(this.boots[i], sub(p, BOOT), r, "shell");
      const on = (p: V3, r: number, kind: Foot["kind"], loose?: number) => ball(this.skis[i], sub(p, SKI), r, kind, loose);
      for (const t of [-.96, -.6, -.22, .22, .6, .86]) for (const s of [-1, 1]) on([s * (.5 * skiWidth(t * half, equipment) - .006), .008, t * half], .008, "ski");
      on([0, .075, .985 * half], .010, "ski");
      // Once it is off: the shoulders of its toe piece, its wings, its lever
      // (scripts/racer/binding.py), and the arms of its brake, which dig two
      // centimetres.
      for (const s of [-1, 1]) {
        on([s * .021, .064, .185], .020, "brake", i); on([s * .040, .0575, .145], .010, "brake", i); on([s * .012, .093, -.24], .019, "brake", i);
      }
      for (const tip of BRAKE_TIPS) on(add(tip, [0, .024, 0]), .004, "brake", i);
      for (const k of [0, 2, 3, 5, 7, 9]) ball(this.poles[i], this.shaft[i][k], SHAFT_RADIUS, "shaft");
      ball(this.poles[i], add(this.grip[i], [0, .05, 0]), .016, "shaft");
    }
    const skis = both(i => rod(this.skis[i], sub([0, .02, -.95 * half], SKI), .034, this.skis[i], sub([0, .02, .95 * half], SKI), .034));
    const pair = (one: Rod, two: Rod) => this.pairs.push({ one, two, room: ROOM, skis: one === skis[0] });
    pair(apart[0], apart[1]); pair(shanks[0], shanks[1]); pair(apart[0], shanks[1]); pair(apart[1], shanks[0]); pair(skis[0], skis[1]);
    for (const i of [0, 1]) {
      for (const p of [fores[i], this.hands[i]]) for (const q of [...trunk, skull, ...thighs, ...shanks]) pair(p, q);
      for (const q of [...thighs, ...shanks]) pair(uppers[i], q);
      const o = 1 - i, limbs = [...trunk, skull, ...thighs, ...uppers, ...fores, ...this.hands, shanks[o]];
      for (const r of limbs) this.offSki.push({ ski: i, rod: r, room: ROOM });
      this.offSki.push({ ski: i, rod: shanks[i], room: ROOM, boot: i }, { ski: i, rod: soles[i], room: ROOM, boot: i }, { ski: i, rod: soles[o], room: ROOM, boot: o });
      const room = () => shaft[i].slice(1).map(() => ROOM);
      for (const r of [...trunk, skull, ...thighs, ...shanks, ...uppers, ...fores, this.hands[o]]) this.offShaft.push({ pole: i, rod: r, room: room(), face: [] });
      for (const ski of [0, 1]) this.offShaft.push({ pole: i, ski, room: room(), face: [] });
    }
    for (const p of [uppers[0], fores[0], this.hands[0]]) for (const q of [uppers[1], fores[1], this.hands[1]]) if (p !== uppers[0] || q !== uppers[1]) pair(p, q);

    // What starts too close, or out of range, comes back without a jolt.
    this.ready();
  }

  /** Goes on to where the physics has him, `slide.time` seconds after the fall
   * began. */
  advance(slide: Slide) {
    const from = this.slide, ticks = Math.round((slide.time - from.time) / TICK);
    if (ticks < 1) return;
    const y = (s: Slide) => this.snow.height(s.x, s.z) + s.height, low = y(from), up = (y(slide) - low) / (slide.time - from.time);
    this.flies = Math.min(from.height, slide.height) > ALOFT;
    if (!this.flies) this.above = this.centre()[1] - y(slide);
    for (let n = 0; n < ticks; n++) {
      this.loose.forEach((t, i) => { if (t !== undefined) this.loose[i] = t + TICK; });
      if (this.calm >= SETTLED) { if (!this.stray()) break; continue; }
      this.age += TICK; this.look(APART * TICK); this.brace();
      for (let k = 1; k <= STEPS; k++) { const t = (n + k / STEPS) / ticks, at = (a: number, b: number) => a + (b - a) * t; this.step(STEP, [at(from.x, slide.x), low + up * t * (slide.time - from.time), at(from.z, slide.z)], [at(from.vx, slide.vx), up, at(from.vz, slide.vz)]); }
      this.calm = this.his.every(lies) ? this.calm + TICK : 0;
      if (this.calm >= SETTLED) { this.ready(); for (const s of this.his) s.weigh(Infinity); }
    }
    this.slide = { ...slide };
    if (this.calm < SETTLED) this.ready();
  }
  /** One look of a ski that goes on alone, once he lies still; does any? */
  private stray() {
    const off = [0, 1].filter(i => this.loose[i] !== undefined);
    if (off.every(i => lies(this.skis[i]) && this.loose[i]! > SETTLED)) return false;
    this.look(APART * TICK);
    for (let k = 0; k < STEPS; k++) {
      for (const i of off) this.skis[i].drift(STEP);
      for (const f of this.near.feet) f.load = 0;
      this.contacts(); this.alone(STEP);
      for (const f of this.near.feet) if (f.load > 0) this.rub(f, STEP);
    }
    return true;
  }
  /** The speeds of the skis that are off. */
  private alone(h: number) {
    for (const i of [0, 1]) if (this.loose[i] !== undefined) {
      const s = this.skis[i], [gx, gz] = this.snow.slope(s.c[0], s.c[2]);
      s.settle(h); s.still(ROLLS * this.near.feet.reduce((sum, f) => (f.on === s ? sum + f.load : sum), 0) / h); s.w = atMost(s.w, FASTEST.turn); s.v = atMost(s.v, this.went[i]);
      s.v = [s.v[0], Math.min(s.v[1], gx * s.v[0] + gz * s.v[2] + FASTEST.flies), s.v[2]];
    }
  }

  /* ----------------------------------------------------------- bindings */

  /** How a boot is turned on its ski (rad), about the axes of the ski. */
  private twisted(i: number) { const { t } = this.skis[i]; return unturned(t, vector(after(this.boots[i].t, inverse(t)))); }
  /** The springs that bring each boot back on its ski. */
  private bind(h: number) {
    for (const i of [0, 1]) if (this.loose[i] === undefined) {
      const turn = this.twisted(i), { t } = this.skis[i];
      [X, Y, Z].forEach((axis, k) => twist(this.boots[i], this.skis[i], mul(turned(t, axis), -turn[k]), 1 / (this.hold_.stiff[k] * h * h)));
    }
  }
  /** Opens a binding whose boot has turned too far: its ski goes its own way.
   * Not while he is let down from over his skis, for no force of the fall does
   * that. */
  private release(h: number, pace: V3) {
    for (const i of [0, 1]) if (this.loose[i] === undefined) {
      this.felt[i] = mix(this.felt[i], this.aside === ZERO ? this.twisted(i) : ZERO, 1 - Math.exp(-h * Math.hypot(pace[0], pace[2]) / WINDS));
      if (letsGo(this.felt[i])) { this.loose[i] = 0; this.went[i] = size(this.skis[i].v) + 3; this.count(); }
    }
  }
  /** What each binding feels of it (rad). */
  private readonly felt: [V3, V3] = [ZERO, ZERO];
  /** Counts what is his, and what he stands on: a ski that is off no longer. */
  private count() {
    const worn = this.skis.filter((_, i) => this.loose[i] === undefined);
    this.his = [...this.solids.slice(0, 15), ...worn]; this.under = [...this.boots, ...worn]; this.mass = this.his.reduce((m, s) => m + s.mass, 0);
  }
  /** Time (s) he has hardly moved for: he then stays as he lies. */
  private calm = 0;
  /** Time the simulation has come to (s). */
  get time() { return this.slide.time; }

  /** What lets him down from over his skis (m/s2), and against his boots. */
  private aside: V3 = ZERO; private against: V3 = ZERO;
  /** How long he has been held up over the snow (s). */
  private held = 0;
  /** Does the physics fly, and how far above its way he was when that began (m)? */
  private flies = false; private above = 0;
  private step(h: number, way: V3, pace: V3) {
    this.release(h, pace);
    if (this.aside !== ZERO) {
      for (const s of [this.pelvis, this.chest, this.head]) s.v = along(s.v, this.aside, h);
      for (const s of this.under) s.v = along(s.v, this.against, h);
    }
    for (const s of this.solids) s.drift(h);
    for (const l of this.links) twist(l.a, l.b, vector(after(after(l.b.t, l.want), inverse(l.a.t))), 1 / (l.k * h * h));
    this.bind(h); this.grasp(h);
    for (const f of this.near.feet) f.load = 0;
    this.hold(h);
    // Limits are taken along his way: down a steep slope at 130 km/h he comes
    // down at 17 m/s.
    for (const s of this.his) { s.settle(h); s.w = atMost(s.w, FASTEST.turn); s.v = add(pace, atMost(sub(s.v, pace), FASTEST.move)); }
    this.alone(h);
    this.temper([this.chest, this.head], HEAD_FOOT);
    for (const i of [0, 1]) { this.temper([this.arms[i], this.fores[i], this.poles[i]], ELBOW_IN_FORE[i], WRIST_IN_FORE[i]); this.temper([this.thighs[i], this.shins[i], this.boots[i], ...(this.loose[i] === undefined ? [this.skis[i]] : [])], KNEE_IN_SHIN[i], ANKLE_IN_SHIN[i]); }
    for (const p of this.poles) p.w = square(p.w, p.t[1]);
    for (const f of this.near.feet) if (f.load > 0) this.rub(f, h);
    for (const l of this.links) brake(l.a, l.b, 1 - Math.exp(-h * l.tone[1] * (1 + 3 * Math.exp(-this.age / HELD))));
    for (const i of [0, 1]) { brake(this.poles[i], this.fores[i], 1 - Math.exp(-h * 3)); if (this.loose[i] === undefined) brake(this.boots[i], this.skis[i], 1 - Math.exp(-h * DAMPING)); }
    // His centre of mass goes where the physics slides him.
    const c = this.centre(), v = mul(this.his.reduce((sum, s) => along(sum, s.v, s.mass), ZERO), 1 / this.mass), fade = Math.exp(-this.age / .8), [gx, gz] = this.fall;
    const dx = pace[0] - this.offset[0] * fade / .8 + 9 * (way[0] + this.offset[0] * fade - c[0]) - v[0], dz = pace[2] - this.offset[2] * fade / .8 + 9 * (way[2] + this.offset[2] * fade - c[2]) - v[2];
    // It leaves the snow, but no faster than a body thrown by a bump. Behind a
    // crest it flies as the physics does.
    const rise = this.touching ? gx * dx + gz * dz : 0, leap = v[1] + rise - pace[1];
    const pull: V3 = [dx, this.flies ? pace[1] + 9 * (way[1] + this.above - c[1]) - v[1] : rise - Math.max(0, leap - FASTEST.leap), dz];
    for (const s of this.his) s.v = add(s.v, pull);
  }
  /** Slows a limb whose end whips: its joints go no faster than `FASTEST.end`
   * seen from the pelvis. */
  private temper(limb: readonly Solid[], ...ends: readonly V3[]) {
    const v = this.pelvis.v, low = limb[1], k = FASTEST.end / Math.max(...ends.map(end => size(sub(low.speed(turned(low.t, end)), v))));
    if (k < 1) for (const s of limb) { s.v = mix(v, s.v, k); s.w = mul(s.w, k); }
  }
  /** Slope of the snow under his centre of mass. */
  private fall: readonly [number, number] = [0, 0];
  private touching = false;
  private centre() { return mul(this.his.reduce((sum, s) => along(sum, s.c, s.mass), ZERO), 1 / this.mass); }

  /** One pass over every tie; the snow has the last word. */
  private hold(h: number) {
    this.stops = 0; this.worst = 0;
    this.range(h); this.tie(); this.move();
    for (const p of this.near.pairs) {
      const { gap, n, one, two, on, by } = this.between(p);
      if (gap < p.room) part(on, sub(one, on.c), by, sub(two, by.c), n, this.off(p.room - gap));
    }
    this.contacts();
  }
  /** What must stay off the skis, the shafts, the nets and the snow. */
  private contacts() {
    for (const o of this.near.offSki) {
      const { gap, n, one, two, on } = this.overSki(o.ski, o.rod), ski = this.skis[o.ski];
      if (gap < o.room) part(on, sub(one, on.c), ski, sub(two, ski.c), n, this.off(o.room - gap));
    }
    for (const [o, k] of this.near.offShaft) {
      const { gap, n, one, two, on } = this.alongShaft(o, k), pole = this.poles[o.pole];
      if (gap < o.room[k]) part(pole, sub(one, pole.c), on, sub(two, on.c), n, this.off(o.room[k] - gap));
    }
    // A ski that is off stops at the nets, or where the net was when it came off under a racer lying in it.
    for (const w of this.near.walls) for (const end of [-1, 1]) {
      const s = this.skis[w.ski], r = turned(s.t, [0, 0, end * .48 * this.equipment.length]), out = w.edge + dot(w.n, sub(add(s.c, r), w.from));
      if (out > 0) s.push(r, mul(w.n, -out / s.give(r, w.n)));
    }
    for (const f of this.near.feet) {
      const lack = f.room - this.over(f);
      if (lack <= 0) continue;
      const load = this.off(lack) / f.on.give(f.lever, f.n);
      f.on.push(f.lever, mul(f.n, load)); f.load += load;
    }
  }
  /** Puts the last millimetres right without giving speed. All parts weigh the
   * same then: a forearm between the trunk and the snow must lift the trunk. */
  private tidy() {
    const before = this.solids.map(s => [s.c, s.t] as const);
    this.stands = both(i => (this.loose[i] === undefined ? after(inverse(this.skis[i].t), this.boots[i].t) : undefined));
    const settle = (weight: (s: Solid) => number) => {
      let least = Infinity;
      for (const s of this.solids) s.weigh(weight(s));
      for (let n = 0; n < MOST && (n === 0 || this.worst > HOLDS); n++) { this.hold(0); least = Math.min(least, this.worst); }
      return this.worst < Math.max(.02, 3 * least);
    };
    // So light a trunk, bent to its end, may go further off at each pass: it starts again with its own weight.
    if (!settle(s => 1 / s.mass)) { this.solids.forEach((s, i) => { [s.c, s.t] = before[i]; s.turnBy(ZERO); }); settle(() => 1); }
    for (const s of this.solids) s.weigh(1);
    this.stands = []; this.move();
  }
  /** Gets the posture ready to be drawn: sound as the audit sees it, and lifted
   * where the snow rises between the parts that lie on it. */
  private ready() {
    this.look(0);
    for (let n = 0, sound = false; n < AGAIN && !sound; n++) {
      // What the last round moved may have come near something else.
      if (n && this.age) this.look(0);
      let sunk = 0; sound = true; this.lift = 0; this.tidy();
      for (const one of measure(figureOf(this.posture()), this.equipment, this.ground)) if (isOut(one)) {
        if (one.name === "snowClearance" || one.name === "poleHeight") { sunk = Math.max(sunk, -one.value); continue; }
        sound = false;
        if (one.name === "hipRotation") this.swing(one.detail === "R" ? 0 : 1, Math.sign(one.value) * HIP_TURN - one.value * RAD);
      }
      if (sunk > 0) this.lift = sunk + .001;
    }
  }
  private lift = 0;
  /** Turn of a hip, outward (rad), and what turns it by that much: the knee goes
   * round the line from the hip to the ankle, which stay in place. */
  private hipTurn(i: number) {
    const { t } = this.thighs[i], way = turned(t, REST.thigh[i]), hinge = turned(t, KNEE[i]), level = unit(square(this.pelvis.t[0], way));
    return (i === 0 ? -1 : 1) * Math.atan2(dot(cross(level, hinge), way), dot(level, hinge));
  }
  private swing(i: number, by: number) {
    if (!by) return;
    const thigh = this.thighs[i], shin = this.shins[i], hip = thigh.at(HIP_IN_THIGH[i]), round = about(unit(sub(shin.at(ANKLE_IN_SHIN[i]), hip)), i === 0 ? -by : by);
    for (const s of [thigh, shin]) { s.c = add(hip, turned(round, sub(s.c, hip))); s.t = after(round, s.t); }
  }
  private readonly ground = (x: number, z: number) => this.snow.height(x, z);
  /** How far a tie was from holding (m), at worst in the pass. */
  private worst = 0;
  private off(lack: number) { this.worst = Math.max(this.worst, lack); return lack; }

  /* ------------------------------------------------------------- joints */

  /** Brings the ends of the bodies together. */
  private tie() {
    const { pelvis: p, chest: c, head: d } = this;
    const [low, a, b, e] = backOf(p.t, c.t), byChest = add(add(mul(a, .25), mul(b, .5)), mul(e, .75)), back = add(add(low, a), add(b, e));
    this.off(pin(p, add(turned(p.t, HIPS_IN_PELVIS), sub(back, byChest)), c, sub(turned(c.t, CHEST_FOOT), byChest)));
    const neck = neckOf(c.t, d.t);
    this.off(pin(c, along(turned(c.t, NECK_IN_CHEST), neck, 1 - NECK_SHARE), d, along(turned(d.t, HEAD_FOOT), neck, -NECK_SHARE)));
    for (const i of [0, 1]) {
      const thigh = this.thighs[i], shin = this.shins[i], boot = this.boots[i], arm = this.arms[i], fore = this.fores[i], pole = this.poles[i];
      this.off(pin(p, turned(p.t, HIP_IN_PELVIS[i]), thigh, turned(thigh.t, HIP_IN_THIGH[i])));
      this.off(pin(thigh, turned(thigh.t, KNEE_IN_THIGH[i]), shin, turned(shin.t, KNEE_IN_SHIN[i])));
      this.off(pin(shin, turned(shin.t, ANKLE_IN_SHIN[i]), boot, turned(boot.t, sub(ANKLE, BOOT))));
      if (this.loose[i] === undefined) {
        // A boot that leans turns over its toe, or over its heel; one that is
        // twisted turns under the leg.
        const ski = this.skis[i], stands = this.stands[i], hold = (z: number, way: V3) => {
          const at: V3 = [0, SOLE, z], ra = turned(boot.t, sub(at, BOOT)), rb = turned(ski.t, sub(at, SKI)), lack = dot(way, sub(add(ski.c, rb), add(boot.c, ra)));
          this.off(Math.abs(lack)); part(boot, ra, ski, rb, way, lack);
        };
        hold(HALF_SOLE * clip(-dot(boot.t[2], ski.t[1]) / .02, -1, 1), ski.t[1]); hold(ANKLE[2], ski.t[0]); hold(ANKLE[2], ski.t[2]);
        if (stands) twist(boot, ski, vector(after(after(ski.t, stands), inverse(boot.t))));
      }
      const chest = { at: add(c.c, turned(c.t, CHEST_FOOT)), turn: c.t };
      this.off(pin(c, sub(shoulderOf(clavicleOf(chest, i, turned(c.t, this.ways[i])), i), c.c), arm, turned(arm.t, SHOULDER_IN_ARM[i])));
      this.off(pin(arm, turned(arm.t, ELBOW_IN_ARM[i]), fore, turned(fore.t, ELBOW_IN_FORE[i])));
      this.off(pin(fore, add(turned(fore.t, WRIST_IN_FORE[i]), gripOf(i, after(fore.t, this.palms[i]))), pole, turned(pole.t, this.grip[i])));
    }
  }
  /** The hand follows the pole and turns it about itself, and the collarbone
   * follows the hand. */
  private grasp(h: number) {
    for (const i of [0, 1]) {
      const c = this.chest, fore = this.fores[i], pole = this.poles[i], held = handOn(i, fore.t, pole.t[1]), share = (v: V3) => mul(v, Math.min(1, HAND_TURN * h / (size(v) || 1)));
      this.palms[i] = after(byVector(share(vector(after(after(inverse(fore.t), held.hand), inverse(this.palms[i]))))), this.palms[i]);
      this.wrists[i] = { strain: 0, turn: held.turn, tilt: held.tilt, bend: held.bend };
      this.ways[i] = mix(this.ways[i], unturned(c.t, sub(pole.at(this.grip[i]), add(c.c, turned(c.t, sub(JOINTS.arm[i], CHEST))))), 1 - Math.exp(-h * 15));
      this.hands[i].pb = this.grips[i].p = this.gripIn(i);
      pole.turnBy(share(mul(pole.t[1], dot(vector(after(held.pole, inverse(pole.t))), pole.t[1]))));
    }
  }
  /** Middle of the grip in the frame of the forearm. */
  private gripIn(i: number) { return add(WRIST_IN_FORE[i], gripOf(i, this.palms[i])); }

  /** Correction that brings a value within bounds, none if it starts out of
   * them and comes back fast enough. */
  private stop(value: number, lo: number, hi: number, h: number, free = false) {
    const k = this.stops++;
    if (free) { this.slack[k] = undefined; return 0; }
    const out = value < lo ? value - lo : value > hi ? value - hi : 0, far = Math.abs(out), left = this.slack[k];
    const kept = left === undefined ? far : Math.min(far, Math.max(0, left - RETURN * h));
    this.slack[k] = kept;
    return Math.sign(out) * (kept - far);
  }
  /** Keeps every joint in the range of audit.ts, a little inside. */
  private range(h: number) {
    const { pelvis: p, chest: c, head: d } = this;
    const bend = (upper: Solid, lower: Solid, flex: readonly [number, number], aside: number, around: number) => {
      const [x, y] = after(inverse(lower.t), upper.t), f = arc(y[2]), l = arc(y[0]);
      const df = this.stop(f, flex[0] * RAD, flex[1] * RAD, h), dl = this.stop(l, -aside * RAD, aside * RAD, h), dr = this.stop(Math.atan2(-x[2], x[0]), -around * RAD, around * RAD, h);
      if (df || dl) { const a = Math.sin(l + dl), b = Math.sin(f + df); twist(upper, lower, turned(lower.t, cross(y, [a, Math.sqrt(Math.max(0, 1 - a * a - b * b)), b]))); }
      if (dr) twist(upper, lower, mul(upper.t[1], dr));
    };
    bend(c, p, [-22, 74], 31, 26); bend(d, c, [-64, 40], 40, 62);
    for (const i of [0, 1]) {
      const s = i === 0 ? -1 : 1, thigh = this.thighs[i], shin = this.shins[i], boot = this.boots[i], arm = this.arms[i], fore = this.fores[i];
      // Hip: raised, apart, turned.
      const way = turned(thigh.t, REST.thigh[i]), t = unturned(p.t, way), a = arc(s * t[0]), f = Math.atan2(t[2], -t[1]), da = this.stop(a, -17 * RAD, 37 * RAD, h), df = this.stop(f, -17 * RAD, 124 * RAD, h);
      if (da || df) twist(thigh, p, turned(p.t, cross(t, [s * Math.sin(a + da), -Math.cos(a + da) * Math.cos(f + df), Math.cos(a + da) * Math.sin(f + df)])));
      const dr = this.stop(this.hipTurn(i), -HIP_TURN, HIP_TURN, h);
      if (dr) twist(thigh, p, mul(way, s * dr));
      this.bendOnly(shin, thigh, KNEE[i], REST.shin[i], REST.thigh[i], KNEE_MAX - 2 * RAD, h);
      // The shin in its boot.
      const up = mul(turned(shin.t, REST.shin[i]), -1), u = unturned(boot.t, up), lean = Math.atan2(u[2], u[1]), aside = arc(u[0]), dl = this.stop(lean, 5 * RAD, 33 * RAD, h), ds = this.stop(aside, -4 * RAD, 4 * RAD, h);
      if (dl || ds) this.inBoot(i, turned(boot.t, cross(u, [Math.sin(aside + ds), Math.cos(aside + ds) * Math.cos(lean + dl), Math.cos(aside + ds) * Math.sin(lean + dl)])));
      const axis = turned(shin.t, KNEE[i]), across = unit(square(boot.t[0], up)), dt = this.stop(Math.atan2(dot(cross(across, axis), up), dot(across, axis)), -12 * RAD, 12 * RAD, h);
      if (dt) this.inBoot(i, mul(up, dt));
      // Shoulder: a wide cone ahead and outward, and the turn of the arm.
      const m = REACH[i], w = unturned(c.t, turned(arm.t, REST.arm[i])), dc = this.stop(Math.acos(clip(dot(m, w), -1, 1)), 0, 106 * RAD, h);
      if (dc) twist(arm, c, turned(c.t, mul(unit(cross(m, w)), dc)));
      const plain = turned(shortest(m, w), REACH_HINGE[i]), own = unturned(c.t, turned(arm.t, ELBOW[i])), db = this.stop(s * Math.atan2(dot(cross(plain, own), w), dot(plain, own)), -92 * RAD, 72 * RAD, h);
      if (db) twist(arm, c, turned(c.t, mul(w, s * db)));
      this.bendOnly(fore, arm, ELBOW[i], REST.fore[i], REST.arm[i], ELBOW_MAX - 2 * RAD, h);
      this.wrist(i, h);
    }
  }
  /** Turns a shin by v against its boot, which takes the ski that it stands on
   * along: a leg at the end of its reach gives way before a race binding, whose
   * hold is several times what turns a knee out of joint. */
  private inBoot(i: number, v: V3) {
    const angle = size(v), shin = this.shins[i], foot = this.loose[i] === undefined ? [this.boots[i], this.skis[i]] : [this.boots[i]];
    if (angle < 1e-7) return;
    const n = mul(v, 1 / angle), of = (s: Solid) => dot(n, s.spin(n)), ease = 1 / foot.reduce((sum, s) => sum + 1 / of(s), 0), by = angle / (of(shin) + ease);
    const mass = foot.reduce((sum, s) => sum + s.mass, 0), centre = mul(foot.reduce((sum, s) => along(sum, s.c, s.mass), ZERO), 1 / mass), turn = mul(n, -by * ease);
    shin.turnBy(mul(shin.spin(n), by));
    for (const s of foot) { s.c = add(s.c, cross(turn, sub(s.c, centre))); s.turnBy(turn); }
  }
  /** The pole in the hand goes as far as the wrist tilts and the forearm turns;
   * the turn means nothing for a pole along the forearm. */
  private wrist(i: number, h: number) {
    const fore = this.fores[i], pole = this.poles[i], { way, thumb, palm } = handOn(i, fore.t, pole.t[1]), up = pole.t[1], off = cross(way, up), sine = size(off);
    const da = this.stop(Math.atan2(sine, dot(way, up)), 60 * RAD, 104 * RAD, h);
    if (da) twist(pole, fore, mul(sine > .02 ? off : cross(way, thumb), YIELD * da / Math.max(sine, .02)));
    const turn = Math.atan2(dot(up, palm), dot(up, thumb)) - 6 * RAD, db = this.stop(Math.atan2(Math.sin(turn), Math.cos(turn)), -78 * RAD, 78 * RAD, h, sine < .4);
    if (db) twist(pole, fore, mul(way, (i === 0 ? -YIELD : YIELD) * db));
  }
  /** A hinge: `low` bends over `high` about one axis, from straight to `most`. */
  private bendOnly(low: Solid, high: Solid, axis: V3, lowWay: V3, highWay: V3, most: number, h: number) {
    const hinge = turned(high.t, axis);
    twist(low, high, cross(turned(low.t, axis), hinge));
    const d = this.stop(bendOf(turned(high.t, highWay), turned(low.t, lowWay), hinge), 1 * RAD, most, h);
    if (d) twist(low, high, mul(hinge, d));
  }

  /* ------------------------------------------------------------ muscles */

  /** The posture the muscles pull to: the last one, then a loose crouch. */
  private brace() {
    const held = Math.exp(-this.age / HELD);
    for (const l of this.links) { l.want = between(l.first, l.goal(), 1 - held); l.k = l.tone[0] * (1 + STIFF * held); }
    const { c } = this.pelvis, up = clip((c[1] - this.snow.height(c[0], c[2]) - DOWN.high) / DOWN.by, 0, 1) * clip((this.age - DOWN.from) / DOWN.over, 0, 1);
    this.aside = this.against = ZERO; this.held = up ? this.held + up * TICK : 0;
    if (!up) return;
    const [a, b] = this.boots, way = unit([a.t[2][0] + b.t[2][0], 0, a.t[2][2] + b.t[2][2]]), across: V3 = [way[2], 0, -way[0]], off = dot(sub(c, mul(add(a.c, b.c), .5)), across);
    const side = Math.abs(off) > .05 ? Math.sign(off) : this.slide.side || 1, heavy = this.pelvis.mass + this.chest.mass + this.head.mass, tired = up * Math.min(DOWN.most, 1 + this.held / DOWN.long);
    this.aside = add(mul(across, side * DOWN.push * tired), [0, -DOWN.fold * up, 0]); this.against = mul(this.aside, -heavy / this.under.reduce((m, s) => m + s.mass, 0));
  }
  /** The neck lifts the head off the snow, whichever side he lies on. */
  private headUp(): Turn {
    const up = unturned(this.chest.t, Y);
    return shortest(Y, unit([Math.sin(30 * RAD * up[0]), 1, Math.sin(38 * RAD * up[2])]));
  }

  /* ----------------------------------------------------------- contacts */

  private move() { for (const r of this.rods) { r.p = r.a.at(r.pa); r.q = r.b.at(r.pb); } }
  /** Room between two segments, and where they are closest. */
  private between({ one: p, two: q }: Pair) {
    const [d, s, t] = gapBetween(p.p, p.q, q.p, q.q), one = mix(p.p, p.q, s), two = mix(q.p, q.q, t), n = d > 1e-6 ? mul(sub(one, two), 1 / d) : Y;
    return { gap: d - p.ra - (p.rb - p.ra) * s - q.ra - (q.rb - q.ra) * t, n, one, two, on: s < .5 ? p.a : p.b, by: t < .5 ? q.a : q.b };
  }
  /** Room between a limb and the box of a ski and its binding (clear.ts), and
   * the face of the box it is off. A thin shaft inside the box goes back out
   * by the face it came from. */
  private overSki(i: number, r: Rod, from?: V3) {
    const ski = this.skis[i], centre = ski.at(UNDER), half = .5 * this.equipment.length, p = unturned(ski.t, sub(r.p, centre)), q = unturned(ski.t, sub(r.q, centre));
    let gap = Infinity, face: V3 = Y, share = 0;
    if (Math.min(p[1], q[1]) > .4 || Math.min(Math.abs(p[0]), Math.abs(q[0])) > .5 && p[0] * q[0] > 0) return { gap, n: Y, one: r.p, two: r.p, on: r.a, face };
    for (let k = 0; k <= 6; k++) {
      const t = k / 6, at = mix(p, q, t), z = clip(at[2], -half, half), half_: V3 = [.5 * skiWidth(z, this.equipment), .025, half], off: V3 = [at[0], at[1] - .025, at[2]];
      const out = off.map((v, j) => Math.abs(v) - half_[j]) as unknown as V3, way = off.map((v, j) => (v < 0 ? -1 : 1) * Math.max(0, out[j])) as unknown as V3, most = Math.max(...out), deep = most <= 0;
      let g = deep ? most : size(way), n: V3 = deep ? out.map((v, j) => (v === most ? (off[j] < 0 ? -1 : 1) : 0)) as unknown as V3 : mul(way, 1 / g);
      if (deep && from) { n = from; g = dot(n, off) - half_.reduce((sum, v, j) => sum + v * Math.abs(n[j]), 0); }
      g -= r.ra + (r.rb - r.ra) * t;
      if (g < gap) { gap = g; share = t; face = n; }
    }
    const n = turned(ski.t, face), one = mix(r.p, r.q, share);
    return { gap, n, one, two: along(one, n, -gap), on: share < .5 ? r.a : r.b, face };
  }
  /** Room between a length of shaft and a limb or a ski. */
  private alongShaft(o: OffShaft, k: number) {
    const pole = this.poles[o.pole], p = pole.at(this.shaft[o.pole][k]), q = pole.at(this.shaft[o.pole][k + 1]), r: Rod = { a: pole, b: pole, pa: p, pb: q, ra: SHAFT_RADIUS, rb: SHAFT_RADIUS, p, q };
    if (o.rod) { const c = this.between({ one: r, two: o.rod, room: 0 }); return { ...c, on: c.by }; }
    const c = this.overSki(o.ski!, r, o.face[k]);
    if (c.gap > -SHAFT_RADIUS) o.face[k] = c.gap < NEAR ? c.face : undefined;
    return { ...c, on: this.skis[o.ski!] };
  }
  /** Looks at the snow under every part and at what is near what. Parts that
   * were too close may be `more` further apart than at the last look. Once he
   * lies still, only what is near a ski that is off counts. */
  private look(more: number) {
    const slopes = new Map<Solid, readonly [number, number]>(), c = this.centre(), first = this.age === 0, lying = this.calm >= SETTLED;
    const off = (ski?: number) => ski !== undefined && this.loose[ski] !== undefined, moves = (ski?: number) => !lying || off(ski);
    this.touching = this.near.feet.some(f => f.load > 0 && this.his.includes(f.on));
    this.fall = this.snow.slope(c[0], c[2]);
    for (const s of this.solids) slopes.set(s, this.snow.slope(s.c[0], s.c[2]));
    const kept = (was: number, most: number, gap: number) => Math.min(most, first ? gap : was + more);
    const keep = <T extends { room: number }>(all: T[], most: number, gap: (one: T) => number, counts?: (one: T) => boolean) => all.filter(one => {
      const g = gap(one), so = !counts || counts(one);
      one.room = so ? kept(one.room, most, g) : Math.min(most, g);
      return so && g < NEAR;
    });
    this.move();
    const offShaft: [OffShaft, number][] = [];
    for (const o of this.offShaft) if (moves(o.ski)) {
      const pole = this.poles[o.pole], points = this.shaft[o.pole], far = !first && o.rod !== undefined && gapBetween(pole.at(points[0]), pole.at(points[points.length - 1]), o.rod.p, o.rod.q)[0] > SAG + NEAR + o.rod.ra;
      o.room = o.room.map((was, k) => { const g = far ? NEAR : this.alongShaft(o, k).gap; if (g < NEAR) offShaft.push([o, k]); return kept(was, ROOM, g); });
    }
    const near = this.snow.net, walls = [0, 1].flatMap((ski): Wall[] => {
      const from = this.skis[ski].c, net = near && off(ski) ? near(from[0], from[2]) : undefined;
      if (!net) return [];
      const edge = net.edge - (this.past[ski] ??= Math.max(0, net.edge));
      return edge > -2 ? [{ ski, edge, n: [net.nx, 0, net.nz], from }] : [];
    });
    this.near = {
      offShaft, walls, pairs: keep(lying ? this.pairs.filter(p => p.skis) : this.pairs, ROOM, p => this.between(p).gap),
      offSki: keep(this.offSki.filter(o => moves(o.ski)), ROOM, o => this.overSki(o.ski, o.rod).gap, o => o.boot !== o.ski || off(o.ski)),
      feet: keep(lying ? this.feet.filter(f => [0, 1].some(i => off(i) && f.on === this.skis[i])) : this.feet, SNOW_ROOM, f => {
        const w = f.on.at(f.p), [gx, gz] = slopes.get(f.on)!, v = f.on.speed(sub(w, f.on.c)), dx = v[0] * TICK, dz = v[2] * TICK, far = dx * dx + dz * dz;
        // The plane goes through the snow here and where the part goes: over a
        // crease it meets the other slope at its own speed, not in one step.
        f.x = w[0]; f.z = w[2]; f.h = this.snow.height(f.x, f.z); f.load = 0;
        const turn = far > 1e-5 ? (this.snow.height(f.x + dx, f.z + dz) - f.h - gx * dx - gz * dz) / far : 0;
        f.gx = gx + turn * dx; f.gz = gz + turn * dz; f.n = unit([-f.gx, 1, -f.gz]);
        return this.over(f);
      }, f => f.loose === undefined || off(f.loose)),
    };
  }
  /** Height of a part over the snow, square to it (m). */
  private over(f: Foot) {
    const w = f.on.at(f.p);
    f.lever = sub(along(w, f.n, -f.r), f.on.c);
    return (w[1] - f.h - f.gx * (w[0] - f.x) - f.gz * (w[2] - f.z)) * f.n[1] - f.r;
  }
  /** Friction of the snow on a part that presses on it. */
  private rub(f: Foot, h: number) {
    const v = square(f.on.speed(f.lever), f.n), rate = size(v);
    if (rate < 1e-5) return;
    let way = mul(v, -1 / rate), grip: number;
    if (f.kind === "ski") {
      // A ski glides along itself and scrapes across.
      const flat = dot(f.on.t[1], f.n), end = dot(f.on.t[2], f.n), [glides, scrapes] = flat > 0 ? SLIDE.base : SLIDE.top;
      const glide = glides + SLIDE.digs[0] * Math.min(1, 3 * Math.abs(end)), scrape = scrapes + SLIDE.digs[1] * (1 - flat * flat), a = unit(square(f.on.t[2], f.n)), b = cross(f.n, a), va = glide * dot(v, a), vb = scrape * dot(v, b);
      grip = Math.hypot(va, vb) / rate; way = unit(add(mul(a, -glide * va), mul(b, -scrape * vb)));
    } else grip = SLIDE[f.kind];
    f.on.kick(f.lever, mul(way, Math.min(grip * f.load / h, -dot(v, way) / f.on.give(f.lever, way))));
  }

  /** The racer as he lies, in the world. */
  posture(): Turns {
    const two = (all: Two<Solid>): Two<Turn> => [all[0].t, all[1].t];
    return { hips: add(this.pelvis.at(HIPS_IN_PELVIS), [0, this.lift, 0]), pelvis: this.pelvis.t, chest: this.chest.t, head: this.head.t, thighs: two(this.thighs), shins: two(this.shins), mounts: two(this.boots),
      skis: both(i => { const s = this.skis[i], t = this.loose[i], at = s.at(UNDER); return { at: t === undefined ? add(at, [0, this.lift, 0]) : at, turn: s.t, open: t === undefined ? 0 : Math.min(1, t / OPENING) }; }), arms: two(this.arms), fores: two(this.fores),
      hands: both(i => after(this.fores[i].t, this.palms[i])), poles: two(this.poles), ways: both(i => turned(this.chest.t, this.ways[i])), wrists: [...this.wrists] };
  }
}
