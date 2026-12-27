import { angleDiff, type CourseCorridor, type Discipline, type Gate } from "./types";
import { glideLine, glideSpeed, halfWidthAt, type GlideModel, type Terrain } from "./setter-line";
import { axisFrame, corridorEdge, pisteAxis } from "./corridor-geometry";
import { gatePoles, turnSide, turningPole } from "./gate-geometry";
import { DOWNHILL_POLE_CLEARANCE_M, SLALOM_POLE_CLEARANCE_M, SPEED_POLE_CLEARANCE_M, SUPERG_POLE_CLEARANCE_M, measuredRacingPath, measuredRacingTargets, startLine } from "./race-spline";
import { START_STANCE_Z } from "./start-gate";
import { biarcLine, nearestSample, sampleAt } from "./racing-line";

/** Course setting on measured terrain, as a World Cup course setter works
 * (FIS ICR, November 2026 edition; article numbers below):
 *
 * 1. Start from the piste: a "glide line" along the measured piste, kept
 *    inside the nets measured on forest edges and rock walls.
 * 2. Read the terrain along it: pitch, changes of pitch (lips, jumps,
 *    compressions), side slope (devers), piste bends, expected speed.
 * 3. Plan a rhythm: sections of short, medium or long turns chosen from the
 *    terrain (tighter on steep pitches and before lips for speed control,
 *    ICR 703.1.2 and 1002.1; longer on flats and after landings), never the
 *    same class twice in a row (ICR 803.4.1: no monotonous series).
 * 4. Insert the discipline's combinations: slalom hairpins, vertical
 *    combinations and delayed gates (ICR 801.2.3 and 803.2), delayed gates
 *    in giant slalom and Super-G (ICR 1003.1.1), straight gliding gates.
 * 5. Place the TURNING pole of each gate first, alternating around a setter
 *    line that drifts across the piste (traverses, full width, uphill on a
 *    side slope), then the outside pole one gate width further out.
 * 6. Orient each gate locally: slalom open gates horizontal (pole line
 *    across the local fall line), slalom vertical gates down the fall line,
 *    speed gates facing the racer between the approach and the fall line.
 *
 * 7. Shape the turns: the gates move a little, across and along the piste,
 *    until each turn has about the radius wanted for its slope (`turns`).
 * 8. Walk the course on the racer's line: a gate he would round tighter than
 *    his skis carve comes nearer to the way between its neighbours, each gate
 *    is turned to face him, and the line is kept off the nets.
 *
 * Exact 2026 gate positions are not public: these are placed by this method. */
export type TurnClass = "short" | "medium" | "long";
export type ComboKind = "hairpin" | "vertical" | "delay" | "glide";
export interface ComboPlan { kind: ComboKind; size: number; at: [number, number] }

export interface SetterSpec {
  label: string;
  discipline: Discipline;
  gates: number;
  directionChanges: number;
  /** 3D distance along the glide line from the start to the first gate and
   * from the last gate to the finish. */
  firstGateM: number;
  lastGateBeforeFinishM: number;
  /** Width of open gates, pole to pole (FIS range in comments per spec). */
  openWidthM: [number, number];
  /** Width of vertical (closed) slalom gates. */
  verticalWidthM?: [number, number];
  /** FIS distance between turning poles of successive gates, measured on
   * the snow (3D). */
  poleGapM: [number, number];
  /** Shortest interval between two open gates along the line, metres (none
   * by default). At the start the racer is slow: a rhythm in seconds alone
   * asks for less than the FIS distance there. */
  minStepM?: number;
  /** FIS distance for a delayed gate (turning pole to turning pole). */
  delayGapM?: [number, number];
  /** FIS gap between the gates of a hairpin or vertical combination. */
  comboGapM?: [number, number];
  /** Interval to the next gate: metres along the line ("distance") or
   * seconds at the expected speed ("time"). */
  rhythm: { kind: "distance" | "time"; short: number; medium: number; long: number };
  /** Lateral offset of a turning pole from the setter line, metres. */
  swing: { short: number; medium: number; long: number };
  minSwingM: number;
  /** Section length in gates [min, max]. */
  sectionGates: [number, number];
  /** Expected racing speed in turns (m/s), a cap on the glide speed. */
  turnSpeedMS: number;
  /** How far the setter line moves downhill on a wall, a side slope above
   * 40 to 60 % (m, none by default): skis cannot traverse it, the gates
   * follow the line the slope gives. */
  wallShiftM?: number;
  /** Combinations and straight gates, at a fraction of the gate list. */
  combos: ComboPlan[];
  /** Largest swing of a gate where the racer flies or lands from a jump,
   * metres (no limit by default). */
  landingSwingM?: number;
  netClearanceM: number;
  /** How tight the turns are set: `radius` [a, b] gives a + b times the slope
   * (degrees) as the radius (m) of the line drawn as arcs from pole to pole;
   * each gate takes from the `least` share of the swing this allows to all of
   * it. `distance` [a, b] makes the distance between gates go with the slope in
   * the same way (its value at 18° is the one of `rhythm`). */
  turns: { radius: readonly [number, number]; distance: readonly [number, number]; least: number;
    /** Tightest radius (m) that the racer's line may take at a gate (any by default),
     * on a slope that does not pull him out of the turn; less tight where it does. */
    tightest?: number };
  /** Keeps the turns off the rolls of the piste, where the skis of a fast racer
   * hardly press the snow: a gate goes up to this far (m) before or after. */
  offRollsM?: number;
  /** Share of the free half-width used by slow traverses of the setter line. */
  traverseShare: number;
  /** Single Pole Slalom (ICR 804): outside poles only at the first and last
   * gates, delayed gates and combinations (see markSinglePole). */
  singlePole?: boolean;
  traverseWavelengthM: number;
  /** Uphill shift of the setter line on a side slope, metres at 30 % devers. */
  deversShiftM: number;
  /** Weight of the approach direction in a speed gate's orientation (the
   * rest is the local fall line). */
  approachWeight: number;
  glide: GlideModel;
  lineSigmaM: number;
  lineInsetM: number;
  seed: number;
}

const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));
const G = 9.81;
/** Deterministic pseudo-random sequence (mulberry32). */
function random(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Sample {
  s: number; z: number; x: number; h: number;
  /** Plan tangent and +X-side normal of the glide line. */
  tx: number; tz: number; nx: number; nz: number;
  /** Downhill grade along the line; fall-line direction and grade. */
  grade: number; fx: number; fz: number; fall: number;
  /** Side slope: grade of the terrain falling towards +normal. */
  devers: number;
  /** Change of pitch over +/-15 m: >0 the slope steepens (a lip, convex). */
  convex: number;
  v: number;
}

/** Radius (m) wanted for the turn at a station. Over a break of the slope the
 * skis press less; across a side slope one turn in two also holds its pull. */
function turnRadius(S: SetterSpec, p: Pick<Sample, "devers" | "convex" | "fall">) {
  const v = S.turnSpeedMS, crest = clamp(p.convex / CONVEX_OVER_M * v * v / G, 0, .5);
  return (S.turns.radius[0] + S.turns.radius[1] * Math.atan(p.fall) * 180 / Math.PI) / (1 - crest - Math.min(.3, .3 * Math.abs(p.devers)));
}

/** Room (m) the racer's line leaves beside the turning pole. */
const POLE_CLEARANCE = { SL: SLALOM_POLE_CLEARANCE_M, GS: SPEED_POLE_CLEARANCE_M, SG: SUPERG_POLE_CLEARANCE_M, DH: DOWNHILL_POLE_CLEARANCE_M };

/** Distance (m) over which `convex` reads the change of pitch. */
const CONVEX_OVER_M = 15;
/** Share of the radius wanted from which a turn is left as it is. */
const EASED = .85;
/** How far (m) a gate that asks for too tight a turn comes back at a time. */
const EASE_STEP_M = .2;
/** A gate less askew (rad) than this to the way racers come through it is left as it stands. */
const FACING_RAD = .1;
/** How far down the piste (m) a gate may move to face them. */
const FACING_STEPS_M = [0, .5, 1, 1.5, 2, 3];
/** Moves tried to open a turn that is too tight: across and along the piste (m). */
const SHAPING_MOVES = [[.2, 0], [-.2, 0], [0, .5], [0, -.5], [1, 0], [-1, 0], [0, 2], [0, -2], [1, 2], [-1, 2], [1, -2], [-1, -2], [3, 0], [-3, 0]] as const;
/** How a measure that goes with a + b × slope stands to its value at 18°. */
const bySlope = ([a, b]: readonly [number, number], p: Pick<Sample, "fall">) => (a + b * Math.atan(p.fall) * 180 / Math.PI) / (a + b * 18);
/** Terrain along the glide line, every metre of station. */
function survey(terrain: Terrain, corridor: CourseCorridor | undefined, S: SetterSpec) {
  const end = terrain.finishZ, line = glideLine(terrain, corridor, S.lineSigmaM, S.lineInsetM);
  const samples: Sample[] = [];
  for (let z = 0; z <= end + 1e-6; z += 1) {
    const x = line(z), h = terrain.height(x, z), p = samples.at(-1);
    samples.push({ s: p ? p.s + Math.hypot(z - p.z, x - p.x, h - p.h) : 0, z, x, h,
      tx: 0, tz: 1, nx: 1, nz: 0, grade: 0, fx: 0, fz: 1, fall: 0, devers: 0, convex: 0, v: 0 });
  }
  const n = samples.length;
  for (let i = 0; i < n; i++) {
    const a = samples[Math.max(0, i - 3)], b = samples[Math.min(n - 1, i + 3)], p = samples[i];
    const dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1;
    p.tx = dx / l; p.tz = dz / l; p.nx = p.tz; p.nz = -p.tx;
    // Fall line of the measured terrain over a 4 m stencil.
    const e = 2;
    const gx = (terrain.height(p.x + e, p.z) - terrain.height(p.x - e, p.z)) / (2 * e);
    const gz = (terrain.height(p.x, p.z + e) - terrain.height(p.x, p.z - e)) / (2 * e);
    const fall = Math.hypot(gx, gz) || 1e-9;
    p.fx = -gx / fall; p.fz = -gz / fall; p.fall = fall;
    p.devers = -(gx * p.nx + gz * p.nz);
    const c = samples[Math.max(0, i - 10)], d = samples[Math.min(n - 1, i + 10)];
    p.grade = Math.max(0, (c.h - d.h) / Math.max(1, Math.hypot(d.z - c.z, d.x - c.x)));
  }
  for (let i = 0; i < n; i++) {
    const a = samples[Math.max(0, i - 15)], p = samples[i], b = samples[Math.min(n - 1, i + 15)];
    const before = (a.h - p.h) / Math.max(1, Math.hypot(p.z - a.z, p.x - a.x));
    const after = (p.h - b.h) / Math.max(1, Math.hypot(b.z - p.z, b.x - p.x));
    p.convex = after - before;
  }
  const speed = glideSpeed(samples.map((p, i) => i ? { ds: p.s - samples[i - 1].s, dh: samples[i - 1].h - p.h } : { ds: 0, dh: 0 }), 4, S.glide);
  samples.forEach((p, i) => p.v = speed[i]);
  const at = (s: number): Sample => {
    let lo = 0, hi = n - 1;
    if (s <= 0) return samples[0];
    if (s >= samples[hi].s) return samples[hi];
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (samples[m].s <= s) lo = m; else hi = m; }
    const a = samples[lo], b = samples[hi], t = (s - a.s) / Math.max(1e-9, b.s - a.s);
    const mix = (u: number, w: number) => u + (w - u) * t;
    return { ...a, s, z: mix(a.z, b.z), x: mix(a.x, b.x), h: mix(a.h, b.h), grade: mix(a.grade, b.grade),
      devers: mix(a.devers, b.devers), convex: mix(a.convex, b.convex), v: mix(a.v, b.v) };
  };
  return { samples, at, total: samples[n - 1].s, line };
}

/** Side of the setter line of the first turning pole; every open gate then
 * changes it. */
const firstSide = (S: SetterSpec): -1 | 1 => random(S.seed + 3)() < .5 ? 1 : -1;

interface Slot { kind: "open" | ComboKind; cls: TurnClass; combo?: Gate["combination"]; s: number }

/** Gate types in course order: open gates, then each planned combination
 * moved to the best terrain inside its window. */
function gateTypes(S: SetterSpec, sAt: (i: number) => number, at: (s: number) => Sample) {
  const kinds: Slot["kind"][] = Array(S.gates).fill("open");
  const combos: (Gate["combination"] | undefined)[] = Array(S.gates).fill(undefined);
  // A combination needs open gates around it: at least two before (a gate to
  // ski it under control, ICR 803.4.3) and two after.
  const free = (i: number, size: number) => {
    if (i < 1 || i + size > S.gates - 1) return false;
    for (let k = Math.max(0, i - 2); k < Math.min(S.gates, i + size + 2); k++) if (kinds[k] !== "open") return false;
    return true;
  };
  /** Way a delayed gate i turns (1: to +X), that of the gate before: away
   * from the side of the setter line its pole stands on. */
  const wayAt = (i: number) => -firstSide(S) * kinds.slice(1, i).reduce((side, k) => k === "delay" || k === "glide" ? side : -side, 1);
  S.combos.forEach((plan, index) => {
    const lo = Math.max(1, Math.round(plan.at[0] * (S.gates - 1))), hi = Math.min(S.gates - plan.size, Math.round(plan.at[1] * (S.gates - 1)));
    let best = -1, score = -Infinity;
    for (let i = lo; i <= hi; i++) {
      if (plan.kind !== "glide" && !free(i, plan.size)) continue;
      if (plan.kind === "glide" && kinds[i] !== "open") continue;
      const p = at(sAt(i)), q = at(sAt(Math.min(S.gates - 1, i + plan.size)));
      // Vertical combinations on the steepest pitch of their window, hairpins
      // on a sustained pitch, delayed gates where the piste bends or the
      // pitch changes, gliding gates on the straightest steep section.
      const bend = Math.abs(Math.atan2(q.tx, q.tz) - Math.atan2(p.tx, p.tz));
      // A delayed gate goes on turning like the gate before it: it helps in a
      // bend to that side, and makes the next turn twice as tight in the other.
      const b = at(sAt(i - 1)), into = Math.atan2(q.tx, q.tz) - Math.atan2(b.tx, b.tz);
      const s = plan.kind === "vertical" ? p.grade + q.grade
        : plan.kind === "hairpin" ? p.grade - Math.abs(p.convex)
        : plan.kind === "delay" ? into * wayAt(i) + Math.abs(p.convex) + .3 * Math.abs(p.devers)
        : p.grade - 4 * bend;
      if (s > score) { score = s; best = i; }
    }
    if (best < 0) throw new Error(`${S.label}: no room for ${plan.kind} ${index + 1}`);
    for (let k = 0; k < plan.size; k++) {
      kinds[best + k] = plan.kind;
      combos[best + k] = plan.kind === "glide" ? undefined : { kind: plan.kind, index, size: plan.size, position: k };
    }
  });
  return { kinds, combos };
}

/** Shortest flight that keeps a racer from steering (s), and the time after
 * landing before the edges are set again (s). */
const MIN_FLIGHT_S = .3, LANDING_SETTLE_S = .8;

/** Stretches of the course where a racer at the glide speed is in the air or
 * has just landed: the skier leaves along the snow of the last metres, and
 * flies until that parabola meets the snow again. Stations [from, to]. */
function landings(samples: readonly Sample[]): [number, number][] {
  const zones: [number, number][] = [];
  for (let i = 4; i < samples.length - 1; i++) {
    const a = samples[i - 4], p = samples[i], run = Math.hypot(p.z - a.z, p.x - a.x);
    const slope = (p.h - a.h) / run, vx = p.v / Math.hypot(1, slope);
    let t = 0;
    for (let j = i + 1, d = 0; j < samples.length; j++) {
      const q = samples[j], o = samples[j - 1];
      d += Math.hypot(q.z - o.z, q.x - o.x);
      const u = d / vx;
      if (p.h + slope * d - G * u * u / 2 <= q.h) break;
      t = u;
    }
    if (t < MIN_FLIGHT_S) continue;
    const to = p.s + p.v * (t + LANDING_SETTLE_S), last = zones.at(-1);
    if (last && p.s <= last[1]) last[1] = Math.max(last[1], to); else zones.push([p.s, to]);
  }
  return zones;
}

/** Half length (m) over which the snow is judged to fall away under the racer,
 * length (m) of a turn on either side of its gate, and what a metre away from
 * its place costs a gate, against a turn on snow that presses nothing. */
const ROLL_HALF_M = 6, ROLL_TURN_M = 26, ROLL_MOVE = .004;
/** Moves each gate along the piste to where the racer's skis press the snow all
 * through its turn. */
function offRolls(slots: Slot[], at: (s: number) => Sample, most: number) {
  const light = (s: number) => {
    const p = at(s), away = (2 * p.h - at(s - ROLL_HALF_M).h - at(s + ROLL_HALF_M).h) / ROLL_HALF_M ** 2;
    return Math.min(1, Math.max(0, away) * p.v ** 2 / G);
  };
  const cost = (s: number) => {
    let sum = 0, all = 0;
    for (let u = -ROLL_TURN_M; u <= ROLL_TURN_M; u += 2) { const w = 1 - (u / ROLL_TURN_M) ** 2; sum += w * light(s + u); all += w; }
    return sum / all;
  };
  for (let i = 1; i + 1 < slots.length; i++) {
    const slot = slots[i], from = slots[i - 1].s, gap = Math.min(slot.s - from, slots[i + 1].s - slot.s);
    let best = slot.s, least = cost(slot.s);
    for (let d = -most; d <= most; d += 2) {
      if (slot.s + d - from < .7 * gap || slots[i + 1].s - slot.s - d < .7 * gap) continue;
      const c = cost(slot.s + d) + ROLL_MOVE * Math.abs(d);
      if (c < least - 1e-6) { least = c; best = slot.s + d; }
    }
    slot.s = best;
  }
}

/** Rhythm classes, section by section, from the terrain. */
function rhythm(S: SetterSpec, at: (s: number) => Sample, rng: () => number, lips: number[]) {
  const classes: TurnClass[] = [];
  let left = 0, current: TurnClass = "medium", previous: TurnClass | null = null;
  return (i: number, s: number): TurnClass => {
    const p = at(s);
    // Speed control: the turns that lead onto a lip or jump are tighter.
    const lipAhead = lips.some(l => l > s && l - s < 2.2 * S.rhythm.medium * (S.rhythm.kind === "time" ? Math.min(p.v, S.turnSpeedMS) : 1));
    if (left <= 0 || lipAhead) {
      const options: TurnClass[] = ["short", "medium", "long"];
      const weights = options.map(c => {
        if (c === previous) return 0;
        let w = 1;
        if (p.grade > .55) w *= c === "long" ? .4 : c === "short" ? 1.6 : 1.2;
        if (p.grade < .3) w *= c === "long" ? 1.8 : c === "short" ? .5 : 1;
        if (lipAhead) w *= c === "short" ? 4 : c === "medium" ? 1 : .1;
        return w;
      });
      let r = rng() * weights.reduce((a, b) => a + b, 0);
      current = options[weights.findIndex(w => (r -= w) < 0)] ?? "medium";
      previous = current;
      left = S.sectionGates[0] + Math.floor(rng() * (S.sectionGates[1] - S.sectionGates[0] + 1));
    }
    left--;
    classes[i] = current;
    return current;
  };
}

/** Sets the gates of one discipline on measured terrain. Throws if any FIS
 * rule of the spec cannot be met. */
/** Axis of the nets: the same geometry as the physics and the rendered nets
 * (corridor-geometry.ts). */
const netAxis = (terrain: Terrain) => pisteAxis(z => terrain.center(clamp(z, 0, terrain.finishZ)), -200, terrain.finishZ + 200, 1);

export function setCourse(terrain: Terrain, corridor: CourseCorridor | undefined, S: SetterSpec): Gate[] {
  const { at, total, samples } = survey(terrain, corridor, S);
  const dz = minCentreDz(S);
  const facing = terrain.startHeading, start = facing !== undefined ? { x: START_STANCE_Z * Math.sin(facing), z: START_STANCE_Z * Math.cos(facing), heading: facing } : undefined;
  const first = S.firstGateM, last = total - S.lastGateBeforeFinishM;
  if (last - first < (S.gates - 1) * S.poleGapM[0] * .9) throw new Error(`Course too short for a ${S.gates}-gate ${S.label}`);
  // Lips and jumps: separated maxima of the change of pitch.
  const lips: number[] = [];
  for (const p of [...samples].filter(p => p.convex > .12).sort((a, b) => b.convex - a.convex))
    if (!lips.some(s => Math.abs(s - p.s) < 60)) lips.push(p.s);
  const airborne = S.landingSwingM ? landings(samples) : [];

  const verticalWidth = (k: number) => S.verticalWidthM ? S.verticalWidthM[0] + (S.verticalWidthM[1] - S.verticalWidthM[0]) * (.35 + .3 * Math.sin(k * 1.7)) : S.openWidthM[0];
  const comboGap = S.comboGapM ? (S.comboGapM[0] + S.comboGapM[1]) / 2 : 0;
  const delayGap = S.delayGapM ? S.delayGapM[0] + .45 * (Math.min(S.delayGapM[1], S.delayGapM[0] + 6) - S.delayGapM[0]) : 0;
  const base = (cls: TurnClass, s: number) => {
    const p = at(s), r = S.rhythm[cls];
    return S.rhythm.kind === "distance" ? r * bySlope(S.turns.distance, p) : r * clamp(p.v, 14, S.turnSpeedMS * 1.25);
  };
  const isStack = (k: Slot["kind"] | undefined) => k === "vertical" || k === "hairpin";

  // Stations of every gate for a global scale of the open intervals; the
  // scale is solved so the last gate stands at `last`. A vertical gate's
  // station is its centre; any other gate's station is its turning pole.
  const layout = (scale: number, types?: { kinds: Slot["kind"][]; combos: (Gate["combination"] | undefined)[] }) => {
    const rng = random(S.seed), classOf = rhythm(S, at, rng, lips);
    const slots: Slot[] = [];
    let s = first;
    for (let i = 0; i < S.gates; i++) {
      const kind = types?.kinds[i] ?? "open", cls = classOf(i, s);
      slots.push({ kind, cls, combo: types?.combos[i], s });
      const next = types?.kinds[i + 1] ?? "open";
      let step: number;
      if (isStack(kind)) {
        const inside = next === kind && types!.combos[i + 1]?.index === types!.combos[i]?.index;
        step = inside ? verticalWidth(i) / 2 + comboGap + verticalWidth(i + 1) / 2 : verticalWidth(i) / 2 + STACK_EXIT_STEP_M * scale;
      } else if (isStack(next)) step = 6.4 * scale + verticalWidth(i + 1) / 2;
      else if (next === "delay") step = delayGap;
      else {
        // The rhythm is a distance between turning poles; part of it is
        // taken across the piste by the alternating swing.
        const d = base(cls, s) * scale, across = 2 * S.swing[cls];
        step = Math.max(S.minStepM ?? 0, Math.sqrt(Math.max(.3 * d * d, d * d - across * across)));
      }
      s += step;
    }
    return slots;
  };
  const solve = (types?: Parameters<typeof layout>[1]) => {
    let lo = .3, hi = 3;
    for (let k = 0; k < 60; k++) { const m = (lo + hi) / 2; if (layout(m, types).at(-1)!.s > last) hi = m; else lo = m; }
    return layout((lo + hi) / 2, types);
  };
  const draft = solve();
  const types = gateTypes(S, i => draft[i].s, at);
  const slots = solve(types);
  if (S.offRollsM) offRolls(slots, at, S.offRollsM);
  if (types.kinds.filter(k => k === "delay" || k === "glide").length + 1 !== S.gates - S.directionChanges)
    throw new Error(`${S.label}: ${S.gates - S.directionChanges} gates without a direction change expected`);

  // Setter line: the glide line, drifting across the piste (traverses) and
  // kept uphill on a side slope.
  const phase = random(S.seed + 7)() * 2 * Math.PI;
  const axis = netAxis(terrain);
  const edge = (x: number, z: number) => corridorEdge(axis, corridor, 36, x, z);
  const room = (p: Sample, side: number) => {
    const f = axisFrame(axis, p.x, p.z);
    return halfWidthAt(corridor, f.station, side) - S.netClearanceM - side * f.lateral;
  };
  const setterOffset = (p: Sample) => {
    const free = Math.max(0, Math.min(room(p, -1), room(p, 1)) - S.swing.long - S.openWidthM[1]);
    // The setter line crosses the piste slowly (at most 1 m in 8): the
    // gates keep their rhythm around it instead of forming a staircase.
    const amplitude = Math.min(S.traverseShare * free, .125 * S.traverseWavelengthM / (2 * Math.PI));
    const drift = amplitude * Math.sin(2 * Math.PI * p.s / S.traverseWavelengthM + phase);
    const wall = Math.min(S.wallShiftM ?? 0, free) * clamp((Math.abs(p.devers) - .4) / .2, 0, 1) * Math.sign(p.devers);
    return drift + wall - S.deversShiftM * clamp(p.devers / .3, -1, 1);
  };
  const unit = (x: number, z: number) => { const l = Math.hypot(x, z) || 1; return { x: x / l, z: z / l }; };
  const rng = random(S.seed + 13);
  const gates: Gate[] = [], station: Sample[] = [];
  let side = firstSide(S);
  let stack: { axis: { x: number; z: number }; bottom: { x: number; z: number } } | null = null;
  for (const [i, slot] of slots.entries()) {
    const p = at(slot.s), w = isStack(slot.kind) ? verticalWidth(i)
      : S.openWidthM[0] + (S.openWidthM[1] - S.openWidthM[0]) * (.3 + .4 * rng());
    const turning = i > 0 && slot.kind !== "delay" && slot.kind !== "glide";
    // A delayed gate keeps the turn direction; a gliding gate stands in the
    // transition between two opposite turns: neither changes the side.
    if (i > 0 && slot.kind !== "delay" && slot.kind !== "glide") side = side === 1 ? -1 : 1;
    // The racer's line through consecutive turning poles is two carved arcs
    // (A = L/2 tan(theta/2), L/2 = R sin(theta)): its radius stays above
    // the skis' carved radius and v^2/a at the course's racing speed, and
    // its heading within 55 degrees of the setter line. The line passes
    // outside the turning pole by the racer's clearance.
    const L = Math.max(4, ((slots[i + 1]?.s ?? slot.s + 10) - (slots[i - 1]?.s ?? slot.s - 10)) / 2);
    const radius = turnRadius(S, p);
    const theta = Math.min(55 * Math.PI / 180, L / 2 >= radius ? Math.PI / 2 : Math.asin(L / 2 / radius));
    const clearance = POLE_CLEARANCE[S.discipline];
    const budget = L / 2 * Math.tan(theta / 2) - clearance;
    let swing = budget * (S.turns.least + (1 - S.turns.least) * rng());
    // The minimum swing keeps a visible direction change, but never at the
    // cost of a turn tighter than the skis carve at racing speed.
    swing = Math.max(.6, Math.min(budget, Math.max(S.minSwingM, Math.min(swing, budget))));
    // Where the racer flies or lands, the gate asks for little turning: the
    // skis steer nothing in the air, and the landing is taken on flat skis.
    if (S.landingSwingM && airborne.some(([from, to]) => slot.s > from && slot.s < to)) swing = Math.min(swing, S.landingSwingM);
    if (slot.kind === "delay") swing += 1.2;
    if (slot.kind === "glide" || i === 0) swing = 0;
    // Where the piste runs across the downhill axis, alternating gates along
    // the piste normal step back in z; both sides get the same reduced swing.
    if (i > 0) {
      const ds = slot.s - slots[i - 1].s, tz = Math.max(.05, p.tz), nz = Math.max(.05, Math.abs(p.nz));
      const face = S.discipline === "SL" ? unit(.65 * p.tx + .35 * p.fx, .65 * p.tz + .35 * p.fz) : unit(p.tx + p.fx, p.tz + p.fz);
      const cap = Math.min(ds * tz - MIN_GATE_CENTRE_DZ_M - w * Math.abs(face.x) * 1.1, ds * tz - MIN_TURNING_POLE_DZ_M) / (2 * nz);
      swing = Math.min(swing, Math.max(0, cap));
    }
    const q = setterOffset(p) + side * swing;
    const point = (lateral: number, along = 0) => ({ x: p.x + lateral * p.nx + along * p.tx, z: p.z + lateral * p.nz + along * p.tz });
    const tangent = { x: p.tx, z: p.tz }, fall = unit(p.fx, p.fz);
    let gate: Gate;
    if (isStack(slot.kind)) {
      // ICR 801.2.3: the gates of a hairpin or vertical combination stand in
      // a straight line down the fall line (blended with the piste direction
      // where the piste runs across the slope), 0.75-1 m apart. The racer
      // crosses each pole line sideways, alternately.
      if (!stack || slot.combo?.position === 0) {
        const cos = fall.x * tangent.x + fall.z * tangent.z;
        const axis = cos > Math.cos(25 * Math.PI / 180) ? fall : unit(fall.x + tangent.x, fall.z + tangent.z);
        const c = point(setterOffset(p) + side * .45);
        stack = { axis, bottom: { x: c.x - axis.x * w / 2, z: c.z - axis.z * w / 2 } };
        stack.bottom = { x: stack.bottom.x - axis.x * comboGap, z: stack.bottom.z - axis.z * comboGap };
      }
      const a = stack.axis, top = { x: stack.bottom.x + a.x * comboGap, z: stack.bottom.z + a.z * comboGap };
      const c = { x: top.x + a.x * w / 2, z: top.z + a.z * w / 2 };
      stack.bottom = { x: top.x + a.x * w, z: top.z + a.z * w };
      // The racer crosses the first gate in the direction it arrives from
      // the previous turn (towards this gate's side of the setter line), then
      // alternately: (a.z, -a.x) is the +X-side normal of the axis.
      const crossing = { x: side * a.z, z: -side * a.x };
      const heading = Math.atan2(crossing.x, crossing.z);
      const localX = { x: Math.cos(heading), z: -Math.sin(heading) };
      const lower = Math.sign(localX.x * a.x + localX.z * a.z) as -1 | 1;
      gate = { id: i, x: c.x, z: c.z, width: w, heading, turning, vertical: true, turnSide: lower, estimated: true, combination: slot.combo };
    } else {
      stack = null;
      const openGate = (lateral: number, along: number): Gate => {
        const tp = point(lateral, along);
        // Slalom open gate: the pole line lies across the slope (ICR 803.3,
        // horizontal gate), taken between the local fall line and the piste.
        let face = unit(.65 * tangent.x + .35 * fall.x, .65 * tangent.z + .35 * fall.z);
        if (S.discipline !== "SL") {
          // Speed gates face the racer: between the approach from the previous
          // turning pole and the local course direction.
          const prev = gates.at(-1), from = prev ? turningPole(prev) : point(0, -20);
          const approach = unit(tp.x - from.x, tp.z - from.z), local = unit(tangent.x + fall.x, tangent.z + fall.z);
          face = unit(S.approachWeight * approach.x + (1 - S.approachWeight) * local.x, S.approachWeight * approach.z + (1 - S.approachWeight) * local.z);
        }
        // Pole line perpendicular to the facing direction, pointing outward
        // (away from the setter line) on this gate's side.
        let u = { x: face.z, z: -face.x };
        if ((u.x * p.nx + u.z * p.nz) * side < 0) u = { x: -u.x, z: -u.z };
        const centred = slot.kind === "glide" || i === 0;
        const c = centred ? tp : { x: tp.x + u.x * w / 2, z: tp.z + u.z * w / 2 };
        const heading = Math.atan2(face.x, face.z);
        const localX = { x: Math.cos(heading), z: -Math.sin(heading) };
        const ts = (Math.sign(-(localX.x * u.x + localX.z * u.z)) || 1) as -1 | 1;
        const g: Gate = { id: i, x: c.x, z: c.z, width: w, heading, turning, turnSide: ts, estimated: true };
        if (slot.combo) g.combination = slot.combo;
        return g;
      };
      // The game describes the piste, the racing line and the judge's
      // progress as functions of the downhill axis z. Where the piste runs
      // across that axis (Planai traverse), alternating gates would step
      // back in z: the swing is then reduced, and the gate moved down the
      // piste as a last resort.
      const prev = gates.at(-1);
      let k = 1, along = 0;
      gate = openGate(q, 0);
      while (prev && !ordered(prev, gate, dz)) {
        if (k > 0) k = Math.max(0, k - .1); else along += .5;
        gate = openGate(setterOffset(p) + side * swing * k, along);
        if (along > 20) break;
      }
    }
    if (S.discipline === "SL") gate.gateKind = "slalom";
    gates.push(gate); station.push(p);
  }
  // Repair pass: keep every pole inside the nets and every FIS distance
  // between turning poles, by moving open gates across the piste only.
  const h = (pt: { x: number; z: number }) => terrain.height(pt.x, pt.z);
  const tpGap = (a: Gate, b: Gate) => { const p = turningPole(a), q = turningPole(b); return Math.hypot(p.x - q.x, p.z - q.z, h(p) - h(q)); };
  // Speed events: no pole of a gate closer to a pole of the next than the
  // FIS distance either, even where a gate turns to follow a bend.
  const speed = S.discipline === "SG" || S.discipline === "DH";
  const poleGap = (a: Gate, b: Gate) => Math.min(...gatePoles(a).filter(p => p.panel === "inner").flatMap(p =>
    gatePoles(b).filter(q => q.panel === "inner").map(q => Math.hypot(p.x - q.x, p.z - q.z))));
  const shortGap = (a: Gate, b: Gate) => speed ? Math.min(tpGap(a, b), poleGap(a, b)) : tpGap(a, b);
  const shift = (i: number, d: number) => {
    const p = station[i], was = gates[i];
    gates[i] = { ...was, x: was.x + d * p.nx, z: was.z + d * p.nz };
    if ((i && !ordered(gates[i - 1], gates[i], dz)) || (i + 1 < gates.length && !ordered(gates[i], gates[i + 1], dz))) { gates[i] = was; return false; }
    return true;
  };
  const inside = (i: number) => {
    for (let pass = 0; pass < 12; pass++) {
      let excess = 0, dir = 0;
      for (const pole of gatePoles(gates[i])) {
        const net = edge(pole.x, pole.z), e = net.edge + S.netClearanceM;
        if (e > excess) { excess = e; dir = -net.side; }
      }
      if (excess <= 0) break;
      const p = station[i], was = gates[i];
      gates[i] = { ...was, x: was.x + dir * (excess + .05) * p.nx, z: was.z + dir * (excess + .05) * p.nz };
    }
    // Where the piste runs across the downhill axis, the push towards the
    // middle can step back in z: the gate then moves down the piste.
    for (let k = 0; k < 40 && i && !ordered(gates[i - 1], gates[i], dz); k++) {
      const p = station[i];
      gates[i] = { ...gates[i], x: gates[i].x + .5 * p.tx, z: gates[i].z + .5 * p.tz };
    }
  };
  for (let pass = 0; pass < 40; pass++) {
    let changed = false;
    for (let i = 1; i < gates.length; i++) {
      const g = gates[i], prev = gates[i - 1];
      inside(i);
      if (g.vertical) continue;
      const [lo, hi] = rule(g, prev, S);
      const d = tpGap(prev, gates[i]), near = shortGap(prev, gates[i]);
      if (d <= hi - .15 && near >= lo + .15) continue;
      // Towards (too far) or away from (too close) the previous turning pole.
      const p = station[i], a = turningPole(prev), b = turningPole(gates[i]);
      const lateral = (b.x - a.x) * p.nx + (b.z - a.z) * p.nz;
      const dir = (d > hi - .15 ? -1 : 1) * (Math.sign(lateral) || 1);
      if (shift(i, dir * .2)) changed = true;
    }
    if (!changed) break;
  }
  gates.forEach((_, i) => inside(i));
  // The distances of the rules to the gates above and below, with 5 cm to spare.
  const fisOk = (i: number) => [i, i + 1].every(k => {
    if (k <= 0 || k >= gates.length || gates[k].vertical) return true;
    const [lo, hi] = rule(gates[k], gates[k - 1], S);
    return shortGap(gates[k - 1], gates[k]) >= lo + .05 && tpGap(gates[k - 1], gates[k]) <= hi - .05;
  });
  const required = (i: number) => turnRadius(S, station[i]);
  shapeTurns();
  /** Where the piste bends, or a net holds a gate, a turn can come out tighter
   * than it is meant to be, or hardly be one: its gate and those beside it move
   * across and along the piste, a little at a time, as long as that brings the
   * turns closer to what the course asks for. */
  function shapeTurns() {
    const n = gates.length, clear = POLE_CLEARANCE[S.discipline];
    const inNets = (g: Gate) => gatePoles(g).every(pole => edge(pole.x, pole.z).edge <= -S.netClearanceM);
    /** Where the racer passes: beside the turning pole; in a gate without a turn,
     * as near to his way as the opening lets him. */
    const passes = (k: number) => {
      const g = gates[k], tp = turningPole(g), l = Math.hypot(g.x - tp.x, g.z - tp.z) || 1, ux = (g.x - tp.x) / l, uz = (g.z - tp.z) / l;
      let off = clear;
      if (!g.turning && k > 0 && k + 1 < n) {
        const a = gates[k - 1], b = gates[k + 1], cross = (b.x - a.x) * uz - (b.z - a.z) * ux;
        off = Math.abs(cross) < 1e-6 ? g.width / 2 : clamp(((b.x - a.x) * (tp.z - a.z) - (b.z - a.z) * (tp.x - a.x)) / -cross, clear, g.width - 1);
      }
      return { x: tp.x + ux * off, z: tp.z + uz * off };
    };
    /** How much tighter than wanted the turn of gate `i` is (0: not at all): a
     * way that turns evenly from the middle between two gates to the next one. */
    const tight = (i: number) => {
      const way = (k: number) => k < 0 ? start : k >= n ? undefined : passes(k), [a, b, c, d, e] = [way(i - 2), way(i - 1), way(i), way(i + 1), way(i + 2)];
      if (!b || !c || !d) return 0;
      const chord = (p: { x: number; z: number }, q: { x: number; z: number }) => ({ way: Math.atan2(q.x - p.x, q.z - p.z), long: Math.hypot(q.x - p.x, q.z - p.z) });
      const bc = chord(b, c), cd = chord(c, d), ab = a ? chord(a, b) : bc, de = e ? chord(d, e) : cd;
      const at = (u: { way: number; long: number }, v: { way: number; long: number }) => (u.way * v.long + v.way * u.long) / (u.long + v.long);
      const here = at(bc, cd), before = 2 * bc.way - (at(ab, bc) + here) / 2, after = 2 * cd.way - (at(cd, de) + here) / 2;
      return Math.max(0, EASED * required(i) * 2 * Math.max(Math.abs(here - before) / bc.long, Math.abs(after - here) / cd.long) - 1);
    };
    /** How much less than wanted gate `i` stands out of the line between its neighbours (0: enough). */
    const flat = (i: number) => {
      const s = station[i].s;
      if (!gates[i].turning || airborne.some(([a, b]) => s > a && s < b)) return 0;
      const p = turningPole(gates[i]), a = turningPole(gates[i - 1]), b = turningPole(gates[i + 1]), long = Math.hypot(b.x - a.x, b.z - a.z);
      const out = -turnSide(gates[i]) * ((p.x - a.x) * (b.z - a.z) - (p.z - a.z) * (b.x - a.x)) / long;
      const half = (Math.hypot(p.x - a.x, p.z - a.z) + Math.hypot(b.x - p.x, b.z - p.z)) / 4, theta = Math.asin(Math.min(.82, half / required(i)));
      const most = 2 * Math.max(S.minSwingM, half * Math.tan(theta / 2) - clear);
      return Math.max(0, S.turns.least - out / most);
    };
    const lacks = (i: number) => i < 1 || i + 1 >= n || gates[i].vertical ? 0 : (tight(i) / .1) ** 2 + (flat(i) / .5) ** 2;
    const home = gates.map(g => ({ x: g.x, z: g.z })), asleep = new Set<number>();
    const cost = (from: number, to: number) => {
      let sum = 0;
      for (let k = from; k <= to; k++) sum += .01 * ((gates[k].x - home[k].x) ** 2 + (gates[k].z - home[k].z) ** 2);
      for (let k = from - 2; k <= to + 2; k++) sum += lacks(k);
      return sum;
    };
    for (let sweep = 0; sweep < 80 && asleep.size < n; sweep++) for (let j = 1; j < n; j++) {
      if (asleep.has(j)) continue;
      let best: { from: number; gates: Gate[] } | undefined, gain = 1e-3;
      for (const [from, to] of [[j, j], [j, j + 1], [j - 1, j + 1]]) {
        if (from < 1 || to >= n || gates.slice(from, to + 1).some(g => g.vertical)) continue;
        const was = gates.slice(from, to + 1), before = cost(from, to);
        for (const [across, along] of SHAPING_MOVES) {
          for (let k = from; k <= to; k++) { const p = station[k], g = was[k - from]; gates[k] = { ...g, x: g.x + across * p.nx + along * p.tx, z: g.z + across * p.nz + along * p.tz }; }
          let fits = true;
          for (let k = from; fits && k <= to + 1 && k < n; k++) fits = ordered(gates[k - 1], gates[k], dz) && fisOk(k) && inNets(gates[k]);
          if (fits) { const better = before - cost(from, to); if (better > gain) { gain = better; best = { from, gates: gates.slice(from, to + 1) }; } }
        }
        was.forEach((g, k) => { gates[from + k] = g; });
      }
      if (!best) { asleep.add(j); continue; }
      best.gates.forEach((g, k) => { gates[best!.from + k] = g; });
      for (let k = best.from - 4; k <= best.from + 6; k++) asleep.delete(k);
    }
  }
  /** The racer's line through the gates as they stand, and where it passes each. */
  const walk = () => {
    const snapshot = startLine(gates.map(g => ({ ...g })), start);
    const line = biarcLine(measuredRacingPath(snapshot, terrain.finishZ));
    return { line, at: measuredRacingTargets(snapshot, terrain.finishZ).slice(1, gates.length + 1).map(t => line.samples[nearestSample(line, t.x, t.z)].s) };
  };
  /** What the slope pulls the racer out of his turn at a point of the line (m/s²). */
  const fallsAway = (q: { x: number; z: number; heading: number; curvature: number }) => {
    const sin = Math.sin(q.heading), cos = Math.cos(q.heading), side = Math.sign(q.curvature);
    const across = (h({ x: q.x + cos, z: q.z - sin }) - h({ x: q.x - cos, z: q.z + sin })) / 2;
    return G * side * across / Math.hypot(1, across);
  };
  // He then walks the course: a gate that the racer's line rounds tighter than
  // his skis can carve, or where the slope also pulls him out of the turn, comes
  // nearer to the way between its neighbours.
  for (let pass = 0; S.turns.tightest && pass < 80; pass++) {
    const { line, at } = walk(), sharp = gates.map(() => 0);
    let k = 1;
    for (const q of line.samples) {
      while (k + 2 < gates.length && q.s > (at[k] + at[k + 1]) / 2) k++;
      sharp[k] = Math.max(sharp[k], Math.abs(q.curvature) + Math.max(0, fallsAway(q)) / S.turnSpeedMS ** 2);
    }
    let changed = false;
    for (let i = 1; i + 1 < gates.length; i++) {
      if (sharp[i] * S.turns.tightest <= 1 || sharp[i] < Math.max(sharp[i - 1], sharp[i + 1])) continue;
      const was = gates[i];
      if (shift(i, turnSide(was) * EASE_STEP_M) && fisOk(i)) changed = true; else gates[i] = was;
    }
    if (!changed) break;
  }
  // The gates have moved since he set them down: he turns each one round its pole
  // to face the racers again, square to the way they come through it. Where the
  // next gate would then no longer stand below it, he sets it a little lower.
  for (let pass = 0; pass < 8; pass++) {
    const { line, at } = walk();
    let changed = false;
    for (let i = 1; i < gates.length; i++) {
      const was = gates[i], way = sampleAt(line, at[i]).heading;
      if (was.vertical || Math.abs(angleDiff(way, was.heading ?? 0)) < FACING_RAD) continue;
      const p = station[i], tp = turningPole(was), aside = was.turning ? -turnSide(was) * was.width / 2 : 0;
      search: for (const share of [1, .5]) for (const down of FACING_STEPS_M) {
        const heading = (was.heading ?? 0) + share * angleDiff(way, was.heading ?? 0), foot = was.turning ? { x: tp.x + aside * Math.cos(heading), z: tp.z - aside * Math.sin(heading) } : was;
        gates[i] = { ...was, heading, x: foot.x + down * p.tx, z: foot.z + down * p.tz };
        if (ordered(gates[i - 1], gates[i], dz) && (i + 1 === gates.length || ordered(gates[i], gates[i + 1], dz)) && fisOk(i) && gatePoles(gates[i]).every(pole => edge(pole.x, pole.z).edge <= -S.netClearanceM)) { changed = true; break search; }
        gates[i] = was;
      }
    }
    if (!changed) break;
  }
  // Racer's line against the nets: where it runs within LINE_NET_CLEARANCE_M
  // of a net between two gates (it cuts a bend of the piste), the setter
  // moves the gates on either side away from that net, as on the hill.
  for (let pass = 0; pass < 80; pass++) {
    const { line, at } = walk();
    let worst = 0, side = 0, where = 0;
    for (const q of line.samples) {
      const net = edge(q.x, q.z), deficit = net.edge + LINE_NET_CLEARANCE_M;
      if (deficit > worst && q.s > at[0] && q.s < at.at(-1)!) { worst = deficit; side = net.side; where = q.s; }
    }
    if (worst <= 0) break;
    const after = at.findIndex(s => s >= where), pair = [after - 1, after].filter(i => i > 0 && !gates[i].vertical);
    let changed = false;
    for (const i of pair) {
      const was = gates[i]; // station normals point to the +x side, like net.side
      if (!shift(i, -side * Math.min(.5, worst + .05))) continue;
      if (!fisOk(i) || gatePoles(gates[i]).some(pole => edge(pole.x, pole.z).edge > -S.netClearanceM)) { gates[i] = was; continue; }
      changed = true;
    }
    if (!changed) break;
  }
  if (S.singlePole) markSinglePole(gates);
  validate(gates, S, h, (x, z) => edge(x, z).edge);
  return gates;
}

/** ICR 804.2: "A Single Pole Slalom has no outside pole except the first
 * gate and the last gate, a delayed gate and combinations (hairpin,
 * vertical)." The gates keep their place and width (the distance to where
 * the outside pole would stand): only that pole disappears. */
export function markSinglePole(gates: Gate[]): void {
  gates.forEach((g, i) => {
    if (i === 0 || i === gates.length - 1 || g.vertical || g.combination) delete g.singlePole;
    else g.singlePole = true;
  });
}
/** Closest the racer's line may come to a net (body half-width, the
 * physics' 0.7 m net compliance and a margin). */
const LINE_NET_CLEARANCE_M = 2.5;

/** Smallest downhill (z) step between consecutive turning poles, and
 * between consecutive gate centres: the racing line, the judge and the
 * HUD describe progress as a function of z. */
export const MIN_TURNING_POLE_DZ_M = 2.2;
/** Along the setter line, from the centre of the last gate of a hairpin or
 * vertical combination to the next gate (times the rhythm scale): room for
 * the racer to turn around the last lower pole (racing-line radius >= 4 m,
 * the minimum measured in World Cup slalom, Reid et al. 2020). */
const STACK_EXIT_STEP_M = 11.5;
export const MIN_GATE_CENTRE_DZ_M = 1;
/** Speed events: each gate centre at least 8 m further down the course
 * axis than the previous one, also on a traverse (the browser evidence of
 * the Cortina set checks it). */
export const SPEED_GATE_CENTRE_DZ_M = 8.2;
const minCentreDz = (S: SetterSpec) => S.discipline === "SG" || S.discipline === "DH" ? SPEED_GATE_CENTRE_DZ_M : MIN_GATE_CENTRE_DZ_M;
function ordered(a: Gate, b: Gate, dz = MIN_GATE_CENTRE_DZ_M) {
  return b.z >= a.z + dz && turningPole(b).z >= turningPole(a).z + MIN_TURNING_POLE_DZ_M;
}

/** FIS distance range from the previous gate's turning pole to this one's. */
function rule(g: Gate, prev: Gate, S: SetterSpec): [number, number] {
  if (g.combination?.kind === "delay" && S.delayGapM) return S.delayGapM;
  return S.poleGapM;
}

/** Throws unless a set of gates keeps the setter's FIS rules on this terrain
 * (order, widths, distances between poles, nets). */
export function checkGates(gates: Gate[], terrain: Terrain, corridor: CourseCorridor | undefined, S: SetterSpec) {
  const axis = netAxis(terrain);
  validate(gates, S, p => terrain.height(p.x, p.z), (x, z) => corridorEdge(axis, corridor, 36, x, z).edge);
}

/** The FIS checks the setter guarantees (the audit test re-checks them
 * independently on the rendered and judged geometry). */
function validate(gates: Gate[], S: SetterSpec, h: (p: { x: number; z: number }) => number, edge: (x: number, z: number) => number) {
  const fail = (m: string) => { throw new Error(`${S.label}: ${m}`); };
  for (const [i, g] of gates.entries()) {
    const [lo, hi] = g.vertical ? S.verticalWidthM! : S.openWidthM;
    if (g.width < lo - 1e-9 || g.width > hi + 1e-9) fail(`gate ${i + 1} width ${g.width.toFixed(2)} m`);
    if (i && !ordered(gates[i - 1], g, minCentreDz(S))) fail(`gates ${i} and ${i + 1} out of downhill order`);
    for (const pole of gatePoles(g)) if (edge(pole.x, pole.z) > -S.netClearanceM + .1) fail(`gate ${i + 1} outside the nets`);
    if (!i) continue;
    const prev = gates[i - 1];
    if (g.vertical && prev.vertical && g.combination && g.combination.index === prev.combination?.index) {
      const gap = Math.min(...gatePoles(prev).flatMap(a => gatePoles(g).map(b => Math.hypot(a.x - b.x, a.z - b.z, h(a) - h(b)))));
      if (S.comboGapM && (gap < S.comboGapM[0] - .02 || gap > S.comboGapM[1] + .02)) fail(`combination gap ${gap.toFixed(2)} m before gate ${i + 1}`);
      continue;
    }
    const a = turningPole(prev), b = turningPole(g), d = Math.hypot(a.x - b.x, a.z - b.z, h(a) - h(b));
    const [lo2, hi2] = rule(g, prev, S);
    if (d < lo2 - .05 || d > hi2 + .05) fail(`turning poles ${i} -> ${i + 1}: ${d.toFixed(1)} m`);
  }
}
