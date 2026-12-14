import type { Course, Gate } from "./types";
import { gatePoles, turningPole, turnSide } from "./gate-geometry";
import { measuredRacingLine } from "./race-spline";
import { indexAtZ, nearestSample } from "./racing-line";
import { courseEdgeDistance, terrainHeight } from "./course";
import { courseDye } from "../render/fis-blue-dye";

/**
 * Per-gate record of a course as it is drawn, collided and judged: poles
 * from gate-geometry.ts, ground from the physics terrain, racing line from
 * race-spline.ts (the line the HUD and the test racer follow), blue dye from
 * fis-blue-dye.ts. Raw measurements only: the FIS limits are applied by the
 * export (scripts/export-gate-tables.mjs) and by tests/trace-fis.test.ts.
 */
export interface GateAudit {
  /** Gate number, top to bottom (ICR 614.1.2.3). */
  n: number;
  /** "open" (horizontal), "vertical" (closed), "glide" (no direction change). */
  type: "open" | "vertical" | "glide";
  /** Combination (ICR 803.2, 1003.1.1), e.g. "hairpin 1/2". */
  combination: string;
  combinationKind: "" | "hairpin" | "vertical" | "delay";
  combinationIndex: number;
  /** Poles of the gate: role, panel, plan position (m) and height (m, relative to the start). */
  poles: { role: "turning" | "outside"; panel: "inner" | "outer"; x: number; z: number; y: number }[];
  /** Distance between the two inner poles (m). On a Single Pole Slalom
   * gate, the distance to where the outside pole would stand. */
  width: number;
  /** Single Pole Slalom gate (ICR 804): only the turning pole stands. */
  singlePole: boolean;
  /** Side of the turning pole as seen by the racer: "left" or "right". */
  turn: "left" | "right";
  /** From the previous gate's turning pole to this one's: on the snow (3D) and in plan (m). */
  turningPoleDistance: number | null;
  turningPoleDistancePlan: number | null;
  /** Nearest inner poles of this gate and the previous one, on the snow (m). */
  nearestPoleDistance: number | null;
  /** Lateral offset of the turning pole from the previous one, across the fall line (m, + to the right looking downhill). */
  lateralOffset: number | null;
  /** Fall-line slope at the turning pole (degrees). */
  slopeDeg: number;
  /** Cross slope along the gate line (degrees, + when the turning-pole side is lower). */
  deversDeg: number;
  /** Crossing direction, fall line and their difference (degrees, game frame: 0 = +z). */
  headingDeg: number;
  fallLineDeg: number;
  orientationDeg: number;
  /** Smallest distance from a pole to the safety nets (m). */
  netClearance: number;
  /** Racing line: smallest radius around the gate (m) and distance to the turning pole (m). */
  lineRadius: number;
  lineToTurningPole: number;
  /** Fastest crossing of that radius at 3 g lateral (km/h). */
  speedAt3gKmh: number;
  /** Blue dye: distance from the dye to the turning-pole foot (m), null where none is painted. */
  dyeToTurningPole: number | null;
  /** Pole-hole marks painted at this gate. */
  poleMarks: number;
}

const DEG = 180 / Math.PI, G = 9.81;
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

export function auditCourse(course: Course): GateAudit[] {
  const gates = course.gates, h = (x: number, z: number) => terrainHeight(x, z, course);
  const edge = (x: number, z: number) => courseEdgeDistance(x, z, course);
  const line = measuredRacingLine(gates, course.length);
  const dye = courseDye(course, h, edge);
  const gradient = (x: number, z: number) => [(h(x + 2.5, z) - h(x - 2.5, z)) / 5, (h(x, z + 2.5) - h(x, z - 2.5)) / 5];
  const near = (x: number, z: number) => nearestSample(line, x, z, indexAtZ(line, z - 30), indexAtZ(line, z + 30));
  const at = gates.map(g => near(g.x, g.z));
  return gates.map((g, i): GateAudit => {
    const prev: Gate | undefined = gates[i - 1], tp = turningPole(g), hd = g.heading ?? 0;
    const poles = gatePoles(g).map(p => ({ role: p.role, panel: p.panel, x: p.x, z: p.z, y: h(p.x, p.z) }));
    const inner = (q: Gate) => gatePoles(q).filter(p => p.panel === "inner");
    const [gx, gz] = gradient(tp.x, tp.z), fall = Math.atan2(-gx, -gz);
    // Gate line (local +X) in the world, and the turning-pole side along it.
    const ax = Math.cos(hd), az = -Math.sin(hd), side = turnSide(g);
    let lateral: number | null = null, d3: number | null = null, d2: number | null = null, dn: number | null = null;
    if (prev) {
      const a = turningPole(prev), [mx, mz] = gradient((a.x + tp.x) / 2, (a.z + tp.z) / 2);
      const f = Math.atan2(-mx, -mz), dx = tp.x - a.x, dz = tp.z - a.z;
      // + to the right of a racer looking down the fall line (towards -x for f = 0).
      lateral = -(dx * Math.cos(f) - dz * Math.sin(f));
      d2 = Math.hypot(dx, dz); d3 = Math.hypot(dx, dz, h(tp.x, tp.z) - h(a.x, a.z));
      dn = Math.min(...inner(prev).flatMap(p => inner(g).map(q => Math.hypot(p.x - q.x, p.z - q.z, h(p.x, p.z) - h(q.x, q.z)))));
    }
    // Racing-line window: halfway to the neighbouring gates along the line.
    const lo = i ? Math.floor((at[i - 1] + at[i]) / 2) : Math.max(0, at[i] - 40);
    const hi = i < gates.length - 1 ? Math.ceil((at[i] + at[i + 1]) / 2) : Math.min(line.samples.length - 1, at[i] + 40);
    let kmax = 0;
    for (let k = lo; k <= hi; k++) kmax = Math.max(kmax, Math.abs(line.samples[k].curvature));
    const radius = 1 / Math.max(kmax, 1e-4);
    const kt = near(tp.x, tp.z), lineToTP = Math.hypot(line.samples[kt].x - tp.x, line.samples[kt].z - tp.z);
    const strokes = dye.filter(s => s.gate === g.id && (s.kind === "inside" || s.kind === "link"));
    const dyeToTP = strokes.length ? Math.min(...strokes.flatMap(s => s.points.map(p => Math.hypot(p.x - tp.x, p.z - tp.z)))) : null;
    const c = g.combination;
    return {
      n: i + 1,
      type: g.vertical ? "vertical" : i > 0 && g.turning === false ? "glide" : "open",
      combination: c ? `${c.kind} ${c.position + 1}/${c.size}` : "",
      combinationKind: c?.kind ?? "", combinationIndex: c?.index ?? -1,
      poles, width: g.width, singlePole: !!g.singlePole,
      // Local +X points to the racer's left (crossing direction rotated +90°).
      turn: side === 1 ? "left" : "right",
      turningPoleDistance: d3, turningPoleDistancePlan: d2, nearestPoleDistance: dn, lateralOffset: lateral,
      slopeDeg: Math.atan(Math.hypot(gx, gz)) * DEG,
      deversDeg: Math.atan(-(gx * ax + gz * az) * side) * DEG,
      headingDeg: hd * DEG, fallLineDeg: fall * DEG, orientationDeg: wrap(hd - fall) * DEG,
      netClearance: Math.min(...poles.map(p => -edge(p.x, p.z))),
      lineRadius: radius, lineToTurningPole: lineToTP,
      speedAt3gKmh: Math.sqrt(3 * G * radius) * 3.6,
      dyeToTurningPole: dyeToTP,
      poleMarks: dye.filter(s => s.gate === g.id && s.kind === "pole").length,
    };
  });
}
