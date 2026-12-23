import type { Discipline } from "./types";
import SL from "./rival-times/sl";
import GS from "./rival-times/gs";
import SG from "./rival-times/sg";
import DH from "./rival-times/dh";

export interface RivalTimes {
  gates: number;
  /** How much longer the same racer takes on fresh snow. */
  snow: number;
  /** Runs of the racers of `rivals.ts`, in the same order. Two base-36 digits
   * for each gate, then for the finish: hundredths of a second since the one
   * before. A shorter line is a run that ended on the way. */
  racers: readonly string[];
}
export const RIVAL_TIMES: Readonly<Record<Discipline, RivalTimes>> = { SL, GS, SG, DH };
