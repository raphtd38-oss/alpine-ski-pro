import { angleDiff, type CourseCorridor, type Discipline, type Gate } from "./types";
import { glideLine, glideSpeed, halfWidthAt, type GlideModel, type Terrain } from "./setter-line";
import { axisFrame, corridorEdge, pisteAxis } from "./corridor-geometry";
import { gatePoles, turningPole } from "./gate-geometry";
import { SLALOM_POLE_CLEARANCE_M, SPEED_POLE_CLEARANCE_M, measuredRacingPath, measuredRacingTargets, startLine } from "./race-spline";
import { START_STANCE_Z } from "./start-gate";
import { biarcLine, nearestSample, RACING_LINE_STEP_M } from "./racing-line";
import { freeRun, type FreeRunModel } from "./turn-loss";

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
 * Lateral offsets are bounded by turn loads (aMaxG at the expected
 * racing speed; see measured-gate-sets.ts for each set's bound). Exact
 * 2026 gate positions are not public: these are placed by this method. */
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
  /** Lateral load bound at the apex, in g. */
  aMaxG: number;
  /** 0..1: share of the side slope's pull (g times the side grade) taken
   * from aMaxG before the turn radius is set. 0 (default) ignores the side
   * slope, as the speed-event sets are tuned. */
  deversLoad?: number;
  /** Also counts the pitch: on a steep slope the skis press the snow, and so
   * hold, by the cosine of the slope only. */
  pitchLoad?: boolean;
  /** Shortest carved radius of the discipline's FIS skis (sidecut radius,
   * ICR/FIS equipment rules, times cos 65° of edge angle), metres. */
  minRadiusM: number;
  /** How far the setter line moves downhill on a wall, a side slope above
   * 40 to 60 % (m, none by default): skis cannot traverse it, the gates
   * follow the line the slope gives. */
  wallShiftM?: number;
  /** A skier who never brakes must be able to ski the set, and to find turns
   * everywhere: at the speed this model gives along the racer's line, the
   * open gates are moved until each asks for about `turnRad` of turn (more
   * where the skier is faster than `turnSpeedMS`) and for no more than `loadG`
   * (g, the pull of the slope included, and less over a crest, where the skis
   * are light), nor for an arc tighter than `roundM`. */
  freeRun?: FreeRunModel & { loadG: number; turnRad: number; roundM: number };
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
  turns?: { radius: readonly [number, number]; distance: readonly [number, number]; least: number };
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
  /** Grade above which a section is set straighter (a schuss). */
  schussGrade: number;
  schussSwingM: number;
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

/** Shortest radius of the racer's line at a station: the skis' carved
 * radius, or v^2 over the lateral load the course allows at the course's
 * racing speed. On a side slope the turn towards the uphill side also has to
 * hold the slope's pull downhill (g times the side grade), so the load left
 * for the turn is smaller there. */
function turnRadius(S: SetterSpec, p: Pick<Sample, "v" | "devers" | "grade" | "convex" | "fall">) {
  if (S.turns) {
    // Over a break of the slope the skis press less; across a side slope one
    // turn in two also holds its pull.
    const v = S.turnSpeedMS, crest = clamp(p.convex / CONVEX_OVER_M * v * v / G, 0, .5);
    return (S.turns.radius[0] + S.turns.radius[1] * Math.atan(p.fall) * 180 / Math.PI) / (1 - crest - Math.min(.3, +((globalThis as any).process?.env?.DEVERS ?? .3) * Math.abs(p.devers)));
  }
  const v = clamp(p.v, .8 * S.turnSpeedMS, S.turnSpeedMS);
  if (S.pitchLoad) {
    const press = 1 / Math.hypot(1, p.grade, p.devers);
    return Math.max(S.minRadiusM, v * v / (Math.max(.3, (S.aMaxG - (S.deversLoad ?? 0) * Math.abs(p.devers)) * press) * G));
  }
  const side = (S.deversLoad ?? 0) * Math.abs(p.devers) / Math.sqrt(1 + p.devers * p.devers);
  return Math.max(S.minRadiusM, v * v / (Math.max(.5, S.aMaxG - side) * G));
}

/** Distance (m) over which `convex` reads the change of pitch. */
const CONVEX_OVER_M = 15;
/** Share of the radius wanted from which a turn is left as it is, and moves tried
 * to open a tighter one: across and along the piste (m). */
const EASED = +((globalThis as any).process?.env?.EASED ?? .85);
const EASE_MOVES = [[.3, 0], [-.3, 0], [0, .5], [0, -.5], [.3, .5], [-.3, .5], [.3, -.5], [-.3, -.5], [1, 0], [-1, 0], [0, 2], [0, -2]] as const;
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
  const facing = terrain.startHeading, start = S.turns && facing !== undefined ? { x: START_STANCE_Z * Math.sin(facing), z: START_STANCE_Z * Math.cos(facing), heading: facing } : undefined;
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
    if (S.turns && S.rhythm.kind === "distance") return r * bySlope(S.turns.distance, p);
    if (S.rhythm.kind === "time") return r * clamp(p.v, 14, S.turnSpeedMS * 1.25);
    // Slalom and giant slalom: tighter on steep pitches, longer on flats.
    return r * clamp(1.12 - .35 * (p.grade - .3), .9, 1.12);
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
    const clearance = S.discipline === "SL" ? SLALOM_POLE_CLEARANCE_M : SPEED_POLE_CLEARANCE_M;
    const budget = L / 2 * Math.tan(theta / 2) - clearance;
    let swing = S.turns ? budget * (S.turns.least + (1 - S.turns.least) * rng()) : S.swing[slot.cls] * (.85 + .3 * rng());
    if (p.grade > S.schussGrade) swing = Math.min(swing, S.schussSwingM);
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
  (globalThis as any).SETTER_DEBUG?.("placed", gates);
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
  (globalThis as any).SETTER_DEBUG?.("repaired", gates);
  // Radius check on the racer's line (biarcs through the racing points, as
  // the game builds it): a turn tighter than the skis carve at the
  // course's racing speed brings its gate towards its neighbours.
  const fisOk = (i: number) => [i, i + 1].every(k => {
    if (k <= 0 || k >= gates.length || gates[k].vertical) return true;
    const [lo, hi] = rule(gates[k], gates[k - 1], S);
    return shortGap(gates[k - 1], gates[k]) >= lo + .05 && tpGap(gates[k - 1], gates[k]) <= hi - .05;
  });
  /** Moves the open gates across the piste, one at a time, as long as it
   * brings the turns closer to the load wanted. The speed is that of the whole
   * run and is worked out again at each pass; the effect of one move is read
   * on the stretch of line around it. */
  function balanceTurns(want: NonNullable<SetterSpec["freeRun"]>) {
    const height = (x: number, z: number) => terrain.height(x, z);
    const clear = (i: number) => gatePoles(gates[i]).every(pole => edge(pole.x, pole.z).edge <= -S.netClearanceM);
    /** Metres by which gate i breaks the FIS distances to its neighbours. */
    const breach = (i: number) => [i, i + 1].reduce((sum, k) => {
      if (k <= 0 || k >= gates.length || gates[k].vertical) return sum;
      const [lo, hi] = rule(gates[k], gates[k - 1], S);
      return sum + Math.max(0, lo + .05 - shortGap(gates[k - 1], gates[k])) + Math.max(0, tpGap(gates[k - 1], gates[k]) - hi + .05);
    }, 0);
    const lineOf = (set: Gate[]) => {
      const targets = measuredRacingTargets(set, terrain.finishZ);
      return { targets, line: biarcLine(measuredRacingPath(set, terrain.finishZ)) };
    };
    let speed2: number[] = [], weight: number[] = [], ask: number[] = [], hurry: number[] = [];
    /** Cost of gates from..to on the line through the gates around them. */
    const cost = (from: number, to: number) => {
      const a = Math.max(0, from - 3), b = Math.min(gates.length, to + 4);
      const { targets, line } = lineOf(gates.slice(a, b).map(g => ({ ...g }))), at: number[] = [];
      for (let i = a; i < b; i++) at.push(nearestSample(line, targets[i - a + 1].x, targets[i - a + 1].z));
      let sum = 0;
      for (let i = Math.max(1, from); i <= Math.min(gates.length - 1, to); i++) {
        const k = at[i - a], lo = Math.round((k + at[i - a - 1]) / 2), hi = i + 1 < b ? Math.round((k + at[i - a + 1]) / 2) : Math.min(line.samples.length - 1, k + 20);
        const p = station[i], way = gates[i].turnSide ?? 1;
        let load = 0, turned = 0;
        // Every other metre or so, with the pull of the snow's own side slope
        // under the line: a skier across the fall line is drawn down it.
        for (let j = lo; j <= hi; j += 3) {
          const q = line.samples[j], c = Math.cos(q.heading), n = Math.sin(q.heading);
          const side = (height(q.x + c, q.z - n) - height(q.x - c, q.z + n)) / 2;
          load = Math.max(load, (speed2[i] * Math.abs(q.curvature) / G + Math.sign(q.curvature) * side / Math.hypot(1, side)) / weight[i], want.loadG * want.roundM * Math.abs(q.curvature));
        }
        turned = way * angleDiff(line.samples[hi].heading, line.samples[lo].heading);
        const over = Math.max(0, load / want.loadG - 1);
        const short = gates[i].turning && !gates[i].vertical ? Math.max(0, 1 - turned / ask[i]) : 0;
        const long = Math.max(0, turned / ask[i] - 1.3);
        sum += 20 * over * over + 4 * over + hurry[i] * short * short + long * long;
      }
      return sum;
    };
    for (let pass = 0; pass < BALANCE_PASSES; pass++) {
      const { targets, line } = lineOf(gates.map(g => ({ ...g }))), run = freeRun(line.samples, height, want);
      gates.forEach((_, i) => {
        const k = nearestSample(line, targets[i + 1].x, targets[i + 1].z), n = 12;
        let light = 1;
        for (let j = Math.max(0, k - n); j <= Math.min(line.samples.length - 1, k + n); j++) light = Math.min(light, run.weight[j]);
        // Turns hold the speed, and speed makes the turns hard: a straight set
        // skied too fast is stable too. The first passes set the gates for the
        // speed the turns are meant to hold, and ask for more turning where the
        // skier is faster than that; the last ones take the real speed.
        speed2[i] = Math.min(run.speed[k], pass < .75 * BALANCE_PASSES ? S.turnSpeedMS : Infinity) ** 2;
        ask[i] = want.turnRad * clamp((run.speed[k] / S.turnSpeedMS) ** 2, .4, 1.4);
        hurry[i] = clamp((run.speed[k] / S.turnSpeedMS) ** 4, .5, 6);
        weight[i] = clamp(light, LEAST_WEIGHT, 1);
      });
      const step = pass < BALANCE_PASSES / 3 ? 1.5 : pass < 2 * BALANCE_PASSES / 3 ? .5 : .15;
      let changed = false;
      for (let i = 1; i < gates.length; i++) {
        if (gates[i].vertical) continue;
        const now = cost(i - 2, i + 2), was = gates[i], free = clear(i), broken = breach(i);
        let best = now - 1e-4, kept = was;
        for (const d of [-2 * step, -step, step, 2 * step]) {
          if (shift(i, d) && breach(i) <= broken && (!free || clear(i))) {
            const c = cost(i - 2, i + 2);
            if (c < best) { best = c; kept = gates[i]; }
          }
          gates[i] = was;
        }
        if (kept !== was) { gates[i] = kept; changed = true; }
      }
      if (!changed && step < .2) break;
    }
  }
  const required = (i: number) => turnRadius(S, station[i]);
  if (S.turns) easeTurns();
  /** Where the piste bends, or a net holds a gate, a turn can come out tighter
   * than it is meant to be: its gate, or one beside it, moves across or along
   * the piste, a little at a time, as long as that opens it. */
  function easeTurns() {
    const n = gates.length, clear = S.discipline === "SL" ? SLALOM_POLE_CLEARANCE_M : SPEED_POLE_CLEARANCE_M;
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
    /** How much tighter than wanted the turn of gate `i` is (0: not at all). */
    const lacks = (i: number) => {
      if (i < 1 || i + 1 >= n) return 0;
      const from = Math.max(0, i - 3), to = Math.min(n - 1, i + 3), way = [];
      if (!from && start) way.push(start);
      for (let k = from; k <= to; k++) way.push(passes(k));
      const at = i - from + (!from && start ? 1 : 0), line = biarcLine(way), middle = nearestSample(line, way[at].x, way[at].z), s = line.samples[middle].s;
      const back = Math.hypot(way[at].x - way[at - 1].x, way[at].z - way[at - 1].z) / 2, on = Math.hypot(way[at + 1].x - way[at].x, way[at + 1].z - way[at].z) / 2;
      let bend = 0;
      for (const q of line.samples) if (q.s > s - back && q.s < s + on) bend = Math.max(bend, Math.abs(q.curvature));
      return Math.max(0, EASED * required(i) * bend - 1);
    };
    const home = gates.map(g => ({ x: g.x, z: g.z })), stuck = new Set<number>();
    const cost = (j: number) => {
      let sum = .002 * ((gates[j].x - home[j].x) ** 2 + (gates[j].z - home[j].z) ** 2);
      for (let k = j - 2; k <= j + 2; k++) sum += lacks(k) ** 2;
      return sum;
    };
    for (let pass = 0; pass < 3000; pass++) {
      let worst = -1, most = .03;
      for (let i = 1; i + 1 < n; i++) { const l = stuck.has(i) ? 0 : lacks(i); if (l > most) { most = l; worst = i; } }
      if (worst < 0) break;
      let best: { j: number; gate: Gate } | undefined, gain = 1e-4;
      for (const j of [worst, worst - 1, worst + 1]) {
        if (j < 1 || gates[j].vertical) continue;
        const was = gates[j], before = cost(j), p = station[j];
        for (const [across, along] of EASE_MOVES) {
          gates[j] = { ...was, x: was.x + across * p.nx + along * p.tx, z: was.z + across * p.nz + along * p.tz };
          const fits = ordered(gates[j - 1], gates[j], dz) && (j + 1 >= n || ordered(gates[j], gates[j + 1], dz)) && fisOk(j) && inNets(gates[j]);
          if (fits) { const better = before - cost(j); if (better > gain) { gain = better; best = { j, gate: gates[j] }; } }
        }
        gates[j] = was;
      }
      if (!best) { stuck.add(worst); continue; }
      gates[best.j] = best.gate;
      for (let k = -4; k <= 4; k++) stuck.delete(worst + k);
    }
  }
  for (let pass = 0; pass < (S.turns ? 0 : 60); pass++) {
    const snapshot = startLine(gates.map(g => ({ ...g })), start);
    const targets = measuredRacingTargets(snapshot, terrain.finishZ);
    const line = biarcLine(measuredRacingPath(snapshot, terrain.finishZ));
    let changed = false;
    for (let i = 1; i + 1 < gates.length; i++) {
      if (gates[i].vertical || gates[i].combination?.kind === "delay") continue;
      const t = targets[i + 1], k = nearestSample(line, t.x, t.z);
      const span = Math.round(.45 * Math.min(tpGap(gates[i - 1], gates[i]), tpGap(gates[i], gates[i + 1])) / RACING_LINE_STEP_M);
      let radius = Infinity;
      for (let j = Math.max(0, k - span); j <= Math.min(line.samples.length - 1, k + span); j++)
        radius = Math.min(radius, 1 / Math.max(1e-9, Math.abs(line.samples[j].curvature)));
      if (radius >= required(i) * .97) continue;
      // Towards the chord between the neighbouring racing points.
      const a = targets[i], b = targets[i + 2], p = station[i];
      const f = clamp(((t.x - a.x) * (b.x - a.x) + (t.z - a.z) * (b.z - a.z)) / Math.max(1e-9, (b.x - a.x) ** 2 + (b.z - a.z) ** 2), 0, 1);
      const off = (a.x + f * (b.x - a.x) - t.x) * p.nx + (a.z + f * (b.z - a.z) - t.z) * p.nz;
      if (Math.abs(off) < .05) continue;
      const was = gates[i];
      if (!shift(i, Math.sign(off) * Math.min(.3, Math.abs(off)))) continue;
      if (!fisOk(i)) { gates[i] = was; continue; }
      inside(i); changed = true;
    }
    if (!changed) break;
  }
  (globalThis as any).SETTER_DEBUG?.("radius", gates);
  // Unbraked skier: every open gate is set so that its turn loads the skis
  // alike at the speed the skier really has there when it never brakes, which
  // depends on every turn before it. Where a gate asks for too much it moves
  // towards the chord of its neighbours, or they move towards it when a net
  // holds it (bend of the piste); where it barely turns it moves away.
  if (S.freeRun) balanceTurns(S.freeRun);
  // Racer's line against the nets: where it runs within LINE_NET_CLEARANCE_M
  // of a net between two gates (it cuts a bend of the piste), the setter
  // moves the gates on either side away from that net, as on the hill.
  for (let pass = 0; pass < 80; pass++) {
    const snapshot = startLine(gates.map(g => ({ ...g })), start);
    const targets = measuredRacingTargets(snapshot, terrain.finishZ);
    const line = biarcLine(measuredRacingPath(snapshot, terrain.finishZ));
    const at = targets.slice(1, gates.length + 1).map(t => line.samples[nearestSample(line, t.x, t.z)].s);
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
/** Passes of balanceTurns, and the share of the load wanted under which a
 * gate is made to turn more. */
const BALANCE_PASSES = 45;
/** Least weight on the snow counted on over a crest (share of the usual). */
const LEAST_WEIGHT = .3;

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
