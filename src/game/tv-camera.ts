import { courseCenterX, courseNetX, courseSite, terrainHeight } from "./course";
import { finishCompound } from "./finish-compound";
import places from "./tv-places.json";
import type { Course, Discipline } from "./types";

/* The cameras of the television (docs/TELEVISION.md). Operators stand beside the
 * piste, each films the racer over a stretch of it through a long lens, and the
 * picture goes from one to the next. This file does not know the 3D engine: a
 * test can measure the picture of a whole run. */

export type V3 = [number, number, number];
/** An operator: the place of his lens. */
export interface FilmingPlace {
  /** Lens (m). */
  eye: V3;
  /** Height of the lens over the snow (m). */
  tall: number;
  /** Where the racer is (z) when the picture comes to him. */
  from: number;
  /** z of the finish line, for the operator who shows its arch. */
  line?: number;
}
/** The racer, as the operator sees him. */
export interface Filmed {
  /** Middle of the body (m). */
  at: V3;
  /** Metres a second. */
  velocity: V3;
  /** Where he is along the course: his z. */
  z: number;
  /** Height of the skis over the snow (m). */
  air: number;
}
export interface TvPicture { eye: V3; look: V3; /** Vertical, degrees. */ fov: number; /** Which operator. */ shot: number; /** The picture has just come to him. */ cut: boolean; /** Lens to racer (m). */ away: number }

/** How fast an operator answers what the racer does (1/s). He knows the speed at which he turns: only a change of it takes him by surprise. */
const ANSWER = 7;
/** Height of the picture at the racer (m): when it comes to an operator, then once he has closed in. The faster the discipline, the wider. */
const ROOM: Record<Discipline, readonly [open: number, close: number]> = { SL: [5.4, 3.4], GS: [5.9, 3.7], SG: [6.4, 3.9], DH: [6.8, 4.1] };
/** At the finish, until the line is behind him by `PAST` m, the picture shows the arch too; then he closes in, less than on the piste. */
const ARCH_ROOM = 8.6, PAST = 5, BRAKING = 1.25;
/** Seconds to close in. */
const CLOSING = 1.1;
/** A jump needs more room (m of picture for a metre of air, at the most). */
const AIR = 1.1, AIR_MOST = 2.2;
/** Share of the picture's height by which he leaves room in front of the racer, when he sees him from the side. */
const LEAD = .3;
/** Width at the racer that no screen may go under (m): a telephone held upright. */
const NARROW = 3.7;
/** Degrees that the lens can show. */
export const LENS = [1.2, 44] as const;
/** The racer went further than this between two pictures (m): somebody moved the replay. */
const ELSEWHERE = 14;

const known = new WeakMap<Course, { site: string | undefined; places: FilmingPlace[] }>();
/** How far above the line he is when the picture comes to the last operator (m): near enough for the arch not to hide him any more (tests/tv-cameras.test.ts). */
export const CROSSING: Record<Discipline, number> = { SL: 24, GS: 42, SG: 52, DH: 20 };
/** The last operator stands at the end of the runout, between the public and the giant screen, and sees him come under the arch. */
function finishPlace(course: Course): FilmingPlace {
  const { line, standSide, end } = finishCompound(course), x = line.x - standSide * 21.5, z = line.z + end + 3.4, tall = 5.05;
  return { from: line.z - CROSSING[course.id as Discipline], line: line.z, tall, eye: [x, terrainHeight(x, z, course) + tall, z] };
}
/** The operators of a course, in the order in which they film. */
export function filmingPlaces(course: Course): readonly FilmingPlace[] {
  const site = courseSite(course), last = known.get(course);
  if (last && last.site === site) return last.places;
  const own = (places as Record<string, { site: string; at: number[][] }>)[course.id];
  const found = own && own.site === site ? own.at.map(([from, x, z, tall]) => ({ from, tall, eye: [x, terrainHeight(x, z, course) + tall, z] as V3 })) : alternate(course);
  found.push(finishPlace(course));
  known.set(course, { site, places: found });
  return found;
}
/** Half the side of an operator's platform, and how high his lens is over its planks (m). */
export const PLATFORM = { half: 1.1, lens: 1.45 } as const;
/** His tripod stands this far from the middle of the planks, toward the piste: he goes round behind it. */
const FORWARD = .2;
/** The platform of an operator: its middle, the way its front looks (radians, 0 toward +z), how far he turns to each side of it to follow the racer over his
 * stretch (radians), and the height of its planks, in the world and over the snow (m). */
export interface Platform { x: number; z: number; yaw: number; reach: number; level: number; tall: number }
const raised = new WeakMap<readonly FilmingPlace[], Platform[]>();
/** The platforms of a course, in the order of its operators: each looks at the middle of what he films. */
export function filmingPlatforms(course: Course): readonly Platform[] {
  const places = filmingPlaces(course);
  let all = raised.get(places);
  if (!all) raised.set(places, all = places.map(({ eye: [x, y, z], tall, from }, k) => {
    const toward = (at: number) => Math.atan2(courseCenterX(at, course) - x, at - z), first = toward(from);
    const turn = toward(places[k + 1]?.from ?? course.length + 25) - first, reach = Math.atan2(Math.sin(turn), Math.cos(turn)) / 2, yaw = first + reach;
    return { x: x - Math.sin(yaw) * FORWARD, z: z - Math.cos(yaw) * FORWARD, yaw, reach: Math.abs(reach), level: y - PLATFORM.lens, tall: tall - PLATFORM.lens };
  }));
  return all;
}
/** Where nothing was looked for (a sketched course): one every 130 m, on one side then on the other. */
function alternate(course: Course) {
  const found: FilmingPlace[] = [], tall = 5.2;
  for (let from = 0, side = 1; from < course.length - 60; from += 130, side = -side) {
    const z = from + 120, x = courseCenterX(z, course) + side * (courseNetX(z, side, course) + 5);
    found.push({ from, tall, eye: [x, terrainHeight(x, z, course) + tall, z] });
  }
  return found;
}

/** The operators at work. */
export class TvCamera {
  private at: V3 = [0, 0, 0];
  private velocity: V3 = [0, 0, 0];
  private room = 0;
  private readonly open: number;
  private readonly close: number;
  private shot = -1;
  private ready = false;

  constructor(private readonly places: readonly FilmingPlace[], discipline: Discipline) { [this.open, this.close] = ROOM[discipline]; }
  /** The next picture starts afresh. */
  cut() { this.ready = false; }

  /** `aspect`: width of the picture for a height of 1. `loose`: above 1, the picture shows more of the piste. */
  update(who: Filmed, dt: number, aspect = 16 / 9, loose = 1): TvPicture {
    const far = Math.hypot(who.at[0] - this.at[0], who.at[1] - this.at[1], who.at[2] - this.at[2]);
    const afresh = !this.ready || far > ELSEWHERE;
    if (afresh) { this.at = [...who.at]; this.velocity = [...who.velocity]; this.ready = true; }
    else if (dt > 0) {
      // He turns at the speed that he knows, and corrects it by what he sees: critically damped, whatever the pictures per second.
      const left = Math.exp(-ANSWER * dt), place = 1 - left * left, speed = (1 - left) ** 2 / dt;
      for (let k = 0; k < 3; k++) {
        const next = this.at[k] + this.velocity[k] * dt, off = who.at[k] - next;
        this.at[k] = next + place * off;
        this.velocity[k] += speed * off;
      }
    }
    let shot = 0;
    while (shot + 1 < this.places.length && this.places[shot + 1].from <= who.z) shot++;
    const cut = afresh || shot !== this.shot, { eye, line: finish } = this.places[shot];
    this.shot = shot;
    const own = finish === undefined ? this.close : who.z < finish + PAST ? ARCH_ROOM : this.close * BRAKING;
    const close = Math.max(NARROW / aspect, (own + Math.min(AIR_MOST, Math.max(0, who.air) * AIR)) * loose);
    if (cut) this.room = Math.max(close, this.open * loose);
    else this.room = close + (this.room - close) * Math.exp(-dt / CLOSING * 2);
    // Along the line of sight his speed moves nothing on the picture: what is left of it says how much room he needs in front.
    const line = [0, 1, 2].map(k => this.at[k] - eye[k]), away = Math.hypot(...line), v = this.velocity, pace = Math.hypot(...v) || 1;
    const along = (line[0] * v[0] + line[1] * v[1] + line[2] * v[2]) / away / away;
    const lead = this.room * LEAD * Math.min(1, aspect) / Math.max(12, pace);
    const look = [0, 1, 2].map(k => this.at[k] + (v[k] - line[k] * along) * lead) as V3;
    const fov = Math.max(LENS[0], Math.min(LENS[1], 2 * Math.atan(this.room / 2 / away) * 180 / Math.PI));
    return { eye: [...eye], look, fov, shot, cut, away };
  }
}
