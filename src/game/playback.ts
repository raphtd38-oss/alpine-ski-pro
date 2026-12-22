import type { Frame, Result } from "./types";
import type { Race } from "./race";

/** Playback never steps the live race, submits a result or awards XP. */
export class Playback {
  time = 0;
  speed = 1;
  readonly duration: number;
  readonly gates: Race["gateStatus"];

  constructor(
    readonly frames: Frame[],
    readonly result: Result,
    readonly saved: boolean,
    readonly previousCamera: number,
    gates: Race["gateStatus"],
  ) {
    this.duration = frames[frames.length - 1].t;
    // A personal best necessarily passed every gate. The last run may have missed some.
    this.gates = saved ? gates.map(() => "passed") : gates;
  }

  seek(seconds: number) {
    if (Number.isFinite(seconds)) this.time = Math.max(0, Math.min(this.duration, seconds));
  }

  advance(dt: number) {
    this.seek(this.time + dt * this.speed);
  }
}
