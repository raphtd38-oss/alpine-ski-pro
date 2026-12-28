import type { Discipline, Frame, Result } from "../game/types";

/** Optional integrations. Local settings and Progress remain authoritative.
 * The application can leave every capability absent. No SDK in the renderer. */
export interface Board {
  discipline: Discipline;
  layout: string;
  timingVersion: number;
}
export interface TimeEntry {
  playerId: string;
  displayName: string;
  hundredths: number;
  ghostId?: string;
}
export interface Leaderboards {
  list(
    board: Board,
    scope: "world" | "friends",
    limit: number,
  ): Promise<TimeEntry[]>;
  submit(
    board: Board,
    result: Readonly<Result>,
    replay?: readonly Frame[],
  ): Promise<void>;
  ghost(board: Board, id: string): Promise<readonly Frame[]>;
}
export interface CloudArchive {
  read(slot: string): Promise<{ revision: string; json: string } | null>;
  // Compare before writing. A conflict must leave both saves available.
  write(
    slot: string,
    json: string,
    expectedRevision: string | null,
  ): Promise<"saved" | "conflict">;
}
export interface PlatformServices {
  boards?: Leaderboards;
  cloud?: CloudArchive;
  unlock?: (achievementId: string) => Promise<void>;
  statistics?: (totals: Readonly<Record<string, number>>) => Promise<void>;
  presence?: (activity: "menu" | Discipline) => Promise<void>;
  multiplayer?: {
    join: (sessionId: string) => Promise<void>;
    leave: () => Promise<void>;
  };
}
