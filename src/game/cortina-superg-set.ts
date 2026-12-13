import type { CourseCorridor, Gate } from "./types";
import { raceSpline } from "./race-spline";
import { gateSpacing } from "./course-v4";
import { gateWorld } from "./gate-frame";

/** Super-G course setting on the measured Olympia delle Tofane terrain.
 *
 * Reference race: women's Olympic Super-G, Cortina, 12 Feb 2026 (FIS codex
 * 5183): 43 gates, 39 direction changes, 2105 m, 2195 -> 1560 m.
 * FIS rules used (ICR Super-G, via secondary sources, see docs/JALON2_CORTINA.md):
 * open gates 6-8 m wide, at least 25 m between the turning poles of two
 * successive gates. Gate coordinates are NOT the surveyed 2026 set: they are
 * set by the method below on the real LiDAR relief and forest corridor.
 *
 * Method, as a course setter would:
 * - a "glide line" follows the measured piste (OSM axis smoothed over 50 m of
 *   arc length, kept 12 m inside the nets measured on the forest edges and
 *   rock walls, or midway where the piste is narrower than 24 m);
 * - gates are spaced by equal TIME at the expected race speed (about 2 s,
 *   as in the 2026 race: 83.4 s for 43 gates), i.e. longer where it is fast;
 * - gates alternate around the line; the amplitude is the largest that keeps
 *   the apex lateral acceleration within a budget (1.1 g, more open when
 *   fast), minus what a bend of the piste itself already demands;
 * - the steep Schuss is set almost straight, as on the real course;
 * - the first and last gates and the flattest gate of each half do not
 *   change direction: 43 gates - 4 = 39 direction changes.
 */
export const CORTINA_SG_SET = {
  gates: 43,
  directionChanges: 39,
  firstGateM: 52,       // 3D distance from the start wand along the glide line
  lastGateBeforeFinishM: 36,
  /** Lateral acceleration a setter asks for at the apex (1.1 g), about 60 %
   * of the 1.78 g steady SG turn measured in docs/STABILISATION_JALON1.md. */
  apexAccelerationMS2: 11,
  minAmplitudeM: 3.5,
  maxAmplitudeM: 8,
  /** The Tofane Schuss (60-75 %, between rock walls) is set almost straight. */
  schussGrade: .5,
  schussAmplitudeM: 2,
  netClearanceM: 5,     // outer pole to safety net
  minTurningPoleGapM: 25,
} as const;

/** Speed model used to time the gates: gravity, snow friction with turning
 * losses (`mu`) and drag (rho 1.0 kg/m3, `cda` m2, 75 kg), capped at `vMax`.
 * Super-G default (mu 0.08, CdA 0.35) matched to the simulated skier
 * (95-115 km/h on the lower Cortina piste). */
export interface GlideModel { mu: number; cda: number; vMax: number }
export const SUPER_G_GLIDE: GlideModel = Object.freeze({ mu: .08, cda: .35, vMax: 36 });
export function glideSpeed(drops: readonly { ds: number; dh: number }[], v0 = 4, model: GlideModel = SUPER_G_GLIDE) {
  const g = 9.81, mu = model.mu, k = .5 * 1.0 * model.cda / 75;
  let v2 = v0 * v0;
  return drops.map(({ ds, dh }) => {
    v2 = Math.max(16, v2 + 2 * (g * dh - mu * g * ds - k * v2 * ds));
    return Math.sqrt(Math.min(v2, model.vMax * model.vMax));
  });
}

type Terrain = { finishZ: number; center(z: number): number; height(x: number, z: number): number };
const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));

export function halfWidthAt(corridor: CourseCorridor | undefined, z: number, side: number, fallback = 36) {
  if (!corridor) return fallback;
  const values = side < 0 ? corridor.left : corridor.right;
  const u = clamp((z - corridor.start) / corridor.step, 0, values.length - 1.000001);
  const i = Math.floor(u), t = u - i;
  return values[i] * (1 - t) + values[i + 1] * t;
}

/** Smoothed piste line: Gaussian over `sigma` m of ARC LENGTH (a traverse
 * moves little in z), kept `inset` m inside the nets; start and finish on
 * the axis. Super-G: 50 m and 12 m. */
export function glideLine(terrain: Terrain, corridor?: CourseCorridor, sigma = 50, inset = 12) {
  const end = terrain.finishZ;
  const raw: { z: number; x: number; s: number }[] = [];
  for (let z = -60; z <= end + 60 + 1e-6; z += 1) {
    const x = terrain.center(clamp(z, 0, end)), p = raw.at(-1);
    raw.push({ z, x, s: p ? p.s + Math.hypot(z - p.z, x - p.x) : 0 });
  }
  const smooth = raw.map(p => {
    let sz = 0, sx = 0, w = 0;
    for (let j = 0; j < raw.length; j++) {
      const d = raw[j].s - p.s;
      if (Math.abs(d) > 3 * sigma) continue;
      const k = Math.exp(-(d * d) / (2 * sigma * sigma)); sz += raw[j].z * k; sx += raw[j].x * k; w += k;
    }
    return { z: sz / w, x: sx / w };
  });
  const step = 2, xs: number[] = [];
  for (let z = 0, j = 1; z <= end + 1e-6; z += step) {
    while (j < smooth.length - 1 && smooth[j].z < z) j++;
    const a = smooth[j - 1], b = smooth[j], t = clamp((z - a.z) / Math.max(1e-9, b.z - a.z), 0, 1);
    let x = a.x + (b.x - a.x) * t;
    const centre = terrain.center(z), m = Math.hypot(1, (terrain.center(z + 1) - terrain.center(z - 1)) / 2);
    const lo = centre - (halfWidthAt(corridor, z, -1) - inset) * m, hi = centre + (halfWidthAt(corridor, z, 1) - inset) * m;
    // Where a rock wall brings one net close to the axis, the line moves away
    // from it; on a piste narrower than 2 x inset it keeps to the middle.
    x = lo <= hi ? clamp(x, lo, hi) : (lo + hi) / 2;
    // Start and finish stay on the measured axis (start wand and finish beam).
    const f = clamp(Math.min(z / 40, (end - z) / 40), 0, 1), k = f * f * (3 - 2 * f);
    xs.push(centre * (1 - k) + x * k);
  }
  return (z: number) => {
    const u = clamp(z / step, 0, xs.length - 1.000001), i = Math.floor(u), t = u - i;
    return xs[i] * (1 - t) + xs[i + 1] * t;
  };
}

/** How a course setter places one discipline's gates on measured terrain.
 * See buildGateSet. Distances are 3D along the glide line unless noted. */
export interface GateSetSpec {
  /** Used in error messages. */
  label: string;
  gateKind?: "speed" | "slalom";
  gates: number;
  directionChanges: number;
  firstGateM: number;
  lastGateBeforeFinishM: number;
  /** Gate width (pole to pole) = widthM + widthJitterM sin(0.83 id). */
  widthM: number;
  widthJitterM: number;
  /** Apex lateral acceleration budget, reduced by `apexFastSlope` per m/s
   * above `apexFastFromMS`, never below `apexMinMS2`. */
  apexAccelerationMS2: number;
  apexFastFromMS: number;
  apexFastSlope: number;
  apexMinMS2: number;
  minAmplitudeM: number;
  maxAmplitudeM: number;
  schussGrade: number;
  schussAmplitudeM: number;
  netClearanceM: number;
  /** Minimum plan distance between any poles of two successive gates. */
  minTurningPoleGapM: number;
  /** Minimum station (z) step between successive gate centres. */
  minStationGapM: number;
  /** Gates are timed at no less than this speed (start acceleration). */
  spacingFloorMS: number;
  glide: GlideModel;
  lineSigmaM: number;
  lineInsetM: number;
}

export const CORTINA_SG_SPEC: GateSetSpec = Object.freeze({
  ...CORTINA_SG_SET, label: "Cortina SG", gateKind: "speed" as const,
  widthM: 7, widthJitterM: .5,
  // Faster sections are set more open (11 m/s2 up to 24 m/s, 7 m/s2 at 32 m/s).
  apexFastFromMS: 24, apexFastSlope: .5, apexMinMS2: 7,
  minStationGapM: 8,
  // Below 22 m/s (start acceleration) spacing keeps its 22 m/s value, so
  // the first turning poles stay well beyond the FIS 25 m minimum.
  spacingFloorMS: 22,
  glide: SUPER_G_GLIDE, lineSigmaM: 50, lineInsetM: 12,
});

export function buildCortinaSuperG(terrain: Terrain, corridor?: CourseCorridor): Gate[] {
  return buildGateSet(terrain, corridor, CORTINA_SG_SPEC);
}

/** Method, as a course setter would (see the Cortina description above):
 * glide line along the measured piste, gates at equal TIME at the expected
 * race speed, alternating around the line with the largest amplitude that
 * keeps the apex lateral acceleration in budget, straighter on schusses,
 * and `gates - directionChanges` gliding gates (first, last, then the
 * flattest stations). */
export function buildGateSet(terrain: Terrain, corridor: CourseCorridor | undefined, S: GateSetSpec): Gate[] {
  const end = terrain.finishZ, line = glideLine(terrain, corridor, S.lineSigmaM, S.lineInsetM);
  // 3D arc length of the glide line.
  const samples: { z: number; x: number; h: number; s: number; grade: number }[] = [];
  for (let z = 0; z <= end + 1e-6; z += 2) {
    const x = line(z), h = terrain.height(x, z), p = samples.at(-1);
    samples.push({ z, x, h, s: p ? p.s + Math.hypot(z - p.z, x - p.x, h - p.h) : 0, grade: 0 });
  }
  for (let i = 0; i < samples.length; i++) {
    // Fall-line grade of the piste over +/-20 m, positive downhill.
    const a = samples[Math.max(0, i - 10)], b = samples[Math.min(samples.length - 1, i + 10)];
    samples[i].grade = Math.max(0, (a.h - b.h) / Math.max(1, Math.hypot(b.z - a.z, b.x - a.x)));
  }
  const at = (s: number) => {
    let i = samples.findIndex(p => p.s >= s);
    if (i <= 0) i = i < 0 ? samples.length - 1 : 1;
    const a = samples[i - 1], b = samples[i], t = clamp((s - a.s) / Math.max(1e-9, b.s - a.s), 0, 1);
    return { z: a.z + (b.z - a.z) * t, x: a.x + (b.x - a.x) * t, grade: a.grade + (b.grade - a.grade) * t };
  };
  const total = samples.at(-1)!.s, first = S.firstGateM, last = total - S.lastGateBeforeFinishM;
  if (last - first < (S.gates - 1) * S.minTurningPoleGapM * 1.4)
    throw new Error(`Course too short for a ${S.gates}-gate ${S.label}`);
  const speed = glideSpeed(samples.map((p, i) => i ? { ds: p.s - samples[i - 1].s, dh: samples[i - 1].h - p.h } : { ds: 0, dh: 0 }), 4, S.glide);
  const speedAt = (s: number) => speed[Math.max(0, samples.findIndex(p => p.s >= s))] ?? speed.at(-1)!;
  // Equal TIME between gates, i.e. distance proportional to speed; normalised
  // to exactly gates - 1 intervals. Time is counted at the speed in PLAN
  // (horizontal) projection: on steep pitches gates then stand further apart
  // along the slope and the FIS minimum between turning poles, checked in
  // plan (gateSpacing), holds.
  const planPerMetre = (s: number) => {
    const a = at(s - 1), b = at(s + 1);
    return Math.hypot(b.z - a.z, b.x - a.x) / 2;
  };
  const fine = 2000, cumulative = [0];
  for (let k = 1; k <= fine; k++) {
    const s = first + (last - first) * (k - .5) / fine;
    cumulative.push(cumulative[k - 1] + planPerMetre(s) / Math.max(S.spacingFloorMS, speedAt(s)));
  }
  const stations = Array.from({ length: S.gates }, (_, id) => {
    const target = cumulative[fine] * id / (S.gates - 1);
    const k = cumulative.findIndex(c => c >= target - 1e-9);
    return first + (last - first) * Math.max(0, k) / fine;
  });
  // Gliding (non-turning) gates: first, last, then the flattest stations.
  const flatIn = (a: number, b: number) => {
    let best = a, score = Infinity;
    for (let id = a; id <= b; id++) { const g = at(stations[id]).grade; if (g < score) { score = g; best = id; } }
    return best;
  };
  const extra = S.gates - S.directionChanges - 2, half = Math.floor(S.gates / 2);
  if (extra < 0) throw new Error(`${S.label}: more direction changes than gates`);
  const flow = new Set([0, S.gates - 1]);
  if (extra === 2) { flow.add(flatIn(4, half - 2)); flow.add(flatIn(half + 2, S.gates - 5)); }
  else for (let j = 0; j < extra; j++) {
    const a = 4 + Math.round(j * (S.gates - 9) / extra), b = 4 + Math.round((j + 1) * (S.gates - 9) / extra) - 2;
    flow.add(flatIn(a, Math.max(a, b)));
  }
  if (flow.size !== S.gates - S.directionChanges) throw new Error(`${S.label}: gliding gates overlap`);
  const place = (stations: number[]) => stations.map((s, id): Gate => {
    const p = at(s), width = S.widthM + S.widthJitterM * Math.sin(id * .83);
    // Even ids turn around a pole on +x (see turningPole): the gate opens on -x.
    const side = id % 2 === 0 ? -1 : 1;
    // Sinusoidal line through the gates: a = A (pi / d)^2 v^2 at the apex.
    const d = (stations[Math.min(S.gates - 1, id + 1)] - stations[Math.max(0, id - 1)]) / 2, v = speedAt(s);
    // A bend of the piste itself already uses part of the lateral budget.
    const m1 = (line(p.z + 6) - line(p.z - 6)) / 12, m2 = (line(p.z + 6) - 2 * line(p.z) + line(p.z - 6)) / 36;
    const bend = Math.abs(m2) / Math.pow(1 + m1 * m1, 1.5);
    const apex = clamp(S.apexAccelerationMS2 - S.apexFastSlope * (v - S.apexFastFromMS), S.apexMinMS2, S.apexAccelerationMS2);
    const budget = Math.max(0, apex - v * v * bend);
    const ceiling = p.grade > S.schussGrade ? S.schussAmplitudeM : S.maxAmplitudeM;
    let amplitude = flow.has(id) ? 0 : clamp(budget * d * d / (Math.PI * Math.PI * v * v), budget < 3 ? 0 : Math.min(ceiling, S.minAmplitudeM), ceiling);
    // Offsets are perpendicular to the piste, not along x: in a traverse
    // the piste runs almost across the start-finish chord.
    const m = (line(p.z + 2) - line(p.z - 2)) / 4, norm = Math.hypot(1, m);
    // Across a traverse, a perpendicular offset also moves the gate in
    // station: keep successive gates in station order (the course runs
    // monotonically in z) by limiting the amplitude there.
    const sin = Math.abs(m) / norm, cos = 1 / norm;
    if (sin > .05) amplitude = Math.min(amplitude, Math.max(0, (d * cos - S.minStationGapM - 1) / (2 * sin)));
    const centre = terrain.center(p.z), axisSlope = (terrain.center(p.z + 2) - terrain.center(p.z - 2)) / 4;
    const room = halfWidthAt(corridor, p.z, side) - S.netClearanceM - width / 2;
    const glideOffset = (p.x - centre) / Math.hypot(1, axisSlope); // perpendicular, signed
    if (side * glideOffset + amplitude > room) amplitude = Math.max(0, room - side * glideOffset);
    const gate: Gate = { id, x: p.x + side * amplitude / norm, z: p.z - side * amplitude * m / norm, width, turning: !flow.has(id), estimated: true };
    if (S.gateKind === "slalom") gate.gateKind = "slalom";
    return gate;
  });
  const orient = (gates: Gate[]) => {
    for (let i = 1; i < gates.length; i++)
      if (gates[i].z <= gates[i - 1].z + S.minStationGapM) throw new Error(`${S.label}: gates ${i - 1} and ${i} overlap in station`);
    return gates.map(g => ({ ...g, heading: Math.atan(raceSpline(gates, end, g.z).slope) }));
  };
  // A gate turned to follow a bend of the piste can bring the OUTER pole of
  // the previous gate closer than the turning poles. Keep every pair of poles
  // of successive gates at least the FIS turning-pole minimum apart in plan
  // by moving that gate down the glide line.
  const poleGap = (a: Gate, b: Gate) => Math.min(...[-1, 1].flatMap(i => [-1, 1].map(j => {
    const p = gateWorld(a, i * a.width / 2, 0), q = gateWorld(b, j * b.width / 2, 0);
    return Math.hypot(p.x - q.x, p.z - q.z);
  })));
  let oriented = orient(place(stations));
  for (let pass = 0; pass < Math.max(12, 2 * S.gates); pass++) {
    const i = oriented.findIndex((g, k) => k > 0 && poleGap(oriented[k - 1], g) < S.minTurningPoleGapM);
    if (i < 0) break;
    stations[i] += S.minTurningPoleGapM - poleGap(oriented[i - 1], oriented[i]) + .5;
    // The gates below keep at least half the FIS gap along the line.
    for (let j = i + 1; j < S.gates; j++)
      stations[j] = Math.max(stations[j], stations[j - 1] + S.minTurningPoleGapM / 2);
    oriented = orient(place(stations));
  }
  const tight = gateSpacing(oriented).find(g => g.turningPoleDistanceM !== null && g.turningPoleDistanceM < S.minTurningPoleGapM);
  if (tight) throw new Error(`${S.label}: turning poles of gate ${tight.gate} closer than ${S.minTurningPoleGapM} m`);
  return oriented;
}
