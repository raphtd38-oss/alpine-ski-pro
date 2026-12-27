import type { Discipline } from "../src/game/types";

/** Latitude and longitude (deg): of the start, of the finish, and of summits
 * with their height (m), as published (sources in docs/ENDROIT.md). */
export const PLACES: Record<Discipline, { start: Place; finish: Place; left: Summit[]; right: Summit[] }> = {
  SG: { start: [46.53657, 12.08086], finish: [46.53618, 12.10372], left: [["Cristallo", 46.57545, 12.20054, 3221]], right: [["Antelao", 46.45222, 12.26167, 3264]] },
  GS: { start: [46.47328, 7.54717], finish: [46.48231, 7.55631], left: [["Albristhorn", 46.49778, 7.48778, 2762]], right: [["Wildstrubel", 46.40034, 7.52863, 3244]] },
  SL: { start: [47.38900, 13.69718], finish: [47.39272, 13.69433], left: [["Hoher Dachstein", 47.47528, 13.60583, 2995], ["Hochgolling", 47.26667, 13.76167, 2862]], right: [] },
  DH: { start: [46.57909, 7.93432], finish: [46.59370, 7.92495], left: [["Schilthorn", 46.55722, 7.83528, 2970]], right: [["Eiger", 46.57750, 8.00528, 3967]] },
};
export type Place = readonly [latitude: number, longitude: number];
export type Summit = readonly [name: string, latitude: number, longitude: number, height: number];
const RAD = Math.PI / 180, EARTH = 6371009;
/** How far east and north (m) a place is from another one, within 25 km. */
export const from = (o: Place, [la, lo]: Place) => [(lo - o[1]) * RAD * EARTH * Math.cos(.5 * (la + o[0]) * RAD), (la - o[0]) * RAD * EARTH] as const;
