import { readRecords } from "./records";
import type { Discipline, Frame, Result } from "./types";
// Every layout has its own times and ghost. Career totals follow the skier.
const PROFILE_KEY = "alpine-ski-pro:cortina-2026:profil-v1";
const VENETO_V1_KEY = "alpine-ski-pro:cortina-2026:veneto-lidar-v1";
const VENETO_V2_KEY = "alpine-ski-pro:cortina-2026:veneto-lidar-v2";
const VENETO_V4_KEY = "alpine-ski-pro:cortina-2026:veneto-lidar-v4";
const VENETO_V5_KEY = "alpine-ski-pro:cortina-2026:veneto-lidar-v5";
const FINISH_SUFFIX = ":finish-v4";
const measuredKey = (course: Exclude<Discipline, "SG">) =>
  `alpine-ski-pro:${course.toLowerCase()}-measured:${course === "DH" ? "v3" : "v2"}`;
/** Only the current measured layouts belong on the four lobby cards. */
export function currentRecordKey(course: Discipline): string {
  return course === "SG" ? VENETO_V5_KEY : measuredKey(course) + FINISH_SUFFIX;
}
let KEY = PROFILE_KEY;
let priorTimingKey: string | null = null;
/** The V4 and V5 layouts already isolate their timing system. Synthetic or
 * historical layouts receive an independent timing archive as well. */
export function useFinishTimingNamespace() {
  if(KEY===VENETO_V4_KEY || KEY===VENETO_V5_KEY || priorTimingKey!==null) return;
  priorTimingKey=KEY; KEY += FINISH_SUFFIX;
}
/** Times run on the gates before those set for a skier who never brakes
 * (docs/VIRAGES_SANS_FREIN.md) and, for the downhill, from the start at 1870 m
 * before it moved to 1814 m (docs/DEPART_DESCENTE.md), latest first: only the
 * career totals are kept. */
const PREVIOUS_MEASURED_KEYS: Partial<Record<Discipline, readonly string[]>> = {
  SL: ["alpine-ski-pro:sl-measured:v1:finish-v4"],
  GS: ["alpine-ski-pro:gs-measured:v1:finish-v4"],
  DH: ["alpine-ski-pro:dh-measured:v2:finish-v4", "alpine-ski-pro:dh-measured:v1:finish-v4"],
};
const saved = (keys: readonly string[]) => keys.map(k => localStorage.getItem(k)).find(save => save !== null) ?? null;
/** Each measured course (SL Planai, GS Adelboden, DH Wengen) keeps its own
 * times and ghost; career totals are migrated from the previous save. */
export function useMeasuredProgressNamespace(course: Exclude<Discipline, "SG">) {
  priorTimingKey=null;
  ACTIVE=course;
  KEY = measuredKey(course);
}
/** Opt in only when the V4 or V5 course is active, not for the historical layout. */
export function useVenetoProgressNamespace(layout: "v2" | "v4" | "v5" = "v2") {
  ACTIVE = "SG";
  priorTimingKey=null;
  KEY = layout === "v5" ? VENETO_V5_KEY : layout === "v4" ? VENETO_V4_KEY : VENETO_V2_KEY;
}
function previousVenetoSave(): string | null {
  return (priorTimingKey ? localStorage.getItem(priorTimingKey) : null)
    ?? saved(PREVIOUS_MEASURED_KEYS[ACTIVE] ?? [])
    ?? (KEY === VENETO_V5_KEY ? localStorage.getItem(VENETO_V4_KEY) : null)
    ?? (KEY === VENETO_V4_KEY || KEY === VENETO_V5_KEY ? localStorage.getItem(VENETO_V2_KEY) : null)
    ?? localStorage.getItem(VENETO_V1_KEY) ?? localStorage.getItem(PROFILE_KEY);
}
const PREVIOUS_LAYOUT_KEY = "alpine-ski-pro:cortina-2026:42g-v3";
const OLDER_LAYOUT_KEY = "alpine-ski-pro:cortina-2026:42g-v2";
const PREVIOUS_CORTINA_KEY = "alpine-ski-pro:cortina-2026:v1";
const LEGACY_KEY = "alpine-ski-pro:v1";
type Ghost = { time: number; frames: Frame[] };
type ReplayPointer = Ghost | { time: number; external: true };
/** The lobby need only check the pointer. Frame validation happens in Progress. */
export function hasRecording(ghost: ReplayPointer | undefined, first?: Result) {
  return !!first && !!ghost && ghost.time === first.time &&
    ("external" in ghost ? ghost.external === true : Array.isArray(ghost.frames) && ghost.frames.length >= 2);
}
export interface Save {
  version: 1;
  name: string;
  xp: number;
  completed: number;
  records: Partial<Record<Discipline, Result[]>>;
  ghosts: Partial<Record<Discipline, Ghost>>;
}
const defaults = (): Save => ({
  version: 1,
  name: "Athlète",
  xp: 0,
  completed: 0,
  records: {},
  ghosts: {},
});
const disciplines: Discipline[] = ["SG", "SL", "GS", "DH"];
/** Course whose oversized ghost may overflow to IndexedDB in this namespace. */
let ACTIVE: Discipline = "SG";
function validGhost(g: Ghost | undefined): g is Ghost {
  return !!g && Number.isFinite(g.time) && Array.isArray(g.frames) &&
    g.frames.length <= 30000 && g.frames.every(f => f &&
      (f.flex === undefined || Number.isFinite(f.flex)) &&
      [f.t, f.x, f.z, f.heading, f.edge, f.height, f.tuck, f.fallen].every(Number.isFinite));
}

// Long replays can fill Web Storage while the previous layout is archived.
// IndexedDB holds at most one overflow ghost per course layout.
async function overflowGhost(course: Discipline, candidate?: Ghost): Promise<Ghost | undefined> {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const open = indexedDB.open("alpine-ski-pro:race-replays", 1);
    open.onupgradeneeded = () => open.result.createObjectStore("best");
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => reject(open.error);
  });
  try {
    return await new Promise<Ghost | undefined>((resolve, reject) => {
      const tx = db.transaction("best", candidate ? "readwrite" : "readonly");
      const store = tx.objectStore("best");
      const key = [KEY, course];
      const read = store.get(key);
      read.onsuccess = () => {
        // A slower pending write from another tab cannot replace a better one.
        if (candidate && (!read.result || candidate.time <= read.result.time))
          store.put(candidate, key);
      };
      tx.oncomplete = () => resolve(read.result);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}
export class Progress {
  data: Save = defaults();
  available = true;
  replayReady: Promise<void> = Promise.resolve();
  private externalGhost?: Ghost;
  personalReplay(course: Discipline) {
    const result = this.data.records[course]?.[0];
    const ghost = this.data.ghosts[course];
    if (!result || !ghost || !hasRecording(ghost, result)) return;
    const { frames } = ghost;
    // A damaged or partial archive may still have a perfectly good finish time.
    if (frames.length < 2 || frames[0].t < 0 || frames[0].t > 1 ||
        Math.abs(frames[frames.length - 1].t - result.time) > 1 ||
        frames.some((f, i) => i > 0 && f.t < frames[i - 1].t)) return;
    return { result, frames };
  }
  constructor() {
    try {
      const raw = localStorage.getItem(KEY);
      const fromOldCourse = !raw;
      const source = raw ?? (KEY !== PROFILE_KEY ? previousVenetoSave() : null) ?? localStorage.getItem(PREVIOUS_LAYOUT_KEY) ??
        localStorage.getItem(OLDER_LAYOUT_KEY) ?? localStorage.getItem(PREVIOUS_CORTINA_KEY) ?? localStorage.getItem(LEGACY_KEY);
      if (source) {
        const d = JSON.parse(source);
        if (d.version === 1) {
          this.data.name =
            typeof d.name === "string" ? d.name.slice(0, 32) : "Athlète";
          this.data.xp = Number.isFinite(d.xp) ? Math.max(0, d.xp) : 0;
          this.data.completed = Number.isFinite(d.completed)
            ? Math.max(0, d.completed)
            : 0;
          // Migrate career progress, never the old piste-specific records or ghost.
          for (const id of disciplines) {
            this.data.records[id] = fromOldCourse ? [] : readRecords(d.records?.[id], id);
            if (fromOldCourse) continue;
            const g = d.ghosts?.[id];
            if (validGhost(g)) this.data.ghosts[id] = g;
            else if (g?.external === true && Number.isFinite(g.time)) {
              // Retain the pointer if a profile edit happens before the read finishes.
              const placeholder: Ghost = { time: g.time, frames: [] };
              this.externalGhost = this.data.ghosts[id] = placeholder;
              this.replayReady = overflowGhost(id).then(stored => {
                if (this.data.ghosts[id] === placeholder && validGhost(stored) && stored.time === placeholder.time)
                  this.externalGhost = this.data.ghosts[id] = stored;
              }).catch(() => { /* Profile and times remain available offline. */ });
            }
          }
        }
      }
    } catch {
      this.available = false;
    }
  }
  save() {
    const ghost = this.data.ghosts[ACTIVE];
    if (!ghost || ghost !== this.externalGhost) {
      try {
        localStorage.setItem(KEY, JSON.stringify(this.data));
        this.available = true;
        return;
      } catch { /* Persist the result separately when the replay does not fit. */ }
    }
    try {
      const ghosts = ghost ? { [ACTIVE]: { time: ghost.time, external: true } } : {};
      localStorage.setItem(KEY, JSON.stringify({ ...this.data, ghosts }));
      this.available = true;
    } catch {
      this.available = false;
      return;
    }
    if (ghost && ghost !== this.externalGhost) {
      this.externalGhost = ghost;
      this.replayReady = overflowGhost(ACTIVE, ghost).then(() => {}).catch(() => {
        // Keep the in-memory ghost and allow another write on a later save.
        if (this.externalGhost === ghost) this.externalGhost = undefined;
      });
    }
  }
  record(r: Result, frames: Frame[]): boolean {
    if (!r.valid || !Number.isFinite(r.time) || r.time <= 0) return false;
    const records = this.data.records[r.course] ?? [];
    const best = records.length === 0 || r.time < records[0].time;
    this.data.records[r.course] = [...records, r]
      .sort((a, b) => a.time - b.time)
      .slice(0, 10);
    this.data.completed++;
    this.data.xp += 100 + (best ? 50 : 0);
    if (best)
      this.data.ghosts[r.course] = {
        time: r.time,
        frames: frames.slice(0, 30000),
      };
    this.save();
    return best;
  }
  previousLayoutBest(course: Discipline): number | undefined {
    try {
      const raw = (KEY !== PROFILE_KEY ? previousVenetoSave() : null) ?? localStorage.getItem(PREVIOUS_LAYOUT_KEY) ?? localStorage.getItem(OLDER_LAYOUT_KEY);
      const rows = raw && JSON.parse(raw).records?.[course];
      return readRecords(rows, course)[0]?.time;
    } catch { /* The previous archive is optional. */ }
    return undefined;
  }
  get level() {
    return Math.floor(this.data.xp / 500) + 1;
  }
}
