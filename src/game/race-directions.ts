type Source = string | number; // Keyboard code or pointer id
type Sign = -1 | 1;
type Press = { source: Source; sign: Sign; down: number; up?: number; ticks?: number };

// Bound corrections after a slow frame. A tap never lasts more than 33 ms
// at 120 Hz, and a newer direction always takes priority.
const MAX_TICKS = 4;
const MAX_AGE_MS = 100;

export class RaceDirections {
  private readonly held = new Map<Source, Sign>();
  private unread?: Press;

  press(source: Source, sign: Sign, timeMs: number) {
    if (this.held.has(source)) return;
    this.held.set(source, sign);
    this.unread = { source, sign, down: timeMs };
  }

  release(source: Source, timeMs: number, cancelled = false) {
    if (!this.held.delete(source) || this.unread?.source !== source) return;
    if (cancelled || this.held.size) this.unread = undefined;
    else this.unread.up = timeMs;
  }

  // Polling for the HUD or on a frame with no physics tick is non-consuming.
  get direction(): number {
    let active = 0;
    for (const sign of this.held.values()) active = sign;
    return active;
  }

  discardTap() {
    this.unread = undefined;
  }
  clear() {
    this.held.clear();
    this.discardTap();
  }

  // Only a down/up pair missed entirely by the physics loop needs a pulse.
  // A held input (including a stick) supersedes it and is never replayed.
  tick(raw: number, dt: number, nowMs: number): number {
    const p = this.unread;
    if (!p) return raw;
    if (raw !== 0 || p.up === undefined || nowMs - p.up > MAX_AGE_MS) {
      this.discardTap();
      return raw;
    }
    p.ticks ??= Math.max(1, Math.min(MAX_TICKS, Math.round((p.up - p.down) / (1000 * dt))));
    if (--p.ticks === 0) this.discardTap();
    return p.sign;
  }
}
