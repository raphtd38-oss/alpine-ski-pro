import type { Discipline, Gate } from "./types";
import dh from "./race-sets/dh.json";
import gs from "./race-sets/gs.json";
import sg from "./race-sets/sg.json";
import sl from "./race-sets/sl.json";

/** Gates of the four races, as they stand on the measured terrain.
 *
 * They are data and no longer computed when the course loads: the setter
 * (course-setter.ts, specs in measured-gate-sets.ts) balances the turns for a
 * skier who never brakes, then simulated players ski the set and the gates
 * they miss are moved. That takes the better part of an hour for each course
 * (tests/reglage-des-portes.test.ts, docs/VIRAGES_SANS_FREIN.md).
 *
 * One row per gate: x and z of the centre (m, course frame), width (m),
 * heading (rad), side of the turning pole (-1 or 1), 1 for a gate that changes
 * the direction, else 0, and 1 for a delayed gate. In slalom, also the distance
 * (m) of the racing line from the turning pole, where it is not the usual one:
 * the poles stand as near to the racer as the players let them (docs/PIQUETS.md). */
const ROWS: Readonly<Record<Discipline, readonly (readonly number[])[]>> = { SL: sl, GS: gs, SG: sg, DH: dh };

/** A new copy of the gates of a race. */
export function raceSet(d: Discipline, rows = ROWS[d]): Gate[] {
  let delays = 0;
  return rows.map(([x, z, width, heading, side, turning, delay, room], id) => {
    const gate: Gate = { id, x, z, width, heading, turning: turning === 1, turnSide: side < 0 ? -1 : 1, estimated: true };
    if (d === "SL") gate.gateKind = "slalom";
    if (room) gate.room = room;
    if (delay) gate.combination = { kind: "delay", index: delays++, size: 1, position: 0 };
    // ICR 804.2: only the first, the last and the delayed gates have an outside pole.
    else if (d === "SL" && id > 0 && id < rows.length - 1) gate.singlePole = true;
    return gate;
  });
}

/** The same gates as a table (one row per gate), to be written to race-sets/. */
export function raceSetTable(gates: readonly Gate[]): string {
  const rows = gates.map(g => [+g.x.toFixed(2), +g.z.toFixed(2), +g.width.toFixed(2), +(g.heading ?? 0).toFixed(4),
    g.turnSide ?? 1, g.turning === false ? 0 : 1, g.combination?.kind === "delay" ? 1 : 0, ...(g.room === undefined ? [] : [+g.room.toFixed(2)])]);
  return `[\n${rows.map(r => "  " + JSON.stringify(r)).join(",\n")}\n]\n`;
}
