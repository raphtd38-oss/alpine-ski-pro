import { isCircuit, type Circuit } from "./circuits";
import { mirrored } from "./mirror";
import type { Discipline, Frame, Result } from "./types";
// Every layout has its own times and ghost. Career totals follow the skier.
const PROFILE_KEY = "alpine-ski-pro:cortina-2026:profil-v1";
const VENETO = "alpine-ski-pro:cortina-2026:veneto-lidar-";
/** Layouts of the measured Super-G, latest first. V7 has the gates of V6, run
 * from the start ramp (docs/DEPART.md); V8 has gates that all turn, on a smooth
 * piste, at the speed of the real races (docs/VITESSE_REELLE.md); V9 has gates
 * set wider, with the skis and the body of docs/VRAIS_VIRAGES.md. */
const VENETO_LAYOUTS = ["v9", "v8", "v7", "v6", "v5", "v4", "v2", "v1"] as const;
/** The one raced today. */
export const VENETO_TODAY = VENETO_LAYOUTS[0];
const venetoLayout = () => VENETO_LAYOUTS.findIndex(v => KEY === VENETO + v);
let KEY = PROFILE_KEY;
let priorTimingKey: string | null = null;
/** The layouts from V4 on already isolate their timing system. Synthetic or
 * historical layouts receive an independent timing archive as well. */
export function useFinishTimingNamespace() {
  const layout=venetoLayout();
  if(layout>=0 && layout<=VENETO_LAYOUTS.indexOf("v4") || priorTimingKey!==null) return;
  priorTimingKey=KEY; KEY += ":finish-v4";
}
/** Archive of each other measured course (SL Planai, GS Adelboden, DH Wengen).
 * The earlier ones hold times that do not compare with those of today, and
 * only give the career totals: run before the start ramp (docs/DEPART.md), on
 * the gates before those set for a skier who never brakes
 * (docs/VIRAGES_SANS_FREIN.md), for the giant slalom before they were set again
 * (docs/APPUI_CONTINU.md) and, for the downhill, from the start at 1870 m
 * before it moved to 1814 m (docs/DEPART_DESCENTE.md); then, for the three of
 * them, at the speed the game had before docs/VITESSE_REELLE.md, and on the
 * straighter gates it had before docs/VRAIS_VIRAGES.md; and, for the slalom and
 * the giant slalom, before each pole that is struck cost what it weighs
 * (docs/PIQUETS.md). */
const MEASURED_ARCHIVE = { SL: 7, GS: 7, DH: 6 } as const;
type MeasuredCourse = keyof typeof MEASURED_ARCHIVE;
const measuredKey = (course: MeasuredCourse, archive: number = MEASURED_ARCHIVE[course]) =>
  `alpine-ski-pro:${course.toLowerCase()}-measured:v${archive}`;
const earlierKeys = (course: MeasuredCourse) =>
  Array.from({ length: MEASURED_ARCHIVE[course] - 1 }, (_, i) => `${measuredKey(course, MEASURED_ARCHIVE[course] - 1 - i)}:finish-v4`);
/** Where the published game keeps the times of each course. */
export const RECORD_KEYS: Record<Discipline, string> = { SG: `${VENETO}${VENETO_TODAY}`,
  SL: `${measuredKey("SL")}:finish-v4`, GS: `${measuredKey("GS")}:finish-v4`, DH: `${measuredKey("DH")}:finish-v4` };
const saved = (keys: readonly string[]) => keys.map(k => localStorage.getItem(k)).find(save => save !== null) ?? null;
/** Each measured course keeps its own times and ghost; career totals are
 * migrated from the previous save. */
export function useMeasuredProgressNamespace(course: MeasuredCourse) {
  priorTimingKey=null;
  ACTIVE=course;
  KEY = measuredKey(course);
}
/** Opt in only when the course of that layout is active, not for the historical one. */
export function useVenetoProgressNamespace(layout: Exclude<(typeof VENETO_LAYOUTS)[number], "v1"> = "v2") {
  priorTimingKey=null;
  KEY = VENETO + layout;
}
function previousVenetoSave(): string | null {
  const layout=venetoLayout(), earlier=layout<0 ? ["v1"] : VENETO_LAYOUTS.slice(layout+1);
  return (priorTimingKey ? localStorage.getItem(priorTimingKey) : null)
    ?? saved(ACTIVE==="SG" ? [] : earlierKeys(ACTIVE))
    ?? saved(earlier.map(v=>VENETO+v)) ?? localStorage.getItem(PROFILE_KEY);
}
const PREVIOUS_LAYOUT_KEY = "alpine-ski-pro:cortina-2026:42g-v3";
const OLDER_LAYOUT_KEY = "alpine-ski-pro:cortina-2026:42g-v2";
const PREVIOUS_CORTINA_KEY = "alpine-ski-pro:cortina-2026:v1";
const LEGACY_KEY = "alpine-ski-pro:v1";
/** `turned`: recorded since the measured mountains are the right way round. */
type Ghost = { time: number; frames: Frame[]; turned?: true };
export interface Save {
  version: 1;
  name: string;
  xp: number;
  completed: number;
  /** Highest circuit open in each discipline (docs/ADVERSAIRES.md). */
  circuits: Partial<Record<Discipline, Circuit>>;
  records: Partial<Record<Discipline, Result[]>>;
  ghosts: Partial<Record<Discipline, Ghost>>;
}
const defaults = (): Save => ({
  version: 1,
  name: "Athlète",
  xp: 0,
  completed: 0,
  circuits: {},
  records: {},
  ghosts: {},
});
const disciplines: Discipline[] = ["SG", "SL", "GS", "DH"];
/** Course whose oversized ghost may overflow to IndexedDB in this namespace. */
let ACTIVE: Discipline = "SG";
const validResult = (r: Result) =>
  r &&
  r.valid === true &&
  Number.isFinite(r.time) &&
  r.time > 0 &&
  disciplines.includes(r.course) &&
  disciplines.includes(r.equipment) &&
  typeof r.date === "string" &&
  Array.isArray(r.splits);
function validGhost(g: Ghost | undefined): g is Ghost {
  return !!g && Number.isFinite(g.time) && Array.isArray(g.frames) &&
    g.frames.length <= 30000 && g.frames.every(f => f &&
      (f.flex === undefined || Number.isFinite(f.flex)) &&
      [f.t, f.x, f.z, f.heading, f.edge, f.height, f.tuck, f.fallen].every(Number.isFinite));
}
/** Whether the course of this archive was measured, and so seen in a mirror
 * before docs/ENDROIT.md. */
const measured = () => KEY.startsWith(VENETO) || KEY.includes("-measured:v");
/** The race of before is the same one on the other side: its time stands. */
const rightWayRound = (g: Ghost): Ghost => g.turned || !measured() ? g : { ...g, frames: g.frames.map(mirrored), turned: true };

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
            if (isCircuit(d.circuits?.[id])) this.data.circuits[id] = d.circuits[id];
            this.data.records[id] = !fromOldCourse && Array.isArray(d.records?.[id])
              ? d.records[id].filter(validResult).slice(0, 10)
              : [];
            if (fromOldCourse) continue;
            const g = d.ghosts?.[id];
            if (validGhost(g)) this.data.ghosts[id] = rightWayRound(g);
            else if (g?.external === true && Number.isFinite(g.time)) {
              // Retain the pointer if a profile edit happens before the read finishes.
              const placeholder: Ghost = { time: g.time, frames: [] };
              this.externalGhost = this.data.ghosts[id] = placeholder;
              this.replayReady = overflowGhost(id).then(stored => {
                if (this.data.ghosts[id] === placeholder && validGhost(stored) && stored.time === placeholder.time)
                  this.externalGhost = this.data.ghosts[id] = rightWayRound(stored);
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
        turned: true,
      };
    this.save();
    return best;
  }
  /** Opens the circuit above the one raced, unless it is open already. */
  promote(course: Discipline, raced: Circuit): Circuit | undefined {
    const next = raced + 1;
    if (!isCircuit(next) || (this.data.circuits[course] ?? 0) >= next) return undefined;
    this.data.circuits[course] = next;
    this.save();
    return next;
  }
  previousLayoutBest(course: Discipline): number | undefined {
    try {
      const raw = (KEY !== PROFILE_KEY ? previousVenetoSave() : null) ?? localStorage.getItem(PREVIOUS_LAYOUT_KEY) ?? localStorage.getItem(OLDER_LAYOUT_KEY);
      const rows = raw && JSON.parse(raw).records?.[course];
      if (Array.isArray(rows)) {
        const times = rows.filter(validResult).map(r => r.time);
        if (times.length) return Math.min(...times);
      }
    } catch { /* The previous archive is optional. */ }
    return undefined;
  }
  get level() {
    return Math.floor(this.data.xp / 500) + 1;
  }
}
