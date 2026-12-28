import { RAD } from "../../game/athlete/anatomy";
import type { RaceEquipment } from "../../game/athlete/ski";
import { about, add, after, sub, turned, X, type Place, type Turn, type V3 } from "./space";

/* Race binding (docs/FIXATIONS.md): the boot is held on its ski by a toe piece
 * that lets go when it is twisted and a heel piece that lets go when the leg is
 * thrown forward, each past its setting. Two arms then swing down and brake the
 * ski. Nothing lets go of a boot that is thrown backward: that is the known
 * weakness of real ones. */

/** Setting of a racer's bindings, on the scale of ISO 11088. Theirs are made for
 * 14 to 24 and 20 to 30; what each one chooses is not published. */
const SETTING: Record<RaceEquipment["id"], number> = { SL: 16, GS: 18, SG: 20, DH: 22 };
/** Torque (N m) that opens each piece, for one on that scale. */
const TOE = 10, HEEL = 38;
/** How far the boot turns in its binding before it is let go (rad): 22 mm aside
 * at the toe, 28 mm up at the heel, for a sole of 30 cm. */
const TRAVEL = { twist: 4.3 * RAD, lean: 5.3 * RAD } as const;
/** Play of the boot on edge is small: this much stiffer than twisted. */
const EDGE = 4;
/** How fast its springs and plates stop the boot from rattling (1/s). */
export const DAMPING = 150;

/** Stiffness of the hold (N m/rad) against leaning, twisting and edging, about
 * the axes of the ski, and the turn at which it opens (rad). */
export function holdOf({ id }: RaceEquipment) {
  const twist = SETTING[id] * TOE / TRAVEL.twist, lean = SETTING[id] * HEEL / TRAVEL.lean;
  return { stiff: [lean, twist, EDGE * twist] as V3, opens: TRAVEL };
}
/** Does a boot turned so over its ski (rad, about the axes of the ski) get out? */
export const letsGo = (turn: V3) => Math.abs(turn[1]) > TRAVEL.twist || turn[0] > TRAVEL.lean;

/** Time (s) an open binding takes to swing its brake down. */
export const OPENING = .07;
/** Where the arms of the brake and the heel piece turn, in the frame of the ski
 * (scripts/racer/binding.py), and by how much: the arms go down, the pedal that
 * the boot held under its heel springs up, and the heel piece tips back. */
const ARMS: V3 = [0, .039, -.075], HEEL_PIECE: V3 = [0, .045, -.215];
const DOWN = 50 * RAD, UP = 28 * RAD, BACK = 32 * RAD;
/** Ends of the arms once open, in the frame of the ski. */
export const BRAKE_TIPS: readonly V3[] = [-1, 1].map(s => add(ARMS, turned(about(X, -DOWN), sub([s * .041, .050, -.212], ARMS))));

/** The moving parts of a binding `open` from 0 to 1, for a ski that is there. */
export function piecesOf(ski: Place, open: number): Record<"brake" | "pedal" | "heel", Place> {
  const round = (hinge: V3, by: number): Place => {
    const turn: Turn = about(X, by), off = sub(hinge, turned(turn, hinge));
    return { at: add(ski.at, turned(ski.turn, off)), turn: after(ski.turn, turn) };
  };
  return { brake: round(ARMS, -DOWN * open), pedal: round(ARMS, UP * open), heel: round(HEEL_PIECE, -BACK * open) };
}
